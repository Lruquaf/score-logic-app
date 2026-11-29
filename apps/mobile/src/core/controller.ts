import { ATTEMPT_STATUS_VALUES, analyzeBoardDataSchema, analyzeModeFor, isKnown, puzzleCommandResultSchema, puzzleDataSchema } from '@scorelogic/contracts'
import { ApiError } from './http.ts'
import { boardKey, type CheckedBoard } from './game-view.ts'
import { ServerClock } from './clock.ts'
import { SessionClient } from './session.ts'
import { formatCandidates, parseCandidates } from './notes.ts'
import { emptySnapshot, mergeDraft, secondsElapsed, source, terminal, UPDATE_REQUIRED_NOTICE } from './puzzle.ts'
import type { CommandData, CommandType, Draft, DraftStore, Envelope, PendingCommand, PuzzleData, RandomSource, SessionData, Side, BoardAnalysis, TimingCommandType } from './types.ts'

export interface GameState {
  identity: SessionData['user'] | null
  data: Envelope<PuzzleData> | null
  draft: Draft | null
  loading: boolean
  localSaved: boolean
  offline: boolean
  busy: CommandType | null
  pending: boolean
  pendingType: CommandType | null
  error: string | null
  failure: unknown
  notice: string | null
  conflict: Envelope<PuzzleData> | null
  checked: CheckedBoard | null
  analysis: { key: string; data: BoardAnalysis } | null
  analyzing: boolean
  analysisError: string | null
  /** Analyze mode: the board is re-analyzed automatically after score changes (spec §5.3, §8.6). */
  autoAnalysis: boolean
  /** Why automatic analysis is waiting: rate limited (429) or offline. */
  analysisPaused: 'rate' | 'offline' | null
}

function entriesEqual(a: Draft, payload: Record<string, unknown>) {
  const progress = payload.progress as { inputs?: unknown; notes?: unknown } | undefined
  return JSON.stringify(a.snapshot.inputs) === JSON.stringify(progress?.inputs) && JSON.stringify(a.snapshot.notes) === JSON.stringify(progress?.notes)
}

export function timingCommand(type: CommandType | null | undefined): type is TimingCommandType { return type === 'resume' || type === 'pause' }
/** Commands that never freeze the board: the progress autosave and the active-time resume/pause. */
function backgroundCommand(type: CommandType | null | undefined) { return type === 'progress' || timingCommand(type) }

/**
 * A pending command that freezes the board. A background progress save never does: edits made while it is in
 * flight stay local and dirty, and the next save sends them. Official commands (hint, submit, reveal, attempt) do.
 */
export function editBlockingCommand(state: Pick<GameState, 'pending' | 'pendingType'>) {
  return state.pending && !backgroundCommand(state.pendingType)
}

export class PuzzleController {
  client: SessionClient
  store: DraftStore
  random: RandomSource
  target = 'daily'
  serverOffset = 0
  private generation = 0
  private listeners = new Set<() => void>()
  private writes: Promise<unknown> = Promise.resolve()
  private operation = false
  /** Counts begin() calls, so a background refresh can tell that a command ran while it was fetching. */
  private operations = 0
  /** A background refresh was overtaken by a running command: re-run it once that command settles (load generation). */
  private refreshAfterSettle: number | null = null
  /** Resolves when the current perform()/retryPending() settles; official commands wait on it behind a progress save. */
  private settled: Promise<void> | null = null
  private settle: (() => void) | null = null
  private online = true
  private active = true
  private disposed = false
  private editsLocked = false
  private analysisTicket = 0
  private clock = new ServerClock()
  private queuedTarget: string | null = null
  private saveTimer: ReturnType<typeof setTimeout> | undefined
  /** Auto-analysis timing: debounce after a change, minimum gap between request starts, pause after a 429. */
  analysisTiming = { debounce: 600, gap: 3000, ratePause: 60_000 }
  private analysisTimer: ReturnType<typeof setTimeout> | undefined
  private rateTimer: ReturnType<typeof setTimeout> | undefined
  private autoInFlight: string | null = null
  private autoFollowUp = false
  private autoRunTicket = -1
  private lastAnalysisStart = -Infinity
  /** Active play time: resume heartbeat cadence, and how long a failed timing command may still be retried as itself. */
  timingTiming = { heartbeat: 60_000, retryWindow: 45_000 }
  private gameFocused = false
  private heartbeatTimer: ReturnType<typeof setInterval> | undefined
  /** The attempt this run last resumed (a confirmed resume receipt); cleared by pause, offline and owner change. */
  private resumedAttempt: string | null = null
  /** A timing command of this run still in the outbox after a transient failure, kept for a same-id retry. */
  private storedTiming: { pending: PendingCommand; at: number } | null = null
  /** The running pause (flush, then pause); loads wait for it so the paused board is still current. */
  private pausing: Promise<void> | null = null
  /** The display clock of `data` stops at `at` (server ms): blurred, backgrounded or offline. A new response unfreezes it. */
  private frozen: { data: Envelope<PuzzleData>; at: number } | null = null
  private operationType: CommandType | null = null
  private state: GameState = { identity: null, data: null, draft: null, loading: false, localSaved: true, offline: false, busy: null, pending: false, pendingType: null, error: null, failure: null, notice: null, conflict: null, checked: null, analysis: null, analyzing: false, analysisError: null, autoAnalysis: false, analysisPaused: null }
  constructor(client: SessionClient, store: DraftStore, random: RandomSource) { this.client = client; this.store = store; this.random = random }
  subscribe = (callback: () => void) => { this.listeners.add(callback); return () => { this.listeners.delete(callback) } }
  getSnapshot = () => this.state
  private publish(change: Partial<GameState>) { this.state = { ...this.state, ...change }; this.listeners.forEach(listener => listener()) }
  private async persist(draft: Draft) {
    if (this.state.draft === draft && this.state.identity?.id === draft.owner) this.publish({ localSaved: false })
    const writing = this.writes.then(() => this.store.saveDraft(draft))
    this.writes = writing.catch(() => undefined)
    try { await writing; if (this.state.draft === draft) this.publish({ localSaved: true }) }
    catch { if (this.state.draft === draft && this.state.identity?.id === draft.owner) this.publish({ error: 'This edit could not be saved on this device. Free storage and retry before closing the app.', localSaved: false }); throw new Error('Local save failed') }
  }
  /** `rerun` (internal): this is the single re-run of an overtaken background refresh, never re-run again. */
  async load(target = this.target, rerun = false) {
    if (this.pausing) await this.pausing
    if (this.operation) { if (target !== this.target) { this.queuedTarget = target; this.publish({ loading: true }) }; return } // Preserve a warm-link/navigation intent until the current command settles.
    clearTimeout(this.saveTimer)
    const generation = ++this.generation
    const changedTarget = this.target !== target
    this.target = target
    if (changedTarget) { this.analysisTicket++; this.stopAutoAnalysis(); this.publish({ data: null, draft: null, notice: null, checked: null, analysis: null, analyzing: false, analysisError: null, autoAnalysis: false, analysisPaused: null }) }
    // Refreshing the board already on screen (poll, focus, foreground, reconnect) is silent: no loading state, so
    // tools, keypad and cells stay usable. Edits made meanwhile are merged (the latest on-screen draft is the local
    // side). If a command or timing call runs meanwhile, this fetch is older than its receipt and is dropped, then
    // re-run once after that call settles. A first load, a new target or a new owner shows loading.
    const shownData = this.state.data
    let silent = !changedTarget && Boolean(shownData && this.state.draft?.puzzleId === shownData.data.puzzle.id)
    const operations = this.operations
    const overtaken = () => silent && (this.operation || this.operations !== operations || this.state.data !== shownData)
    const dropOvertaken = () => {
      if (this.state.draft?.dirty && !this.state.pending && !this.state.conflict) this.scheduleSync()
      if (rerun) return
      if (this.operation) this.refreshAfterSettle = this.generation
      else this.rerunRefresh(this.generation)
    }
    if (!silent) this.publish({ loading: true, error: null, failure: null, conflict: null })
    try {
      await this.writes
      const identity = await this.client.ensureSession()
      if (generation !== this.generation) return
      // A new owner must never see the previous owner's cached board.
      if (this.state.identity?.id !== identity.user.id) {
        this.analysisTicket++; this.stopAutoAnalysis()
        if (silent) { silent = false; this.publish({ loading: true, error: null, failure: null, conflict: null }) }
        this.publish({ data: null, draft: null, checked: null, analysis: null, analyzing: false, analysisError: null, autoAnalysis: false, analysisPaused: null })
      }
      this.publish({ identity: identity.user })
      let response: Envelope<PuzzleData>
      let offline = false
      let fallback: ApiError | null = null // A silent refresh shows its failure only if its result is kept.
      try {
        if (!this.online) throw new ApiError(0, 'OFFLINE', 'You are offline. Your saved draft is available on this device.')
        response = await this.client.call(`/puzzles/${encodeURIComponent(target)}`, {}, puzzleDataSchema) as Envelope<PuzzleData>
      } catch (error) {
        if (!(error instanceof ApiError) || error.status !== 0 && error.status < 500) throw error
        if (silent) fallback = error
        else this.publish({ failure: error, error: error.message })
        const cached = await this.store.getPuzzle(identity.user.id, target)
        if (!cached && error.code === 'INVALID_RESPONSE') throw error
        if (!cached) throw new ApiError(error.status, 'CACHE_MISS', 'No saved copy of this puzzle exists for this player. Reconnect when the service is available to load it.')
        response = cached
        offline = true
      }
      if (generation !== this.generation) return
      let local = await this.store.getDraft(identity.user.id, response.data.puzzle.id)
      if (generation !== this.generation || this.state.identity?.id !== identity.user.id) return
      let pending = (await this.store.commands(identity.user.id)).find(command => command.puzzleId === response.data.puzzle.id)
      if (generation !== this.generation || this.state.identity?.id !== identity.user.id) return
      if (overtaken()) { dropOvertaken(); return }
      // A timing command never waits as an operation. One from an earlier run (or seen offline) is stale and is
      // dropped, not replayed; this run's own recent one stays for its same-id retry by the next resume/pause.
      if (pending && timingCommand(pending.body.type)) {
        const own = this.storedTiming?.pending.body.commandId === pending.body.commandId
        if (!own || offline) { await this.store.discardCommand(pending.owner, pending.puzzleId); if (own) this.storedTiming = null }
        pending = undefined
        if (generation !== this.generation || this.state.identity?.id !== identity.user.id) return
        if (overtaken()) { dropOvertaken(); return }
      }
      // A silent refresh merges onto what is on screen now: a score typed during the fetch is the newest local side.
      const latest = this.state.draft
      if (silent && latest?.owner === identity.user.id && latest.puzzleId === response.data.puzzle.id) local = latest
      const remoteAttemptId = response.data.progress?.currentAttempt?.id ?? null
      const conflict = !pending && !offline && local?.dirty &&
        (local.attemptId !== remoteAttemptId || local.revision !== (response.data.progress?.revision ?? 0) || terminal(response.data.progress)) ? response : null
      // Keep the original draft and its base until the user chooses or the known
      // command receipt settles. A different attempt/terminal server snapshot
      // must not erase unsynced notes merely because it cannot be merged.
      const draft = local?.dirty && (conflict || pending || offline)
        ? local : mergeDraft(response.data.puzzle, response.data.progress, identity.user.id, local)
      if (offline) this.clock.cached(response.meta.serverTime)
      else this.clock.align(response.meta.serverTime)
      this.serverOffset = Date.parse(response.meta.serverTime) - Date.now()
      if (offline) this.serverOffset = 0 // Offline display is an estimate; only reconnect can re-establish official time.
      // A cached ACTIVE attempt does not tick: the server stops counting without heartbeats.
      this.frozen = offline ? { data: response, at: Date.parse(response.meta.serverTime) } : null
      if (this.state.draft?.attemptId !== draft.attemptId || this.state.data?.data.puzzle.id !== response.data.puzzle.id) { this.analysisTicket++; this.publish({ checked: null, analysis: null, analyzing: false, analysisError: null }) }
      const attemptStatus = response.data.progress?.currentAttempt?.status
      const notice = attemptStatus && !isKnown(ATTEMPT_STATUS_VALUES, attemptStatus) ? UPDATE_REQUIRED_NOTICE
        : this.state.data?.data.puzzle.id === response.data.puzzle.id ? this.state.notice : null
      this.publish({ data: response, draft, offline, pending: Boolean(pending), pendingType: pending?.body.type ?? null, busy: null, conflict, loading: false, notice, ...(!silent ? {} : fallback ? (this.state.error === fallback.message ? {} : { failure: fallback, error: fallback.message }) : { error: null, failure: null }) })
      if (!conflict) await this.persist(draft)
      if (generation !== this.generation || this.state.identity?.id !== identity.user.id) return
      if (!offline) {
        await this.cache(response, identity.user.id, target)
        if (generation !== this.generation || this.state.identity?.id !== identity.user.id) return
        if (pending) { await this.retryPending(); await this.ensureResumed() }
        else if (!draft.attemptId && !terminal(response.data.progress)) { if (this.operation || this.state.pending) return; await this.perform('attempt', () => ({ kind: 'STANDARD', forceNew: false })); await this.ensureResumed() }
        else {
          // Resume first: a move reaching a paused attempt would add idle time (docs/mobile/api-v1.md ordering).
          await this.ensureResumed()
          if (generation === this.generation && this.state.draft?.dirty && !this.state.conflict) this.scheduleSync()
        }
      }
    } catch (error) {
      if (generation === this.generation) this.publish({ loading: false, failure: error, error: error instanceof Error ? error.message : 'Could not load the puzzle.' })
    } finally { if (generation === this.generation) this.requestAnalysis() }
  }
  private async cache(response: Envelope<PuzzleData>, owner: string, target: string) {
    await this.store.savePuzzle(owner, response.data.puzzle.id, response)
    if (target === 'daily' && response.data.puzzle.mode === 'daily') await this.store.savePuzzle(owner, 'daily', response)
  }
  setScore(matchId: string, side: Side, value: string) {
    const { data, draft, conflict } = this.state
    if (this.editsLocked || !data || !draft || conflict || this.state.loading || terminal(data.data.progress) || editBlockingCommand(this.state)) return false
    if (!data.data.puzzle.matches.some(match => match.id === matchId) || source(data.data.puzzle, draft.snapshot, matchId, side) !== 'entry' || !/^(?:\d{1,2})?$/.test(value) || Number(value) > 19) return false
    const snapshot = JSON.parse(JSON.stringify(draft.snapshot)) as Draft['snapshot']
    snapshot.inputs[matchId] ??= { home: null, away: null }
    snapshot.inputs[matchId][side] = value === '' ? null : Number(value)
    snapshot.updatedAt = new Date().toISOString()
    const next = { ...draft, snapshot, dirty: true }
    this.publish({ draft: next, notice: null, checked: null })
    void this.persist(next).then(() => this.scheduleSync()).catch(() => undefined)
    this.requestAnalysis()
    return true
  }
  setNote(matchId: string, value: string) {
    const { data, draft, conflict } = this.state
    if (this.editsLocked || !data || !draft || conflict || this.state.loading || terminal(data.data.progress) || editBlockingCommand(this.state)) return
    const snapshot = JSON.parse(JSON.stringify(draft.snapshot)) as Draft['snapshot']
    if (!data.data.puzzle.matches.some(match => match.id === matchId)) return
    snapshot.notes[matchId] = { home: draft.snapshot.notes[matchId]?.home ?? '', away: draft.snapshot.notes[matchId]?.away ?? '', match: value.slice(0, 180) }
    snapshot.updatedAt = new Date().toISOString()
    const next = { ...draft, snapshot, dirty: true }
    this.publish({ draft: next })
    void this.persist(next).then(() => this.scheduleSync()).catch(() => undefined)
  }
  /** Replaces one side's pencil candidates. Refuses non-entry cells and cells holding a legacy free-text note. */
  setCandidates(matchId: string, side: Side, values: number[]) {
    if (!values.every(n => Number.isInteger(n) && n >= 0 && n <= 19)) return false
    const written = this.writeSideNote(matchId, side, formatCandidates(values), current => parseCandidates(current) !== null)
    if (written) this.requestAnalysis()
    return written
  }
  /** Removes a legacy free-text side note (or any side note) for that side only. */
  clearSideNote(matchId: string, side: Side) {
    return this.writeSideNote(matchId, side, '', () => true)
  }
  private writeSideNote(matchId: string, side: Side, text: string, allowed: (current: string) => boolean) {
    const { data, draft, conflict } = this.state
    if (this.editsLocked || !data || !draft || conflict || this.state.loading || terminal(data.data.progress) || editBlockingCommand(this.state)) return false
    if (!data.data.puzzle.matches.some(match => match.id === matchId) || source(data.data.puzzle, draft.snapshot, matchId, side) !== 'entry') return false
    const existing = draft.snapshot.notes[matchId]
    if (!allowed(existing?.[side] ?? '')) return false
    if ((existing?.[side] ?? '') === text) return true
    const snapshot = JSON.parse(JSON.stringify(draft.snapshot)) as Draft['snapshot']
    snapshot.notes[matchId] = { home: existing?.home ?? '', away: existing?.away ?? '', match: existing?.match ?? '', [side]: text }
    snapshot.updatedAt = new Date().toISOString()
    const next = { ...draft, snapshot, dirty: true }
    this.publish({ draft: next })
    void this.persist(next).then(() => this.scheduleSync()).catch(() => undefined)
    return true
  }
  private scheduleSync() {
    clearTimeout(this.saveTimer)
    if (!this.disposed && this.active && this.online && !this.state.offline && !this.state.conflict) this.saveTimer = setTimeout(() => { void this.sync().catch(() => undefined) }, 1200)
  }
  async sync() {
    // An edit not yet on the device re-arms the save itself once its local write succeeds (persist().then(scheduleSync)).
    if (this.operation || this.state.pending || this.state.offline || !this.state.localSaved || !this.state.draft?.dirty || !this.state.draft.attemptId || this.state.conflict) return
    return this.perform('progress', () => {
      const draft = this.state.draft!
      return { attemptId: draft.attemptId, progress: { ...draft.snapshot, elapsedTimeSec: this.elapsed() } }
    })
  }
  elapsed(now?: number) {
    const { draft, data } = this.state
    if (!draft) return 0
    const until = data && this.frozen?.data === data ? this.frozen.at : undefined
    return secondsElapsed(data?.data.progress ?? null, draft.snapshot, now === undefined ? 0 : this.serverOffset, now ?? this.clock.now(), data ? { serverTime: data.meta.serverTime, until } : undefined)
  }
  async analyze() {
    const { data, draft, identity } = this.state
    if (!data || !draft || !identity || !draft.attemptId || !analyzeModeFor(data.data.puzzle) || terminal(data.data.progress)) throw new ApiError(403, 'ANALYSIS_UNAVAILABLE', 'Board analysis is available in Beginner levels 1–15.')
    if (this.state.analyzing) return
    if (this.editsLocked || this.state.loading || this.operation || this.state.pending || this.state.conflict || this.state.offline) throw new ApiError(409, 'BOARD_BUSY', 'Connect and confirm pending operations before analyzing the board.')
    const ticket = ++this.analysisTicket, puzzle = data.data.puzzle
    const inputs = JSON.parse(JSON.stringify(draft.snapshot.inputs)) as typeof draft.snapshot.inputs
    const key = boardKey(puzzle, inputs)
    const valid = () => !this.disposed && ticket === this.analysisTicket && this.state.identity?.id === identity.id && this.state.draft?.puzzleId === draft.puzzleId && this.state.draft.attemptId === draft.attemptId
    this.lastAnalysisStart = Date.now()
    this.publish({ analyzing: true, analysisError: null })
    try {
      const response = await this.client.call(`/puzzles/${encodeURIComponent(puzzle.id)}/analyze`, { method: 'POST', body: JSON.stringify({ inputs }) }, analyzeBoardDataSchema, identity.id)
      if (valid()) this.publish({ analysis: { key, data: response.data } })
    } catch (error) {
      if (valid()) this.publish({ analysisError: error instanceof Error ? error.message : 'Could not analyze this board.', ...(error instanceof ApiError && (error.status === 401 || error.status === 0 || error.status >= 500) ? { failure: error } : {}) })
    } finally { if (valid()) this.publish({ analyzing: false }); this.requestAnalysis() }
  }
  /** Turns Analyze mode on or off. On: analyze the current board now (debounced); off: cancel anything waiting. */
  setAutoAnalysis(on: boolean) {
    if (!on || this.disposed) {
      this.stopAutoAnalysis()
      if (this.state.autoAnalysis || this.state.analysisPaused) this.publish({ autoAnalysis: false, analysisPaused: null })
      return
    }
    if (!this.state.autoAnalysis) this.publish({ autoAnalysis: true, analysisPaused: this.online ? null : 'offline' })
    this.requestAnalysis()
  }
  /**
   * Analyze mode refresh (spec §5.3, §11): 600 ms after the last change, at least 3 s between request starts,
   * the latest board wins. Busy, offline and rate-limited boards are skipped silently and retried later;
   * nothing here sets `failure` or opens an error screen.
   */
  requestAnalysis() {
    if (this.disposed || !this.state.autoAnalysis) return
    clearTimeout(this.analysisTimer)
    this.analysisTimer = setTimeout(() => this.fireAnalysis(), this.analysisTiming.debounce)
  }
  private stopAutoAnalysis() {
    clearTimeout(this.analysisTimer); clearTimeout(this.rateTimer)
    this.analysisTimer = this.rateTimer = undefined
    this.autoFollowUp = false
  }
  private fireAnalysis() {
    this.analysisTimer = undefined
    if (this.disposed || !this.state.autoAnalysis || this.state.analysisPaused === 'rate') return
    const { data, draft, identity } = this.state
    if (!data || !draft || !identity || !draft.attemptId || !analyzeModeFor(data.data.puzzle) || terminal(data.data.progress)) return
    const key = boardKey(data.data.puzzle, draft.snapshot.inputs)
    if (this.autoInFlight !== null) {
      // One request at a time: drop the in-flight result if its board is no longer current, then follow up once.
      if (this.autoInFlight !== key && this.autoRunTicket === this.analysisTicket) this.analysisTicket++
      this.autoFollowUp = true
      return
    }
    // Only the device's connectivity pauses analysis; setOnline(true) retries. A cached or unconfirmed board (`state.offline`)
    // can still be analyzed read-only once the device is online; a failed request stays silent.
    if (!this.online) { if (this.state.analysisPaused !== 'offline') this.publish({ analysisPaused: 'offline' }); return }
    if (this.state.analysisPaused === 'offline') this.publish({ analysisPaused: null })
    if (this.state.analysis?.key === key) return
    const wait = this.lastAnalysisStart + this.analysisTiming.gap - Date.now()
    if (wait > 0) { this.analysisTimer = setTimeout(() => this.fireAnalysis(), wait); return }
    // BOARD_BUSY: the settling load, command or manual analysis calls requestAnalysis() again.
    if (this.editsLocked || this.state.loading || this.operation || this.state.pending || this.state.conflict || this.state.analyzing) return
    void this.runAutoAnalysis(key)
  }
  private async runAutoAnalysis(key: string) {
    const { data, draft, identity } = this.state
    if (!data || !draft || !identity) return
    const ticket = ++this.analysisTicket, puzzle = data.data.puzzle
    const inputs = JSON.parse(JSON.stringify(draft.snapshot.inputs)) as typeof draft.snapshot.inputs
    const owned = () => !this.disposed && this.state.identity?.id === identity.id && this.state.draft?.puzzleId === draft.puzzleId && this.state.draft.attemptId === draft.attemptId
    const valid = () => owned() && ticket === this.analysisTicket
    this.autoInFlight = key; this.autoRunTicket = ticket; this.autoFollowUp = false; this.lastAnalysisStart = Date.now()
    this.publish({ analyzing: true, analysisError: null })
    try {
      const response = await this.client.call(`/puzzles/${encodeURIComponent(puzzle.id)}/analyze`, { method: 'POST', body: JSON.stringify({ inputs }) }, analyzeBoardDataSchema, identity.id)
      if (valid()) this.publish({ analysis: { key, data: response.data } })
    } catch (error) {
      if (valid()) {
        const message = error instanceof Error ? error.message : 'Could not analyze this board.'
        if (error instanceof ApiError && error.status === 429) {
          this.publish({ analysisPaused: 'rate', analysisError: message })
          clearTimeout(this.rateTimer)
          this.rateTimer = setTimeout(() => { this.rateTimer = undefined; if (this.state.analysisPaused === 'rate') this.publish({ analysisPaused: null }); this.fireAnalysis() }, this.analysisTiming.ratePause)
        } else this.publish({ analysisError: message }) // Keep the last result; no failure screen.
      }
    } finally {
      this.autoInFlight = null
      // Superseded or not, this run is over; only an owner change (already reset) skips this.
      if (owned()) this.publish({ analyzing: false })
      if (this.autoFollowUp) { this.autoFollowUp = false; this.fireAnalysis() }
    }
  }
  async hint() {
    return this.perform('hint', commandId => {
      const draft = this.state.draft!
      return { attemptId: draft.attemptId, hintType: 'reveal', requestId: commandId, expectedHintCount: draft.snapshot.hintsUsed, currentInputs: draft.snapshot.inputs, notes: draft.snapshot.notes }
    })
  }
  async submit() {
    return this.perform('submit', () => {
      const draft = this.state.draft!
      return { attemptId: draft.attemptId, inputs: draft.snapshot.inputs, notes: draft.snapshot.notes, timeTakenSec: this.elapsed() }
    })
  }
  async reveal() {
    return this.perform('reveal', () => { const draft = this.state.draft!; return { attemptId: draft.attemptId, currentInputs: draft.snapshot.inputs, notes: draft.snapshot.notes, elapsedTimeSec: this.elapsed() } })
  }
  async replay() {
    if (this.editsLocked) throw new Error('Wait for the session change.')
    const result = await this.perform('attempt', () => ({ kind: 'REPLAY', forceNew: true }))
    void this.ensureResumed()
    return result
  }
  /** Marks the start of an operation; `finish()` in its finally releases anyone waiting on `settled`. */
  private begin(type: CommandType | null = null) {
    this.operation = true
    this.operations++
    this.operationType = type
    this.settled = new Promise<void>(resolve => { this.settle = resolve })
  }
  private finish() {
    this.operation = false
    this.operationType = null
    const settle = this.settle
    this.settled = this.settle = null
    settle?.()
    if (this.refreshAfterSettle !== null) { const generation = this.refreshAfterSettle; this.refreshAfterSettle = null; this.rerunRefresh(generation) }
  }
  /** Re-runs an overtaken background refresh once, unless another load has started since. */
  private rerunRefresh(generation: number) {
    void Promise.resolve().then(() => { if (!this.disposed && generation === this.generation && !this.operation) return this.load(this.target, true) })
  }
  private async perform(type: CommandType, payload: (id: string) => Record<string, unknown>) {
    // An official command waits for a background progress save instead of failing, then re-checks every guard.
    while (type !== 'progress' && this.operation && (backgroundCommand(this.operationType) || this.state.pendingType === 'progress') && this.settled) await this.settled
    if (this.editsLocked && type !== 'progress' && type !== 'attempt') throw new Error('Wait for the session change.')
    if (this.state.loading) throw new ApiError(409, 'BOARD_LOADING', 'Wait for the board to finish loading.')
    // This synchronous latch closes the event-loop gap before SQLite/React update.
    if (this.operation || this.state.pending) throw new ApiError(409, 'COMMAND_PENDING', 'Finish confirming the pending operation before starting another.')
    if (this.state.conflict) throw new ApiError(409, 'DRAFT_CONFLICT', 'Choose which draft to keep before continuing.')
    const { identity, draft, data } = this.state
    if (!identity || !draft || !data || this.state.offline) throw new ApiError(0, 'OFFLINE', 'Connect to continue. Your local draft is preserved.')
    if (type !== 'attempt' && terminal(data.data.progress)) throw new ApiError(409, 'ATTEMPT_FINISHED', 'This attempt has ended. Start a new attempt to play again.')
    this.begin(type)
    if (type !== 'progress') { this.analysisTicket++; this.publish({ analyzing: false, analysisError: null, ...(type === 'attempt' || type === 'reveal' ? { analysis: null } : {}) }) }
    clearTimeout(this.saveTimer)
    const earlier = { error: this.state.error, failure: this.state.failure }
    this.publish({ busy: type, pending: true, pendingType: type, error: null })
    let pending: PendingCommand | null = null
    try {
      await this.writes
      if (type === 'progress') {
        // Typing during the save queues more local writes; wait for them rather than failing the background save.
        for (let tries = 0; !this.state.localSaved && tries < 3; tries++) await this.writes
        // Still not on the device: skip this save and keep any storage warning (one raised during the wait wins over
        // the earlier one). The next successful local write re-arms it.
        if (!this.state.localSaved) { this.publish({ pending: false, pendingType: null, error: this.state.error ?? earlier.error, failure: this.state.failure ?? earlier.failure }); return }
      }
      if (!this.state.localSaved) throw new Error('Save this draft on the device before sending an operation.')
      await this.dropStoredTiming() // A board command takes the outbox slot from a failed timing command.
      const commandId = this.random.uuid()
      pending = { owner: identity.id, puzzleId: draft.puzzleId, body: { commandId, type, baseRevision: this.state.draft!.revision, payload: payload(commandId) } }
      await this.store.putCommand(pending)
      return await this.sendPending(pending, false)
    } catch (error) {
      await this.failed(error, pending)
      throw error
    } finally {
      this.publish({ busy: null })
      if (!this.state.pending && this.state.draft?.dirty && this.state.localSaved) this.scheduleSync()
      if (this.queuedTarget) { const target = this.queuedTarget; this.queuedTarget = null; this.finish(); void this.load(target) }
      else { this.finish(); this.requestAnalysis() }
    }
  }
  async retryPending() {
    if (this.operation || this.state.loading || !this.state.identity || !this.state.draft) return
    // Acquire before the first SQLite await, just as perform() does.
    this.begin()
    const owner = this.state.identity.id
    const puzzleId = this.state.draft.puzzleId
    let pending: PendingCommand | null = null
    try {
      pending = (await this.store.commands(owner)).find(command => command.puzzleId === puzzleId) ?? null
      if (this.state.identity?.id !== owner || this.state.draft?.puzzleId !== puzzleId) return
      if (pending && timingCommand(pending.body.type)) { if (this.storedTiming?.pending.body.commandId === pending.body.commandId) this.storedTiming = null; await this.store.discardCommand(owner, puzzleId); pending = null }
      if (!pending) { this.publish({ pending: false, pendingType: null }); return }
      this.operationType = pending.body.type
      this.publish({ pending: true, pendingType: pending.body.type, busy: pending.body.type, error: null })
      return await this.sendPending(pending, true)
    }
    catch (error) {
      if (pending) await this.failed(error, pending)
      else this.publish({ error: error instanceof Error ? error.message : 'Could not read the pending operation.' })
      throw error
    }
    finally { this.publish({ busy: null }); if (!this.state.pending && this.state.draft?.dirty) this.scheduleSync(); if (this.queuedTarget) { const target = this.queuedTarget; this.queuedTarget = null; this.finish(); void this.load(target) } else { this.finish(); this.requestAnalysis() } }
  }
  /** Sends a stored command; with `reconcile` it first asks for its receipt. `replayed`: the receipt is an earlier one. */
  private async transmit(pending: PendingCommand, reconcile: boolean) {
    if ((await this.client.ensureSession()).user.id !== pending.owner) throw new ApiError(0, 'OWNER_CHANGED', 'Identity changed. The original operation is preserved for its owner.')
    let response: Envelope<CommandData>, replayed = false
    const path = `/puzzles/${encodeURIComponent(pending.puzzleId)}/commands`
    if (reconcile) {
      try { response = await this.client.call(`${path}/${pending.body.commandId}`, {}, puzzleCommandResultSchema, pending.owner) as Envelope<CommandData>; replayed = true }
      catch (error) {
        if (!(error instanceof ApiError) || error.status !== 404) throw error
        response = await this.client.call(path, { method: 'POST', body: JSON.stringify(pending.body) }, puzzleCommandResultSchema, pending.owner) as Envelope<CommandData>
      }
    } else response = await this.client.call(path, { method: 'POST', body: JSON.stringify(pending.body) }, puzzleCommandResultSchema, pending.owner) as Envelope<CommandData>
    if (response.data.commandId !== pending.body.commandId) throw new ApiError(0, 'INVALID_RECEIPT', 'The operation receipt does not match. Retry confirmation.')
    return { response, replayed: replayed || Boolean(response.data.result.idempotencyReplayed) }
  }
  private async sendPending(pending: PendingCommand, reconcile: boolean) {
    const { response } = await this.transmit(pending, reconcile)
    await this.writes
    const current = this.state
    if (!current.data || current.identity?.id !== pending.owner || current.data.data.puzzle.id !== pending.puzzleId) throw new ApiError(0, 'OWNER_CHANGED', 'Identity changed. The original operation is preserved for its owner.')
    const oldReceipt = response.data.revision < (current.data.data.progress?.revision ?? 0)
    const progress = oldReceipt ? current.data.data.progress! : { ...response.data.result.progress, revision: response.data.revision }
    const needsChoice = oldReceipt && current.draft?.dirty &&
      (current.draft.revision !== progress.revision || current.draft.attemptId !== (progress.currentAttempt?.id ?? null) || terminal(progress))
    const firstAttemptDraft = current.draft?.dirty && current.draft.attemptId === null && pending.body.type === 'attempt' && pending.body.payload.kind === 'STANDARD' && !pending.body.payload.forceNew ? { ...current.draft, attemptId: progress.currentAttempt?.id ?? null } : null
    const newerDraft = firstAttemptDraft ?? (current.draft && pending.body.type === 'progress' && !entriesEqual(current.draft, pending.body.payload) ? current.draft : null)
    let draft = needsChoice ? current.draft! : mergeDraft(current.data.data.puzzle, progress, pending.owner, newerDraft, true)
    await this.store.acknowledge(pending, draft)
    // Edits stay open during a progress save, so the player may have typed while the receipt was being stored.
    // That newer board wins over the receipt's copy and stays dirty for the next save.
    const latest = this.state.draft
    const typed = pending.body.type === 'progress' && !needsChoice && latest !== current.draft && latest?.owner === pending.owner && latest.puzzleId === pending.puzzleId && latest.dirty
    if (typed) draft = mergeDraft(current.data.data.puzzle, progress, pending.owner, latest, true)
    const data = { data: { puzzle: current.data.data.puzzle, progress }, meta: oldReceipt ? current.data.meta : response.meta }
    this.clock.align(data.meta.serverTime)
    this.serverOffset = Date.parse(data.meta.serverTime) - Date.now()
    const notice = needsChoice ? 'The previous operation was confirmed. The server has newer changes; choose which draft to keep.'
      : response.data.result.hint?.message ?? response.data.result.feedback?.message ?? (pending.body.type === 'reveal' ? 'Answer shown. This assisted attempt does not unlock a level.' : progress.currentAttempt?.status === 'SOLVED' ? 'Puzzle solved. Your result is saved.' : null)
    const checked = !oldReceipt && pending.body.type === 'submit' && response.data.result.feedback
      ? { owner: pending.owner, puzzleId: pending.puzzleId, attemptId: draft.attemptId, key: boardKey(data.data.puzzle, pending.body.payload.inputs as typeof draft.snapshot.inputs), feedback: response.data.result.feedback }
      : pending.body.type === 'progress' ? this.state.checked : null
    if (pending.body.type === 'attempt' || pending.body.type === 'reveal') { this.analysisTicket++; this.publish({ analysis: null, analyzing: false, analysisError: null }) }
    this.publish({ data, draft, checked, pending: false, pendingType: null, localSaved: true, offline: false, notice, error: null, failure: null, conflict: needsChoice ? data : null })
    if (typed) await this.persist(draft).catch(() => undefined) // persist() reports a failed device save itself.
    await this.cache(data, pending.owner, this.target)
    return response.data
  }
  private async failed(error: unknown, pending: PendingCommand | null) {
    if (pending && (this.state.identity?.id !== pending.owner || this.state.data?.data.puzzle.id !== pending.puzzleId)) return
    const knownRejection = error instanceof ApiError && error.status >= 400 && error.status < 500 && ![401, 408, 426, 429].includes(error.status) && error.code !== 'OWNER_CHANGED'
    if (pending && knownRejection) {
      await this.store.discardCommand(pending.owner, pending.puzzleId)
      this.publish({ pending: false, pendingType: null })
      if (error instanceof ApiError && error.status === 409) {
        try {
          const response = await this.client.call(`/puzzles/${encodeURIComponent(pending.puzzleId)}`, {}, puzzleDataSchema) as Envelope<PuzzleData>
          this.publish({ conflict: response })
        } catch { /* Keep the local draft and ask for an explicit reload. */ }
      }
    } else if (!pending) this.publish({ pending: false, pendingType: null })
    this.publish({ failure: error, error: error instanceof Error ? error.message : 'Could not confirm the operation.', ...(error instanceof ApiError && error.status === 0 ? { offline: true } : {}) })
  }
  async resolveConflict(choice: 'server' | 'local') {
    if (!this.state.conflict || !this.state.identity) return
    const response = this.state.conflict
    if (choice === 'local' && (terminal(response.data.progress) || this.state.draft?.attemptId !== (response.data.progress?.currentAttempt?.id ?? null))) {
      this.publish({ error: 'The server has finished or replaced this attempt. Your local draft is preserved. Use the server board to continue.' })
      return
    }
    if (this.state.draft?.dirty) await this.store.archiveDraft(this.state.draft)
    const draft = mergeDraft(response.data.puzzle, response.data.progress, this.state.identity.id, choice === 'local' ? this.state.draft : null)
    this.publish({ data: response, draft, conflict: null, error: null, offline: false, checked: null, analysis: null, analyzing: false, analysisError: null })
    this.analysisTicket++
    await this.persist(draft)
    if (draft.dirty) this.scheduleSync()
  }
  async flushBeforeAccountChange(owner = this.state.identity?.id) {
    await this.writes
    if (!owner) return
    await this.settleBackground()
    if (this.operation) throw new Error('Wait for the current operation before changing accounts.')
    if (this.state.identity?.id === owner) await this.pauseTiming() // Flushes this board, then pauses its active time.
    // Best effort: a pause that failed transiently must not hold the owner change (the server caps the segment).
    if (!this.operation && this.storedTiming?.pending.owner === owner) await this.dropStoredTiming()
    const original = this.target
    const hadBoard = Boolean(this.state.data)
    const pending = await this.store.commands(owner)
    const dirty = (await this.store.drafts(owner)).filter(draft => draft.dirty)
    for (const puzzleId of new Set([...pending.map(command => command.puzzleId), ...dirty.map(draft => draft.puzzleId)])) {
      await this.load(puzzleId)
      if (this.state.identity?.id !== owner || this.state.draft?.puzzleId !== puzzleId || this.state.error || this.state.conflict || this.state.pending || this.state.offline) throw new Error('Reconnect and resolve all guest drafts before changing accounts.')
      if (this.state.draft.dirty) await this.sync()
    }
    if (this.operation || (await this.store.drafts(owner)).some(draft => draft.dirty) || (await this.store.commands(owner)).length) throw new Error('Reconnect and finish syncing your guest progress before changing accounts.')
    if (hadBoard && this.target !== original) await this.load(original)
    else if (!hadBoard) { await this.resetOwner(); this.target = original }
    return { commandsSettled: true, draftsSynced: true } as const
  }
  lockEdits(locked: boolean) { this.editsLocked = locked }
  clearFailure() { this.publish({ failure: null, error: null }) }
  hasOperation() { return this.operation }
  /** Waits out a running pause and any in-flight background command (autosave, resume/pause); an official one keeps running. */
  async settleBackground() {
    if (this.pausing) await this.pausing
    while (this.operation && backgroundCommand(this.operationType) && this.settled) await this.settled
  }
  setOnline(online: boolean) {
    this.online = online
    if (!online) { this.freezeClock(); this.resumedAttempt = null } // The server stops counting; reconnecting resumes.
    if (!online) { clearTimeout(this.saveTimer); this.publish({ offline: true, ...(this.state.autoAnalysis ? { analysisPaused: 'offline' as const } : {}) }) }
    else this.requestAnalysis()
  }
  async resetOwner() {
    if (this.operation) throw new Error('Wait for the pending operation before changing sessions.')
    this.generation++
    this.analysisTicket++
    clearTimeout(this.saveTimer)
    this.stopAutoAnalysis()
    this.resumedAttempt = null; this.storedTiming = null; this.frozen = null
    await this.writes
    this.publish({ identity: null, data: null, draft: null, conflict: null, pending: false, pendingType: null, busy: null, error: null, failure: null, notice: null, loading: false, localSaved: true, checked: null, analysis: null, analyzing: false, analysisError: null, autoAnalysis: false, analysisPaused: null })
  }
  async onMemoryWarning() { this.analysisTicket++; this.publish({ checked: null, analysis: null, analyzing: false, analysisError: null }); await this.writes }
  onForeground() { this.active = true; this.syncHeartbeat() }
  async onBackground() { this.active = false; this.syncHeartbeat(); clearTimeout(this.saveTimer); await this.writes; await this.pauseTiming() }
  dispose() { this.disposed = true; clearTimeout(this.saveTimer); this.stopAutoAnalysis(); this.syncHeartbeat(); this.generation++; this.listeners.clear() }

  // ---- Active play time (docs/mobile/api-v1.md resume/pause) ----
  // The server measures time; the client only reports that the game screen is open (resume, repeated as a heartbeat)
  // or closed (pause). Timing commands use the outbox slot with stable UUIDs, but never show as pending, never block
  // edits (official commands wait for them like for an autosave), never touch the board or its revision, are skipped
  // offline and for finished attempts, and fail silently: the server stops a forgotten segment after 300 s idle.

  /** The game screen gained or lost focus (LifecycleCoordinator). Losing it flushes the board, then pauses. */
  setGameFocus(focused: boolean) {
    if (this.gameFocused === focused) return Promise.resolve()
    this.gameFocused = focused
    this.syncHeartbeat()
    // Gaining focus resumes once the coordinator's load settles (ensureResumed), so the board loads first.
    return focused ? Promise.resolve() : this.pauseTiming()
  }
  private timingWanted() { return this.gameFocused && this.active && this.online && !this.disposed && !this.editsLocked }
  private syncHeartbeat() {
    const wanted = this.gameFocused && this.active && !this.disposed
    if (wanted && this.heartbeatTimer === undefined) this.heartbeatTimer = setInterval(() => { void this.sendTiming('resume') }, this.timingTiming.heartbeat)
    if (!wanted && this.heartbeatTimer !== undefined) { clearInterval(this.heartbeatTimer); this.heartbeatTimer = undefined }
  }
  /** Resumes when the focused active attempt is not known to be running for this run. */
  private async ensureResumed() {
    const attempt = this.state.data?.data.progress?.currentAttempt
    if (!this.timingWanted() || !attempt || attempt.status !== 'ACTIVE') return
    if (this.resumedAttempt === attempt.id && attempt.timingMode === 'ACTIVE' && attempt.activeSince) return
    await this.sendTiming('resume')
  }
  private freezeClock() {
    const data = this.state.data, attempt = data?.data.progress?.currentAttempt
    if (data && attempt?.timingMode === 'ACTIVE' && attempt.activeSince && this.frozen?.data !== data) this.frozen = { data, at: this.clock.now() }
  }
  private pauseTiming() {
    const run = this.runPause().finally(() => { if (this.pausing === run) this.pausing = null })
    this.pausing = run
    return run
  }
  private async runPause() {
    this.freezeClock()
    const { identity, draft, data } = this.state
    const attempt = data?.data.progress?.currentAttempt
    const running = this.resumedAttempt !== null || Boolean(attempt?.timingMode === 'ACTIVE' && attempt.activeSince)
    this.resumedAttempt = null
    if (!running || !this.online || !identity || !draft?.attemptId || !attempt) return
    const same = () => this.state.identity?.id === identity.id && this.state.draft?.puzzleId === draft.puzzleId && this.state.draft.attemptId === draft.attemptId
    // Flush first: a move that reaches a paused attempt would add idle time.
    while (this.operation && this.settled) await this.settled
    await this.writes
    if (same() && this.state.draft?.dirty) await this.sync()?.catch(() => undefined)
    if (same()) await this.sendTiming('pause')
  }
  /** Clears a failed timing command from the outbox slot (only called while holding the operation latch). */
  private async dropStoredTiming() {
    const stored = this.storedTiming
    if (!stored) return
    this.storedTiming = null
    await this.store.discardCommand(stored.pending.owner, stored.pending.puzzleId)
  }
  private async sendTiming(type: TimingCommandType) {
    const { identity, draft, data } = this.state
    if (this.disposed || !this.online || this.state.offline || this.state.loading || this.state.conflict || this.operation || this.state.pending) return
    if (!identity || !draft?.attemptId || !data || data.data.progress?.currentAttempt?.id !== draft.attemptId || terminal(data.data.progress)) return
    if (type === 'resume' && !this.timingWanted()) return
    this.begin(type)
    let pending: PendingCommand | null = null
    try {
      await this.writes
      const stored = this.storedTiming
      const retry = Boolean(stored && stored.pending.owner === identity.id && stored.pending.puzzleId === draft.puzzleId && stored.pending.body.type === type &&
        stored.pending.body.payload.attemptId === draft.attemptId && Date.now() - stored.at < this.timingTiming.retryWindow)
      if (retry) pending = stored!.pending
      else {
        await this.dropStoredTiming()
        pending = { owner: identity.id, puzzleId: draft.puzzleId, body: { commandId: this.random.uuid(), type, baseRevision: draft.revision, payload: { attemptId: draft.attemptId } } }
        await this.store.putCommand(pending)
        this.storedTiming = { pending, at: Date.now() }
      }
      const { response, replayed } = await this.transmit(pending, retry)
      this.storedTiming = null
      await this.store.discardCommand(pending.owner, pending.puzzleId)
      const current = this.state, progress = current.data?.data.progress
      if (current.identity?.id !== pending.owner || current.data?.data.puzzle.id !== pending.puzzleId || !progress?.currentAttempt) return
      if (type === 'resume' && this.timingWanted()) this.resumedAttempt = draft.attemptId
      // A replayed receipt carries the attempt as it was then; only a fresh one moves the clock.
      const attempt = response.data.result.attempt ?? response.data.result.progress.currentAttempt
      if (replayed || !attempt || attempt.id !== progress.currentAttempt.id) return
      const { timingMode: _mode, activeSince: _since, ...base } = progress.currentAttempt
      const currentAttempt = { ...base, elapsedTimeSec: attempt.elapsedTimeSec, ...(attempt.timingMode ? { timingMode: attempt.timingMode, activeSince: attempt.activeSince ?? null } : {}) }
      // Only the attempt's timing changes: the board, its revision and any unsynced edit stay as they are.
      const next = { data: { puzzle: current.data.data.puzzle, progress: { ...progress, currentAttempt } }, meta: response.meta }
      this.clock.align(next.meta.serverTime)
      this.serverOffset = Date.parse(next.meta.serverTime) - Date.now()
      this.publish({ data: next })
      if (!this.timingWanted()) this.freezeClock()
      await this.cache(next, pending.owner, this.target)
    } catch (error) {
      // Silent: no banner or offline state for a background timing command. A refused one is dropped; a transient
      // failure stays in the outbox so the next resume/pause can retry it under the same command id.
      // 426: this build must update; the queued command waits for the updated app instead of being dropped.
      const transient = !(error instanceof ApiError) || error.status === 0 || error.status >= 500 || [401, 408, 426, 429].includes(error.status)
      if (pending && !transient) { this.storedTiming = null; await this.store.discardCommand(pending.owner, pending.puzzleId).catch(() => undefined) }
    } finally {
      if (!this.state.pending && this.state.draft?.dirty && this.state.localSaved) this.scheduleSync()
      if (this.queuedTarget) { const target = this.queuedTarget; this.queuedTarget = null; this.finish(); void this.load(target) }
      else this.finish()
    }
  }
}

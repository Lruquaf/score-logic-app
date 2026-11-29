/** Design-time public examples only. This module is imported exclusively by App.web. */
import { CONTRACTS_VERSION, nativeSessionDataSchema, puzzleCommandSchema, puzzleProgressStateSchema, type PuzzlePublic, type PuzzleProgressEnvelope } from '@scorelogic/contracts'
import app from '../../package.json'
import { clientIdentity, withClientHeader } from '../core/http'
import { SessionClient } from '../core/session'
import { PuzzleController } from '../core/controller'
import { LifecycleCoordinator, MobileRuntime } from '../core/runtime'
import { ApiError } from '../core/http'
import { emptySnapshot } from '../core/puzzle'
import type { Draft, DraftStore, Envelope, PendingCommand, Progress, SessionData, Vault } from '../core/types'
import type { Services } from '../ui/services'

export const studioStates = ['ready', 'loading', 'offline', 'section-error', 'update-required', 'conflict', 'session-gate'] as const
export type StudioState = typeof studioStates[number]
export const studioScreens = ['Home', 'Home+Continue', 'Pack', 'Game', 'Game+Analyze', 'Game+Notes', 'Hint sheet', 'Check wrong', 'More', 'Reveal confirm', 'Solved', 'Solved (revealed)', 'Stats', 'Stats empty', 'Account guest', 'Account signed-in', 'Account no username', 'Login', 'Register', 'Delete', 'How to play'] as const
export type StudioScreen = typeof studioScreens[number]
/** Studio screens that open the real game route (daily) through the shell. */
export const gameScreens: ReadonlySet<StudioScreen> = new Set<StudioScreen>(['Game', 'Game+Analyze', 'Game+Notes', 'Hint sheet', 'Check wrong', 'More', 'Reveal confirm', 'Solved', 'Solved (revealed)'])
/** Studio screens that open on top of Home. */
const accountRoutes: Partial<Record<StudioScreen, 'Account' | 'Login' | 'Register' | 'Delete' | 'Help'>> = { 'Account guest': 'Account', 'Account signed-in': 'Account', 'Account no username': 'Account', Login: 'Login', Register: 'Register', Delete: 'Delete', 'How to play': 'Help' }
export const studioOrigin = 'https://design.scorelogic.invalid'
export const exampleScores = [[2, 1], [1, 1], [0, 1], [3, 0], [2, 2], [0, 2]]
const packs = ['BEGINNER', 'EASY', 'MEDIUM', 'HARD', 'EXPERT'] as const
const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value))
const wrap = <T,>(data: T): Envelope<T> => ({ data: copy(data), meta: { apiVersion: '1', serverTime: new Date().toISOString(), businessDate: '2026-11-20', timeZone: 'Europe/Istanbul', nextDailyAt: '2026-11-20T21:00:00.000Z' } })
const response = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } })

export function examplePuzzle(id = 'ckscorepuzzledaily000000001'): PuzzlePublic {
  const teams = ['Northbank', 'Athletic', 'Rovers', 'United'].map((name, i) => ({ id: `t${i}`, code: ['NOR', 'ATH', 'ROV', 'UNI'][i], nameEn: name }))
  const matches = [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]].map(([h, a], i) => ({ id: `m${i}`, homeTeamId: `t${h}`, awayTeamId: `t${a}` }))
  const standings = [[3, 2, 1, 0, 5, 2, 7], [1, 1, 1, 1, 6, 4, 4], [0, 1, 1, 1, 3, 3, 4], [2, 0, 1, 2, 1, 6, 1]].map(([team, won, drawn, lost, gf, ga, points], i) => ({ teamId: `t${team}`, position: i + 1, played: 3, won, drawn, lost, goalsFor: gf, goalsAgainst: ga, goalDiff: gf - ga, points }))
  return { id, mode: 'daily', dailyDate: '2026-11-20', campaignPack: null, campaignLevel: null, campaignOrder: null, difficulty: 'MEDIUM', effectiveDifficulty: 'MEDIUM', inferenceSteps: 4, tableDifficultyScore: 36, presentationDifficultyScore: 28, effectiveDifficultyScore: 32, solutionCount: 1, teams, matches, standings, initialRevealedMatches: [0, 3].map(i => ({ ...matches[i], homeScore: exampleScores[i][0], awayScore: exampleScores[i][1] })) }
}
type Metrics = { played: number; won: number; drawn: number; lost: number; goalsFor: number; goalsAgainst: number; points: number }
/**
 * Design-only stand-in for the server's Analyze metrics: what the complete fixtures (given or entered) add to each team,
 * and what is left of the public Final Table. It never solves; satisfiability is whatever the caller asks for.
 */
type AnalysisPuzzle = Pick<PuzzlePublic, 'teams' | 'matches' | 'standings' | 'campaignLevel'> & { campaignPack: string | null; initialRevealedMatches: { id: string; homeScore: number; awayScore: number }[] }
export function exampleAnalysis(puzzle: AnalysisPuzzle, inputs: Record<string, { home: number | null; away: number | null }>, status: 'SAT' | 'UNSAT' | 'UNKNOWN' = 'SAT', issues: string[] = []) {
  const zero = (): Metrics => ({ played: 0, won: 0, drawn: 0, lost: 0, goalsFor: 0, goalsAgainst: 0, points: 0 })
  const entered = new Map(puzzle.teams.map(team => [team.id, zero()]))
  let completed = 0, partial = 0
  for (const match of puzzle.matches) {
    const given = puzzle.initialRevealedMatches.find(item => item.id === match.id)
    const home = given?.homeScore ?? inputs[match.id]?.home ?? null, away = given?.awayScore ?? inputs[match.id]?.away ?? null
    if (home === null || away === null) { if (home !== null || away !== null) partial++; continue }
    completed++
    for (const [teamId, scored, conceded] of [[match.homeTeamId, home, away], [match.awayTeamId, away, home]] as const) {
      const row = entered.get(teamId)!
      row.played++; row.goalsFor += scored; row.goalsAgainst += conceded
      if (scored > conceded) { row.won++; row.points += 3 } else if (scored === conceded) { row.drawn++; row.points++ } else row.lost++
    }
  }
  const teams = puzzle.standings.map(({ teamId, played, won, drawn, lost, goalsFor, goalsAgainst, points }) => {
    const target: Metrics = { played, won, drawn, lost, goalsFor, goalsAgainst, points }, done = entered.get(teamId)!
    const remaining = Object.fromEntries(Object.entries(target).map(([metric, value]) => [metric, value - done[metric as keyof Metrics]])) as Metrics
    return { teamId, target, entered: done, remaining }
  })
  const mode = puzzle.campaignPack === 'BEGINNER' && (puzzle.campaignLevel ?? 0) <= 3 ? 'GUIDED' as const : 'ASSISTED' as const
  return { mode, analysis: { completedMatchCount: completed, partialMatchCount: partial, remainingMatchCount: puzzle.matches.length - completed - partial, fixedCellCount: puzzle.initialRevealedMatches.length * 2, teams, violations: [], issues: issues.map(message => ({ code: 'LOCAL_OVERFLOW' as const, severity: 'warning' as const, message })), satisfiability: { status, terminationReason: status === 'UNKNOWN' ? 'TIMEOUT' as const : 'EXHAUSTED' as const, exhaustive: status !== 'UNKNOWN', completionExists: status === 'UNKNOWN' ? null : status === 'SAT' } } }
}
function memoryPorts() {
  const values = new Map<string, unknown>(), drafts = new Map<string, Draft>(), puzzles = new Map<string, Envelope<{ puzzle: PuzzlePublic; progress: Progress | null }>>(), commands = new Map<string, PendingCommand>(), resources = new Map<string, unknown>(), archives: Draft[] = []
  const key = (owner: string, id: string) => `${owner}:${id}`
  const vault: Vault = { get: async <T,>(id: string) => copy(values.get(id) ?? null) as T | null, set: async (id, value) => { values.set(id, copy(value)) }, remove: async id => { values.delete(id) } }
  const store: DraftStore = {
    getDraft: async (owner, id) => copy(drafts.get(key(owner, id)) ?? null), drafts: async owner => copy([...drafts.values()].filter(d => d.owner === owner)), saveDraft: async draft => { drafts.set(key(draft.owner, draft.puzzleId), copy(draft)) },
    getPuzzle: async (owner, id) => copy(puzzles.get(key(owner, id)) ?? null), savePuzzle: async (owner, id, value) => { puzzles.set(key(owner, id), copy(value) as Envelope<{ puzzle: PuzzlePublic; progress: Progress | null }>) },
    commands: async owner => copy([...commands.values()].filter(c => c.owner === owner)), putCommand: async command => { const id = key(command.owner, command.puzzleId); if (commands.has(id)) throw new Error('Pending command exists'); commands.set(id, copy(command)) },
    acknowledge: async (command, draft) => { drafts.set(key(draft.owner, draft.puzzleId), copy(draft)); commands.delete(key(command.owner, command.puzzleId)) }, discardCommand: async (owner, id) => { commands.delete(key(owner, id)) },
    archiveDraft: async draft => { archives.push(copy(draft)) }, archivedDrafts: async owner => copy(archives.filter(d => d.owner === owner)), getResource: async <T,>(owner: string, id: string) => copy(resources.get(key(owner, id)) ?? null) as T | null, saveResource: async (owner, id, value) => { resources.set(key(owner, id), copy(value)) },
    clearOwner: async owner => { for (const map of [drafts, puzzles, commands, resources]) for (const id of map.keys()) if (id.startsWith(`${owner}:`)) map.delete(id); for (let i = archives.length - 1; i >= 0; i--) if (archives[i].owner === owner) archives.splice(i, 1) }
  }
  return { vault, store }
}

/** Example best stars for the solved Beginner levels 1-8 (studio only; the server decides real stars). */
const exampleStars = [3, 3, 2, 3, 1, 2, 3, 2] as const

/** `card` (1-6) opens How to play at that card, e.g. 4 for the solving demo, 5 for Analyze. */
export async function createStudioServices(state: StudioState = 'ready', screen: StudioScreen = 'Home', card = 1): Promise<Services> {
  const ports = memoryPorts(), rng = { uuid: () => crypto.randomUUID(), secret: async () => 'design-only-not-a-real-credential'.padEnd(43, 'x') }
  let user: SessionData = { user: screen === 'Account signed-in' || screen === 'Account no username' ? { id: 'studio-account', email: 'player@example.invalid', isAnonymous: false, username: screen === 'Account signed-in' ? 'Star_Player' : null } : { id: 'studio-guest', email: null, isAnonymous: true }, session: { id: rng.uuid(), accessToken: 'design-access'.repeat(8), refreshToken: 'design-refresh'.repeat(8), accessTokenExpiresAt: new Date(Date.now() + 3600_000).toISOString(), refreshTokenExpiresAt: new Date(Date.now() + 86400_000).toISOString() } }
  await ports.vault.set('session', user)
  // Game+Analyze opens Beginner level 9 (Assisted analysis); the other game screens open the daily.
  await ports.vault.set('auth-return', screen === 'Game+Analyze' ? { target: 'ckscorepuzzlecamp000000009' } : gameScreens.has(screen) || state === 'conflict' ? { target: 'daily' } : { tab: screen.startsWith('Stats') ? 'Stats' : 'Home' })
  const catalog = packs.flatMap((pack, index) => Array.from({ length: 30 }, (_, level) => ({ id: `ckscorepuzzlecamp${String(index * 30 + level + 1).padStart(9, '0')}`, contentKey: `campaign:${pack.toLowerCase()}:${level + 1}`, campaignPack: pack, campaignLevel: level + 1, campaignOrder: index * 30 + level + 1, difficulty: 'EASY' as const, effectiveDifficulty: 'EASY' as const, isUnlocked: level < (index === 0 ? 9 : 1) })))
  const boards = new Map<string, { puzzle: PuzzlePublic; progress: PuzzleProgressEnvelope }>(), receipts = new Map<string, unknown>()
  function board(id: string) {
    const item = catalog.find(p => p.id === id), puzzle = examplePuzzle(id)
    if (item) Object.assign(puzzle, { mode: 'campaign', dailyDate: null, campaignPack: item.campaignPack, campaignLevel: item.campaignLevel, campaignOrder: item.campaignOrder, difficulty: item.difficulty, effectiveDifficulty: item.effectiveDifficulty })
    if (!boards.has(id)) {
      const snapshot = emptySnapshot(puzzle), startedAt = new Date(Date.now() - 96_000).toISOString()
      snapshot.startedAt = startedAt; snapshot.inputs.m1.home = 1
      // Check wrong: a full board with two wrong away scores (m1 and m4).
      if (screen === 'Check wrong') Object.assign(snapshot.inputs, { m1: { home: 1, away: 2 }, m2: { home: 0, away: 1 }, m4: { home: 2, away: 0 }, m5: { home: 0, away: 2 } })
      // Game+Notes: pencil candidates on three cells (one with a 10+ mark) and one legacy free-text note.
      // Game+Analyze: Northbank 5-0 Rovers is too many goals for Northbank (over), Athletic's single win is already done (done).
      if (screen === 'Game+Analyze' && item?.campaignLevel === 9) snapshot.inputs.m1 = { home: 5, away: 0 }
      if (screen === 'Game+Notes') snapshot.notes = { m1: { home: '', away: '2,3', match: '' }, m2: { home: '0,1,2', away: '', match: '' }, m4: { home: '', away: '2,12', match: '' }, m5: { home: 'maybe 2', away: '', match: '' } }
      // 'Solved' opens a full, correct board and runs Check once, so the real Solved route shows. 'Solved (revealed)' opens an already revealed board.
      const solved = item?.campaignPack === 'BEGINNER' && item.campaignLevel <= 8
      const revealed = screen === 'Solved (revealed)' && !item
      if (solved || revealed || screen === 'Solved') for (const [i, match] of puzzle.matches.entries()) snapshot.inputs[match.id] = { home: exampleScores[i][0], away: exampleScores[i][1] }
      if (revealed) snapshot.answerRevealed = true
      const attempt = { id: rng.uuid(), kind: 'STANDARD' as const, status: solved ? 'SOLVED' as const : revealed ? 'REVEALED' as const : 'ACTIVE' as const, startedAt, completedAt: solved || revealed ? new Date().toISOString() : null, elapsedTimeSec: 96, hintsUsed: 0, hintTypes: [], answerRevealedAt: null, submissionCount: solved ? 1 : 0, stars: solved ? exampleStars[(item?.campaignLevel ?? 1) - 1] : null }
      boards.set(id, { puzzle, progress: { puzzleId: id, revision: 1, status: solved ? 'COMPLETED' : 'IN_PROGRESS', attempts: 1, hintsUsed: 0, hintTypes: [], answerRevealed: revealed, answerRevealedAt: revealed ? attempt.completedAt : null, timeTakenSec: solved ? 96 : null, completedAt: attempt.completedAt, currentState: snapshot, currentAttempt: attempt, firstAttempt: solved ? copy(attempt) : null, bestAttempt: solved ? copy(attempt) : null, bestStars: solved ? attempt.stars ?? 0 : 0 } as PuzzleProgressEnvelope })
    }
    return boards.get(id)!
  }
  let offline = false
  const client = new SessionClient(studioOrigin, ports.vault, rng, nativeSessionDataSchema, withClientHeader(async (url, request) => {
    if (!url.startsWith(`${studioOrigin}/api/v1/`)) throw new Error('Design transport cannot leave its fixture origin.')
    const path = new URL(url).pathname.replace('/api/v1', '')
    if (offline) throw new Error('Simulated API offline')
    if (state === 'loading') return new Promise<Response>(() => undefined)
    if (state === 'section-error') return response({ error: { code: 'MAINTENANCE', message: 'Design example: service unavailable. Your draft is safe.' } }, 503)
    if (path.startsWith('/auth/')) { user = { ...user, user: { id: path.endsWith('guest') ? 'studio-guest' : 'studio-account', email: path.endsWith('guest') ? null : 'player@example.invalid', isAnonymous: path.endsWith('guest') } }; return response(wrap(user)) }
    if (path === '/account/delete') return response(wrap({ deleted: true }))
    if (path === '/puzzles/campaign') {
      const progress = catalog.filter(item => item.campaignPack === 'BEGINNER' && item.campaignLevel <= 8).map(item => {
        const g = board(item.id).progress
        return { puzzleId: item.id, status: g.status, bestStars: g.bestStars ?? 0, attempts: g.attempts, hintsUsed: g.hintsUsed, answerRevealed: g.answerRevealed, answerRevealedAt: g.answerRevealedAt, timeTakenSec: g.timeTakenSec, completedAt: g.completedAt, updatedAt: g.completedAt!, puzzle: { id: item.id, contentKey: item.contentKey, mode: 'campaign', difficulty: item.difficulty, dailyDate: null, campaignOrder: item.campaignOrder, campaignPack: item.campaignPack, campaignLevel: item.campaignLevel } }
      })
      return response(wrap({ puzzles: catalog, progress }))
    }
    if (path === '/account/username') {
      // Studio-only fake: 'taken_1' is taken and 'admin' reserved; the real rules live on the server.
      if (request?.method === 'POST') {
        const wanted = String(JSON.parse(String(request.body)).username)
        if (wanted.toLowerCase() === 'taken_1') return response({ error: { code: 'USERNAME_TAKEN', message: 'This username is taken.', details: { reason: 'TAKEN' } } }, 409)
        user = { ...user, user: { ...user.user, username: wanted } }
        return response(wrap({ user: user.user }))
      }
      const name = new URL(url).searchParams.get('name') ?? ''
      return response(wrap(!/^[A-Za-z0-9_]{3,20}$/.test(name) ? { available: false, reason: 'INVALID' } : name.toLowerCase() === 'admin' ? { available: false, reason: 'RESERVED' } : name.toLowerCase() === 'taken_1' ? { available: false, reason: 'TAKEN' } : { available: true }))
    }
    if (path === '/user/stats') return response(wrap({ user: { userId: user.user.id, isAnonymous: user.user.isAnonymous }, stats: screen === 'Stats empty' ? null : { totalSolved: 28, successfulAttempts: 31, totalAttempts: 42, firstTrySolves: 16, assistedSolves: 12, answerReveals: 2, perfectSolves: 16, totalTimeSec: 6720, bestDurationSec: 96, solvedEasy: 16, solvedMedium: 9, solvedHard: 3, currentStreak: 4, bestStreak: 7, avgTimeSec: 240 } }))
    if (path === '/user/progress') return response(wrap({ user: { userId: user.user.id, isAnonymous: user.user.isAnonymous }, progress: { totalStarted: screen === 'Stats empty' ? 0 : 6, totalCompleted: screen === 'Stats empty' ? 0 : 2, byStatus: { IN_PROGRESS: screen === 'Stats empty' ? 0 : 4, COMPLETED: screen === 'Stats empty' ? 0 : 2, ABANDONED: 0 }, entries: screen === 'Stats empty' ? [] : catalog.slice(0, 6).map((item, index) => ({ puzzleId: item.id, status: index < 2 ? 'COMPLETED' as const : 'IN_PROGRESS' as const, attempts: index + 1, hintsUsed: index, answerRevealed: false, answerRevealedAt: null, timeTakenSec: index < 2 ? 125 + index * 20 : null, completedAt: null, updatedAt: new Date(Date.now() - index * 86_400_000).toISOString(), puzzle: { id: item.id, contentKey: item.contentKey, mode: 'campaign', difficulty: item.difficulty, dailyDate: null, campaignOrder: item.campaignOrder, campaignPack: item.campaignPack, campaignLevel: item.campaignLevel } })), pageInfo: { limit: 6, hasMore: false, nextCursor: null } } }))
    const id = path === '/puzzles/daily' ? examplePuzzle().id : path.split('/')[2], current = board(id)
    if (path.includes('/commands/')) return receipts.has(path.split('/').at(-1)!) ? response(wrap(receipts.get(path.split('/').at(-1)!))) : response({ error: { code: 'NOT_FOUND', message: 'No receipt.' } }, 404)
    if (path.endsWith('/analyze')) return response(wrap(exampleAnalysis(current.puzzle, JSON.parse(String(request?.body)).inputs)))
    if (!path.endsWith('/commands')) return response(wrap(current))
    const command = puzzleCommandSchema.parse(JSON.parse(String(request?.body))), g = current.progress
    if (receipts.has(command.commandId)) return response(wrap(receipts.get(command.commandId)))
    if (command.type === 'resume' || command.type === 'pause') {
      // Active play time, as the server measures it: no revision change; the first resume moves the wall time in.
      const attempt = g.currentAttempt!, now = Date.now(), running = attempt.activeSince ? Math.floor((now - Date.parse(attempt.activeSince)) / 1000) : 0
      if (command.type === 'resume') Object.assign(attempt, { elapsedTimeSec: attempt.timingMode === 'ACTIVE' ? attempt.elapsedTimeSec + running : Math.max(attempt.elapsedTimeSec, Math.floor((now - Date.parse(attempt.startedAt)) / 1000)), timingMode: 'ACTIVE', activeSince: new Date(now).toISOString() })
      else if (attempt.activeSince) Object.assign(attempt, { elapsedTimeSec: attempt.elapsedTimeSec + running, activeSince: null })
      const timing = { commandId: command.commandId, revision: g.revision, result: { progress: copy(g), attempt: copy(attempt) } }
      receipts.set(command.commandId, timing)
      return response(wrap(timing))
    }
    if (command.type === 'progress') g.currentState = copy(command.payload.progress)
    if (command.type === 'attempt') {
      const fresh = puzzleProgressStateSchema.parse(emptySnapshot(current.puzzle)), startedAt = new Date().toISOString()
      fresh.startedAt = startedAt; g.currentState = fresh
      g.currentAttempt = { ...g.currentAttempt!, id: rng.uuid(), kind: command.payload.kind, status: 'ACTIVE', startedAt, completedAt: null, elapsedTimeSec: 0, hintsUsed: 0, hintTypes: [], submissionCount: 0, answerRevealedAt: null }
      g.hintsUsed = 0; g.hintTypes = []; g.answerRevealed = false; g.answerRevealedAt = null
    }
    let hint: { type: 'reveal'; message: string } | undefined
    if (command.type === 'hint') {
      const editable = current.puzzle.matches.flatMap((match, i) => (['home', 'away'] as const).map((side, j) => ({ match, side, score: exampleScores[i][j] }))).filter(c => !current.puzzle.initialRevealedMatches.some(m => m.id === c.match.id) && !g.currentState!.revealedCells.some(cell => cell.matchId === c.match.id && cell.side === c.side))
      const cell = editable.find(c => g.currentState!.inputs[c.match.id][c.side] === null) ?? editable.find(c => g.currentState!.inputs[c.match.id][c.side] !== c.score)
      if (cell) { g.currentState!.inputs[cell.match.id][cell.side] = cell.score; g.currentState!.revealedCells.push({ matchId: cell.match.id, side: cell.side }); g.hintsUsed++; g.currentState!.hintsUsed = g.hintsUsed; g.currentAttempt!.hintsUsed = g.hintsUsed; g.currentState!.hintTypes = ['reveal']; g.hintTypes = ['reveal'] }
      hint = { type: 'reveal', message: cell ? 'One score revealed in this design example.' : 'The example board is already correct.' }
    }
    let isCorrect: boolean | undefined
    if (command.type === 'submit' || command.type === 'reveal') {
      if (command.type === 'submit') { g.currentState!.inputs = copy(command.payload.inputs); isCorrect = current.puzzle.matches.every((match, i) => g.currentState!.inputs[match.id].home === exampleScores[i][0] && g.currentState!.inputs[match.id].away === exampleScores[i][1]) }
      if (command.type === 'reveal' || isCorrect) {
        g.currentAttempt!.status = isCorrect ? 'SOLVED' : 'REVEALED'; g.currentAttempt!.completedAt = new Date().toISOString()
        if (isCorrect) { g.currentAttempt!.stars = g.hintsUsed === 0 ? 3 : g.hintsUsed <= 2 ? 2 : 1; g.bestStars = Math.max(g.bestStars ?? 0, g.currentAttempt!.stars); g.status = 'COMPLETED'; g.timeTakenSec = 96; g.firstAttempt ??= copy(g.currentAttempt!); g.bestAttempt = copy(g.currentAttempt!) }
        else { g.answerRevealed = g.currentState!.answerRevealed = true; g.currentState!.answerRevealedAt = g.answerRevealedAt = new Date().toISOString(); for (const [i, match] of current.puzzle.matches.entries()) g.currentState!.inputs[match.id] = { home: exampleScores[i][0], away: exampleScores[i][1] } }
      }
    }
    g.revision++
    // Design-only stand-in for the server's EXACT_WRONG_CELLS disclosure; it compares with the public example scores.
    const wrongCells = command.type === 'submit' && !isCorrect ? current.puzzle.matches.flatMap((match, i) => (['home', 'away'] as const).filter((side, j) => g.currentState!.inputs[match.id][side] !== null && g.currentState!.inputs[match.id][side] !== exampleScores[i][j]).map(side => ({ matchId: match.id, side }))) : []
    const result = { commandId: command.commandId, revision: g.revision, result: { progress: copy(g), ...(hint ? { hint } : {}), ...(isCorrect === undefined ? {} : { isCorrect, feedback: { mode: 'EXACT_WRONG_CELLS', message: isCorrect ? 'Every score adds up.' : '', wrongMatchIds: [], wrongCells, wrongOutcomeMatchIds: [], errorCount: null, violations: [] } }) } }
    receipts.set(command.commandId, result)
    return response(wrap(result))
  }, clientIdentity('web', app.version, CONTRACTS_VERSION)))
  const controller = new PuzzleController(client, ports.store, rng), runtime = new MobileRuntime(client, ports.store, controller)
  await runtime.start()
  if (state === 'session-gate') runtime.report(new ApiError(401, 'UNAUTHORIZED', 'Design example: your session expired.'))
  if (state === 'offline') { await controller.load('daily'); await runtime.resource('/puzzles/daily', { parse: value => value }); offline = true; runtime.setOnline(false) }
  if (state === 'conflict') {
    // An unsynced local edit, then the saved board moves on (as if another device wrote): the next load asks for a choice.
    await controller.load('daily')
    controller.setScore('m1', 'away', '2')
    await new Promise(resolve => setTimeout(resolve, 50))
    board(examplePuzzle().id).progress.revision++
    await controller.load('daily')
  }
  // Home+Continue: a half-played Beginner level 9 as the player left it, so Home shows Continue beside Daily.
  if (screen === 'Home+Continue') {
    const item = catalog[8], current = board(item.id), snapshot = copy(current.progress.currentState!)
    snapshot.inputs.m1 = { home: 2, away: 1 }; snapshot.elapsedTimeSec = 252; snapshot.updatedAt = new Date().toISOString()
    await ports.store.savePuzzle(user.user.id, item.id, wrap({ puzzle: current.puzzle, progress: current.progress as Progress }))
    await ports.store.saveDraft({ owner: user.user.id, puzzleId: item.id, attemptId: current.progress.currentAttempt!.id, revision: current.progress.revision, snapshot, dirty: false })
  }
  const design = screen === 'Hint sheet' ? { sheet: 'hint' as const } : screen === 'More' ? { sheet: 'more' as const } : screen === 'Reveal confirm' ? { sheet: 'reveal' as const } : screen === 'Check wrong' || screen === 'Solved' ? { check: true } : screen === 'Game+Notes' ? { notes: true } : screen === 'Game+Analyze' ? { analyze: true } : screen === 'Pack' ? { pack: 'BEGINNER' as const } : accountRoutes[screen] ? { route: accountRoutes[screen], ...(screen === 'How to play' ? { card: card - 1 } : {}) } : undefined
  return { client, controller, runtime, lifecycle: new LifecycleCoordinator(controller), config: { apiOrigin: studioOrigin, webOrigin: studioOrigin, scheme: 'scorelogic-design', buildId: 'design-studio-fixtures', design: state === 'offline' ? { ...design, offline: true } : design } }
}

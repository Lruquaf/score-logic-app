import assert from 'node:assert/strict'
import { test } from 'node:test'
import { analyzeModeFor, nativeSessionDataSchema } from '@scorelogic/contracts'
import { PuzzleController } from '../src/core/controller.ts'
import { SessionClient } from '../src/core/session.ts'
import { boardKey, checkedFeedback, feedbackMarks, twoPanelLayout } from '../src/core/game-view.ts'
import type { BoardAnalysis, Command, Feedback } from '../src/core/types.ts'
import { clone, envelope, identity, json, origin, progress, puzzle, random, store, vault } from './helpers.ts'

import { analysisFixture } from './gameplay-fixtures.ts'

const feedback = (mode: Feedback['mode']): Feedback => ({ mode, message: 'Adjust your board.', wrongMatchIds: ['m1'], wrongCells: [{ matchId: 'm1', side: 'home' }], wrongOutcomeMatchIds: ['m1'], errorCount: 2, violations: [] })
async function harness() {
  const saved = vault(), database = store(), rng = random(), current = puzzle()
  current.mode = 'campaign'; current.campaignPack = 'BEGINNER'; current.campaignLevel = 1
  let canonical = progress(current), result = analysisFixture(), analysisGate: Promise<void> | null = null, readGate: Promise<void> | null = null, lost = false, failRead = false
  const commands: Command[] = [], receipts = new Map<string, unknown>()
  await saved.set('session', identity())
  const client = new SessionClient(origin, saved, rng, nativeSessionDataSchema, async (url, options) => {
    if (url.endsWith('/analyze')) { if (analysisGate) await analysisGate; return json(envelope(result)) }
    if (url.includes('/commands/')) return json(receipts.get(url.split('/').at(-1)!))
    if (url.endsWith('/commands')) {
      const body = JSON.parse(String(options?.body)) as Command; commands.push(clone(body)); canonical = clone(canonical); canonical.revision++
      if (body.type === 'submit') canonical.currentState!.inputs = clone(body.payload.inputs as NonNullable<typeof canonical.currentState>['inputs'])
      if (body.type === 'hint') { canonical.currentState!.inputs.m1.home = 2; canonical.currentState!.revealedCells = [{ matchId: 'm1', side: 'home' }]; canonical.hintsUsed++; canonical.currentState!.hintsUsed++; canonical.currentAttempt!.hintsUsed++ }
      if (body.type === 'reveal') { canonical.currentAttempt!.status = 'REVEALED'; canonical.currentState!.answerRevealed = true }
      if (body.type === 'attempt') { const old = canonical; canonical = progress(current, old.revision); canonical.currentAttempt!.kind = 'REPLAY'; canonical.currentAttempt!.id = '33333333-3333-4333-8333-333333333333'; canonical.firstAttempt = old.firstAttempt; canonical.bestAttempt = old.bestAttempt; canonical.timeTakenSec = old.timeTakenSec }
      const receipt = envelope({ commandId: body.commandId, revision: canonical.revision, result: { progress: canonical, ...(body.type === 'submit' ? { isCorrect: false, feedback: feedback('EXACT_WRONG_CELLS') } : {}) } })
      receipts.set(body.commandId, receipt)
      if (lost) { lost = false; throw new Error('reply lost') }
      return json(receipt)
    }
    if (failRead) return json({ error: { code: 'INTERNAL', message: 'Service unavailable.' } }, 503)
    const snapshot = clone(canonical)
    if (readGate) { const gate = readGate; readGate = null; await gate }
    return json(envelope({ puzzle: current, progress: snapshot }))
  })
  const controller = new PuzzleController(client, database, rng)
  await controller.load()
  return { controller, current, database, commands, client, saved, setAnalysis: (data: BoardAnalysis) => { result = data }, deferAnalysis: (gate: Promise<void>) => { analysisGate = gate }, loseReply: () => { lost = true }, failReads: (on: boolean) => { failRead = on }, remote: (change: (value: typeof canonical) => void) => { canonical = clone(canonical); change(canonical) },
    /** The next GET of the board reads the server now but answers only after `release()`. */
    holdRead: () => { let release!: () => void; readGate = new Promise<void>(resolve => { release = resolve }); return () => release() }, seedHistory: () => { canonical.firstAttempt = { ...canonical.currentAttempt!, status: 'SOLVED', elapsedTimeSec: 80 }; canonical.bestAttempt = { ...canonical.firstAttempt, elapsedTimeSec: 60 }; canonical.timeTakenSec = 80 } }
}
for (const [pack, level, expected] of [['BEGINNER', 1, 'GUIDED'], ['BEGINNER', 3, 'GUIDED'], ['BEGINNER', 4, 'ASSISTED'], ['BEGINNER', 15, 'ASSISTED'], ['BEGINNER', 16, null], ['EASY', 1, null], ['MEDIUM', 1, null], ['HARD', 1, null], ['EXPERT', 1, null]] as const) test(`analysis eligibility: ${pack}/${level}`, () => assert.equal(analyzeModeFor({ campaignPack: pack, campaignLevel: level }), expected))

test('each feedback mode discloses only its permitted cell or fixture markers', () => {
  assert.deepEqual(feedbackMarks(feedback('EXACT_WRONG_CELLS'), 'm1', 'home'), { cell: true, match: false })
  assert.equal(feedbackMarks(feedback('EXACT_WRONG_CELLS'), 'm1', 'away').cell, false)
  assert.equal(feedbackMarks(feedback('WRONG_MATCH'), 'm1', 'home').match, true)
  assert.equal(feedbackMarks(feedback('EXACT_WRONG_OUTCOMES'), 'm1', 'away').match, true)
  for (const mode of ['ERROR_COUNT', 'CORRECTNESS_ONLY', 'CONSTRAINT_VIOLATIONS'] as const) assert.deepEqual(feedbackMarks(feedback(mode), 'm1', 'home'), { cell: false, match: false })
})
test('Check feedback uses the submitted board and disappears on editing; partial Check matches the web flow', async () => {
  const h = await harness()
  try {
    await h.controller.submit(); assert.equal(h.commands.length, 1)
    for (const match of h.current.matches) for (const side of ['home', 'away'] as const) h.controller.setScore(match.id, side, '0')
    await h.controller.submit()
    let state = h.controller.getSnapshot()
    assert.equal(checkedFeedback(h.current, state.draft!, state.checked)?.mode, 'EXACT_WRONG_CELLS')
    h.controller.setScore('m1', 'home', '8'); state = h.controller.getSnapshot()
    assert.equal(checkedFeedback(h.current, state.draft!, state.checked), null)
  } finally { h.controller.dispose() }
})
test('lost Check reply recovers feedback with the same command, without a second submit', async () => {
  const h = await harness()
  try {
    for (const match of h.current.matches) for (const side of ['home', 'away'] as const) h.controller.setScore(match.id, side, '0')
    h.loseReply(); await assert.rejects(h.controller.submit()); await h.controller.retryPending()
    assert.equal(h.commands.length, 1)
    assert.equal(h.controller.getSnapshot().checked!.feedback.mode, 'EXACT_WRONG_CELLS')
  } finally { h.controller.dispose() }
})
for (const status of ['SAT', 'UNSAT', 'UNKNOWN'] as const) test(`readonly ${status} analysis preserves draft, hints, revision and outbox`, async () => {
  const h = await harness()
  try {
    h.setAnalysis(analysisFixture(status)); const before = clone(h.controller.getSnapshot().draft)
    await h.controller.analyze()
    assert.equal(h.controller.getSnapshot().analysis!.data.analysis.satisfiability.status, status)
    assert.deepEqual(h.controller.getSnapshot().draft, before)
    assert.deepEqual(await h.database.commands('guest-one'), [])
    assert.equal(h.commands.length, 0)
  } finally { h.controller.dispose() }
})
test('an in-flight analysis is single flight and becomes stale when its input snapshot changes', async () => {
  const h = await harness(); let release!: () => void
  try {
    h.deferAnalysis(new Promise<void>(resolve => { release = resolve }))
    const first = h.controller.analyze(); await h.controller.analyze()
    h.controller.setScore('m1', 'away', '9'); release(); await first
    const state = h.controller.getSnapshot()
    assert.notEqual(state.analysis!.key, boardKey(h.current, state.draft!.snapshot.inputs))
    assert.equal(state.analyzing, false)
  } finally { release(); h.controller.dispose() }
})
test('a delayed analysis cannot overwrite replay state and saved first/best results survive replay', async () => {
  const h = await harness(); let release!: () => void
  try {
    h.seedHistory(); await h.controller.load(); h.deferAnalysis(new Promise<void>(resolve => { release = resolve }))
    const pending = h.controller.analyze(); await h.controller.replay(); release(); await pending
    const state = h.controller.getSnapshot()
    assert.equal(state.analysis, null); assert.equal(state.analyzing, false)
    assert.equal(state.draft!.snapshot.notes.m1, undefined)
    assert.equal(state.data!.data.progress!.timeTakenSec, 80)
    assert.equal(state.data!.data.progress!.bestAttempt!.elapsedTimeSec, 60)
  } finally { release(); h.controller.dispose() }
})
test('invalid cells are rejected and editing a match note retains existing home/away notes', async () => {
  const h = await harness()
  try {
    const draft = h.controller.getSnapshot().draft!
    draft.snapshot.notes.m1 = { home: 'Home deduction', away: 'Away deduction', match: '' }
    h.controller.setNote('m1', 'New match note')
    assert.deepEqual(h.controller.getSnapshot().draft!.snapshot.notes.m1, { home: 'Home deduction', away: 'Away deduction', match: 'New match note' })
    assert.equal(h.controller.setScore('unknown', 'home', '1'), false)
    assert.equal(h.controller.setScore('m1', 'home', '20'), false)
    assert.equal(h.controller.setScore('m1', 'home', '-1'), false)
    assert.equal(h.controller.setScore('m0', 'home', '1'), false)
  } finally { h.controller.dispose() }
})
test('setCandidates keeps match note and the other side', async () => {
  const h = await harness()
  try {
    h.controller.getSnapshot().draft!.snapshot.notes.m1 = { home: '', away: 'maybe 2', match: 'Match note' }
    assert.equal(h.controller.setCandidates('m1', 'home', [3, 2, 3]), true)
    assert.deepEqual(h.controller.getSnapshot().draft!.snapshot.notes.m1, { home: '2,3', away: 'maybe 2', match: 'Match note' })
    assert.equal(h.controller.getSnapshot().draft!.dirty, true)
    assert.equal(h.controller.setCandidates('m1', 'home', []), true)
    assert.equal(h.controller.getSnapshot().draft!.snapshot.notes.m1.home, '')
  } finally { h.controller.dispose() }
})
test('setCandidates refuses given and hint cells, bad values and legacy notes; clearSideNote removes only that side', async () => {
  const h = await harness()
  try {
    assert.equal(h.controller.setCandidates('m0', 'home', [1]), false)
    assert.equal(h.controller.setCandidates('unknown', 'home', [1]), false)
    assert.equal(h.controller.setCandidates('m1', 'home', [20]), false)
    assert.equal(h.controller.setCandidates('m1', 'home', [-1]), false)
    assert.equal(h.controller.setCandidates('m1', 'home', [1.5]), false)
    h.controller.getSnapshot().draft!.snapshot.notes.m1 = { home: 'old', away: 'maybe 2', match: 'keep' }
    assert.equal(h.controller.setCandidates('m1', 'away', [1]), false)
    assert.equal(h.controller.clearSideNote('m1', 'away'), true)
    assert.deepEqual(h.controller.getSnapshot().draft!.snapshot.notes.m1, { home: 'old', away: '', match: 'keep' })
    assert.equal(h.controller.clearSideNote('m0', 'home'), false)
    await h.controller.hint()
    assert.equal(h.controller.setCandidates('m1', 'home', [1]), false)
  } finally { h.controller.dispose() }
})
test('tablet and large-font layouts choose two columns only when there is sufficient room', () => {
  assert.equal(twoPanelLayout(1024, 768, 1), true)
  for (const size of [[320, 568, 1], [1024, 768, 2], [932, 430, 1]]) assert.equal(twoPanelLayout(...size as [number, number, number]), false)
})

test('an expired game session refreshes once before committing the original hint command', async () => {
  const h = await harness()
  try {
    const expired = identity(); expired.session.accessTokenExpiresAt = new Date(0).toISOString()
    await h.saved.set('session', expired)
    const next = identity(); next.session.accessToken = 'rotated-game-access-token'.repeat(3)
    const original = h.client.transport
    let refreshes = 0
    h.client.transport = async (url, options) => {
      if (url.endsWith('/auth/refresh')) { refreshes++; return json(envelope(next)) }
      return original(url, options)
    }
    await h.controller.hint()
    assert.equal(refreshes, 1)
    assert.equal(h.commands.length, 1)
    assert.equal(h.controller.getSnapshot().draft!.snapshot.hintsUsed, 1)
    assert.deepEqual(await h.database.commands('guest-one'), [])
  } finally { h.controller.dispose() }
})

/** Every publish's loading flag while `run` is going on. */
async function loadingDuring(controller: PuzzleController, run: () => Promise<unknown>) {
  const seen: boolean[] = []
  const stop = controller.subscribe(() => { seen.push(controller.getSnapshot().loading) })
  try { await run() } finally { stop() }
  return seen
}
const tick = async () => { for (let i = 0; i < 10; i++) await new Promise(resolve => setImmediate(resolve)) }

test('a background refresh of the loaded board is silent and still picks up a newer server board', async () => {
  const h = await harness()
  try {
    h.remote(value => { value.revision += 1; value.currentState!.inputs.m1 = { home: 4, away: 0 } })
    assert.deepEqual((await loadingDuring(h.controller, () => h.controller.load())).filter(Boolean), [])
    const state = h.controller.getSnapshot()
    assert.equal(state.draft!.revision, 2)
    assert.deepEqual(state.draft!.snapshot.inputs.m1, { home: 4, away: 0 })
    // A new target is a real load and shows it.
    assert.ok((await loadingDuring(h.controller, () => h.controller.load('other'))).includes(true))
  } finally { h.controller.dispose() }
})

test('a score typed during a background refresh survives it and the refresh still detects a remote change', async () => {
  const h = await harness()
  try {
    const release = h.holdRead()
    const refresh = h.controller.load()
    await tick()
    assert.equal(h.controller.setScore('m1', 'home', '3'), true)
    release(); await refresh; await tick()
    assert.equal(h.controller.getSnapshot().draft!.snapshot.inputs.m1.home, 3)
    assert.equal(h.controller.getSnapshot().draft!.dirty, true)
    // Unsynced edit + another device moved the board: the next refresh still raises the conflict.
    h.remote(value => { value.revision += 5 })
    await h.controller.load()
    assert.ok(h.controller.getSnapshot().conflict)
    assert.equal(h.controller.getSnapshot().draft!.snapshot.inputs.m1.home, 3)
  } finally { h.controller.dispose() }
})

test('Check tapped during a background refresh is sent and the older refresh reply does not overwrite its result', async () => {
  const h = await harness()
  try {
    const release = h.holdRead()
    const refresh = h.controller.load()
    await tick()
    const check = h.controller.submit()
    await tick()
    release(); await refresh; await check; await tick()
    const state = h.controller.getSnapshot()
    assert.deepEqual(h.commands.map(command => command.type), ['submit'])
    assert.equal(state.draft!.revision, 2)
    assert.equal(state.data!.data.progress!.revision, 2)
    assert.ok(state.checked)
    assert.equal(state.pending, false)
  } finally { h.controller.dispose() }
})

test('typing during a background refresh does not cancel it: a board moved on another device raises the conflict at once', async () => {
  const h = await harness()
  try {
    h.remote(value => { value.revision += 3 })
    const release = h.holdRead()
    const refresh = h.controller.load()
    await tick()
    assert.equal(h.controller.setScore('m1', 'home', '3'), true)
    release(); await refresh; await tick()
    const state = h.controller.getSnapshot()
    assert.ok(state.conflict)
    assert.equal(state.draft!.snapshot.inputs.m1.home, 3)
    assert.equal(state.draft!.dirty, true)
  } finally { h.controller.dispose() }
})

test('while the server fails (cached board), a background refresh stays silent, keeps the same error and accepts moves', async () => {
  const h = await harness()
  try {
    await h.controller.load(h.current.id) // a campaign board is cached under its id
    h.failReads(true)
    await h.controller.load()
    const before = h.controller.getSnapshot()
    assert.equal(before.offline, true)
    assert.ok(before.error)
    const seen: { loading: boolean; error: string | null; failure: unknown }[] = []
    const stop = h.controller.subscribe(() => { const state = h.controller.getSnapshot(); seen.push({ loading: state.loading, error: state.error, failure: state.failure }) })
    const refresh = h.controller.load()
    assert.equal(h.controller.setScore('m1', 'home', '3'), true)
    await refresh; await tick(); stop()
    assert.deepEqual(seen.filter(entry => entry.loading), [])
    assert.ok(seen.every(entry => entry.error === before.error && entry.failure === before.failure), 'the same error is not cleared or re-published')
    assert.equal(h.controller.getSnapshot().draft!.snapshot.inputs.m1.home, 3)
    // The server recovers: the next refresh clears the offline board.
    h.failReads(false)
    await h.controller.load()
    assert.equal(h.controller.getSnapshot().offline, false)
    assert.equal(h.controller.getSnapshot().error, null)
  } finally { h.controller.dispose() }
})

test('an owner change during a background refresh shows loading instead of an empty board', async () => {
  const h = await harness()
  try {
    await h.saved.set('session', identity('guest-two'))
    const seen = await loadingDuring(h.controller, () => h.controller.load())
    assert.ok(seen.includes(true))
    const state = h.controller.getSnapshot()
    assert.equal(state.identity!.id, 'guest-two')
    assert.equal(state.draft!.owner, 'guest-two')
    assert.equal(state.loading, false)
  } finally { h.controller.dispose() }
})

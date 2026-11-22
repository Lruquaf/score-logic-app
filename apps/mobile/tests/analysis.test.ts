import assert from 'node:assert/strict'
import { afterEach, mock, test } from 'node:test'
import { nativeSessionDataSchema } from '@scorelogic/contracts'
import { PuzzleController } from '../src/core/controller.ts'
import { SessionClient } from '../src/core/session.ts'
import { analysisCell, boardKey, boardVerdict } from '../src/core/game-view.ts'
import type { Command } from '../src/core/types.ts'
import { clone, envelope, identity, json, origin, progress, puzzle, random, store, vault } from './helpers.ts'
import { analysisFixture } from './gameplay-fixtures.ts'

type Sent = { at: number; inputs: Record<string, { home: number | null; away: number | null }> }

/** Beginner 1 board with a fake server that records every analyze request (time + inputs). */
async function harness() {
  const saved = vault(), database = store(), rng = random(), current = puzzle()
  current.mode = 'campaign'; current.campaignPack = 'BEGINNER'; current.campaignLevel = 1
  let canonical = progress(current)
  const sent: Sent[] = [], server = { status: 200, gate: null as Promise<void> | null }
  await saved.set('session', identity())
  const client = new SessionClient(origin, saved, rng, nativeSessionDataSchema, async (url, options) => {
    if (url.endsWith('/analyze')) {
      sent.push({ at: Date.now(), inputs: JSON.parse(String(options?.body)).inputs })
      const gate = server.gate; server.gate = null
      if (gate) await gate
      if (server.status !== 200) { const status = server.status; server.status = 200; return json({ error: { code: status === 429 ? 'RATE_LIMITED' : 'FAILED', message: 'Slow down.' } }, status) }
      const data = analysisFixture('SAT'); data.analysis.completedMatchCount = sent.length - 1
      return json(envelope(data))
    }
    if (url.endsWith('/commands')) {
      const body = JSON.parse(String(options?.body)) as Command; canonical = clone(canonical); canonical.revision++
      if (body.type === 'progress') canonical.currentState = clone(body.payload.progress as NonNullable<typeof canonical.currentState>)
      return json(envelope({ commandId: body.commandId, revision: canonical.revision, result: { progress: canonical } }))
    }
    return json(envelope({ puzzle: current, progress: canonical }))
  })
  const controller = new PuzzleController(client, database, rng)
  await controller.load()
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() })
  const key = () => boardKey(current, controller.getSnapshot().draft!.snapshot.inputs)
  return { controller, current, sent, server, key }
}
afterEach(() => { mock.timers.reset() })
/** Lets fetch/SQLite promises settle; setImmediate is not mocked. */
const flush = async () => { for (let i = 0; i < 10; i++) await new Promise(resolve => setImmediate(resolve)) }
/** Advances the clock in 100 ms steps so async work started by a timer settles before later timers fire, as in real time. */
const tick = async (ms: number) => { for (let left = ms; left > 0; left -= 100) { mock.timers.tick(Math.min(100, left)); await flush() } }

test('three score changes within 600 ms send one analyze request with the last board', async () => {
  const h = await harness()
  try {
    h.controller.setAutoAnalysis(true)
    assert.equal(h.controller.getSnapshot().autoAnalysis, true)
    h.controller.setScore('m1', 'home', '1'); await tick(200)
    h.controller.setScore('m1', 'home', '2'); await tick(200)
    h.controller.setScore('m1', 'home', '3'); await tick(599)
    assert.equal(h.sent.length, 0)
    await tick(1)
    assert.equal(h.sent.length, 1)
    assert.equal(h.sent[0].inputs.m1.home, 3)
    assert.equal(h.controller.getSnapshot().analysis?.key, h.key())
    await tick(10_000) // the progress sync settles; the board did not change, so nothing else is sent
    assert.equal(h.sent.length, 1)
  } finally { h.controller.dispose() }
})

test('requests are at least 3 s apart', async () => {
  const h = await harness()
  try {
    h.controller.setAutoAnalysis(true); await tick(600)
    assert.equal(h.sent.length, 1)
    h.controller.setScore('m1', 'home', '1'); await tick(2999)
    assert.equal(h.sent.length, 1)
    await tick(1)
    assert.equal(h.sent.length, 2)
    assert.ok(h.sent[1].at - h.sent[0].at >= 3000)
    h.controller.setScore('m1', 'home', '2'); await tick(2999)
    assert.equal(h.sent.length, 2)
    await tick(1)
    assert.equal(h.sent.length, 3)
    assert.equal(h.controller.getSnapshot().analysis?.key, h.key())
  } finally { h.controller.dispose() }
})

test('a stale response is ignored when a newer board was requested', async () => {
  const h = await harness()
  try {
    let release!: () => void
    h.server.gate = new Promise(resolve => { release = resolve })
    const seen: (string | undefined)[] = []
    h.controller.subscribe(() => { seen.push(h.controller.getSnapshot().analysis?.key) })
    h.controller.setAutoAnalysis(true)
    h.controller.setScore('m1', 'home', '1'); await tick(600)
    assert.equal(h.sent.length, 1)
    const staleKey = h.key()
    h.controller.setScore('m1', 'home', '2'); await tick(600)
    assert.equal(h.sent.length, 1, 'one request at a time')
    release(); await flush()
    assert.equal(h.controller.getSnapshot().analysis, null, 'the old board result is dropped')
    await tick(2400)
    assert.equal(h.sent.length, 2)
    assert.equal(h.sent[1].inputs.m1.home, 2)
    assert.equal(h.controller.getSnapshot().analysis?.key, h.key())
    assert.equal(seen.includes(staleKey), false)
    assert.equal(h.controller.getSnapshot().analyzing, false)
  } finally { h.controller.dispose() }
})

test('several changes while one request is in flight never leave analyzing stuck; the latest board follows', async () => {
  const h = await harness()
  try {
    let release!: () => void
    h.server.gate = new Promise(resolve => { release = resolve })
    h.controller.setAutoAnalysis(true)
    h.controller.setScore('m1', 'home', '1'); await tick(600)
    assert.equal(h.sent.length, 1)
    for (const value of ['2', '3', '4']) { h.controller.setScore('m1', 'home', value); await tick(700) }
    assert.equal(h.sent.length, 1, 'one request at a time')
    release(); await flush()
    assert.equal(h.controller.getSnapshot().analysis, null, 'the old board result is dropped')
    await tick(10_000)
    assert.equal(h.sent.length, 2)
    assert.equal(h.sent[1].inputs.m1.home, 4)
    let state = h.controller.getSnapshot()
    assert.equal(state.analyzing, false)
    assert.equal(state.analysis?.key, h.key())
    h.controller.setScore('m1', 'home', '5'); await tick(10_000)
    assert.equal(h.sent.length, 3)
    state = h.controller.getSnapshot()
    assert.equal(state.analyzing, false)
    assert.equal(state.analysis?.key, h.key())
  } finally { h.controller.dispose() }
})

test('offline skips silently and resumes after setOnline(true)', async () => {
  const h = await harness()
  try {
    h.controller.setAutoAnalysis(true)
    h.controller.setOnline(false)
    assert.equal(h.controller.getSnapshot().analysisPaused, 'offline')
    h.controller.setScore('m1', 'home', '1'); await tick(5000)
    assert.equal(h.sent.length, 0)
    let state = h.controller.getSnapshot()
    assert.equal(state.failure, null); assert.equal(state.error, null); assert.equal(state.analyzing, false)
    // setOnline(true) alone resumes; no reload is needed (the runtime only refreshes while active).
    h.controller.setOnline(true); await tick(600)
    assert.equal(h.sent.length, 1)
    assert.equal(h.sent[0].inputs.m1.home, 1)
    state = h.controller.getSnapshot()
    assert.equal(state.analysisPaused, null)
    assert.equal(state.analysis?.key, h.key())
  } finally { h.controller.dispose() }
})

test("429 sets analysisPaused 'rate' without failure and retries after 60 s", async () => {
  const h = await harness()
  try {
    h.server.status = 429
    h.controller.setAutoAnalysis(true); await tick(600)
    assert.equal(h.sent.length, 1)
    let state = h.controller.getSnapshot()
    assert.equal(state.analysisPaused, 'rate')
    assert.equal(state.failure, null); assert.equal(state.error, null); assert.equal(state.analyzing, false)
    h.controller.setScore('m1', 'home', '4'); await tick(59_000)
    assert.equal(h.sent.length, 1, 'paused while rate limited')
    await tick(1000)
    assert.equal(h.sent.length, 2)
    assert.equal(h.sent[1].inputs.m1.home, 4)
    state = h.controller.getSnapshot()
    assert.equal(state.analysisPaused, null)
    assert.equal(state.analysis?.key, h.key())
  } finally { h.controller.dispose() }
})

test('other auto-analysis errors stay silent and keep the last result', async () => {
  const h = await harness()
  try {
    h.controller.setAutoAnalysis(true); await tick(600)
    const last = h.controller.getSnapshot().analysis
    assert.ok(last)
    h.server.status = 503
    h.controller.setScore('m1', 'home', '1'); await tick(3000)
    assert.equal(h.sent.length, 2)
    const state = h.controller.getSnapshot()
    assert.equal(state.failure, null); assert.equal(state.error, null)
    assert.ok(state.analysisError)
    assert.equal(state.analysis, last)
  } finally { h.controller.dispose() }
})

test('turning auto analysis off or disposing cancels the pending request', async () => {
  const h = await harness()
  try {
    h.controller.setAutoAnalysis(true); await tick(300)
    h.controller.setAutoAnalysis(false); await tick(5000)
    assert.equal(h.sent.length, 0)
    assert.equal(h.controller.getSnapshot().autoAnalysis, false)
    h.controller.setScore('m1', 'home', '1'); await tick(5000)
    assert.equal(h.sent.length, 0, 'score changes do not analyze outside Analyze mode')
    h.controller.setAutoAnalysis(true); await tick(300)
    h.controller.dispose(); await tick(5000)
    assert.equal(h.sent.length, 0)
  } finally { h.controller.dispose() }
})

test('analysisCell marks struck, done and over', () => {
  const team = { teamId: 't0', target: { played: 3, won: 2, drawn: 0, lost: 1, goalsFor: 5, goalsAgainst: 2, points: 6 }, entered: { played: 3, won: 0, drawn: 1, lost: 1, goalsFor: 2, goalsAgainst: 0, points: 1 }, remaining: { played: 0, won: 2, drawn: -1, lost: 0, goalsFor: 3, goalsAgainst: 2, points: 5 } }
  assert.deepEqual(analysisCell(team, 'played'), { target: 3, remaining: 0, struck: true, tone: 'done' })
  assert.deepEqual(analysisCell(team, 'won'), { target: 2, remaining: 2, struck: false, tone: 'none' })
  assert.deepEqual(analysisCell(team, 'drawn'), { target: 0, remaining: -1, struck: true, tone: 'over' })
  assert.deepEqual(analysisCell(team, 'goalsFor'), { target: 5, remaining: 3, struck: true, tone: 'none' })
  assert.deepEqual(analysisCell(team, 'goalsAgainst'), { target: 2, remaining: 2, struck: false, tone: 'none' })
})

test('boardVerdict only answers for the board key that was analyzed', () => {
  const data = analysisFixture('UNSAT')
  data.analysis.issues = [{ code: 'LOCAL_OVERFLOW', severity: 'error', message: 'Northbank has too many goals.' }]
  assert.deepEqual(boardVerdict({ key: 'a', data }, 'a'), { status: 'UNSAT', issues: ['Northbank has too many goals.'] })
  assert.equal(boardVerdict({ key: 'a', data }, 'b'), null)
  assert.equal(boardVerdict(null, 'a'), null)
})

import { strict as assert } from 'node:assert'
import { mock, test } from 'node:test'
import { nativeSessionDataSchema } from '@scorelogic/contracts'
import { PuzzleController } from '../src/core/controller.ts'
import { CONTRACT_HEADER, CONTRACT_VERSION, request } from '../src/core/http.ts'
import { duration } from '../src/core/player.ts'
import { emptySnapshot, formatDuration, secondsElapsed } from '../src/core/puzzle.ts'
import { LifecycleCoordinator } from '../src/core/runtime.ts'
import { SessionClient } from '../src/core/session.ts'
import type { Command, CommandData, Envelope } from '../src/core/types.ts'
import { clone, envelope, identity, json, origin, progress, puzzle, random, store, vault } from './helpers.ts'

const IDLE_CAP_MS = 300_000

/**
 * A fake v1 server that measures active play time like lib/db/mappers/attempt.ts: resume/pause never consume
 * the revision, need the contract header, and are refused on a finished attempt. Progress checks baseRevision.
 */
async function harness(options: { solved?: boolean } = {}) {
  const saved = vault(), database = store(), rng = random(), current = puzzle()
  await saved.set('session', identity())
  let canonical = progress(current), now = Date.now(), lastEventAt = now
  if (options.solved) { canonical.currentAttempt!.status = 'SOLVED'; canonical.status = 'COMPLETED' }
  const server = { offline: false, failNext: null as string | null, upgradeNext: null as string | null, gate: null as Promise<void> | null, entered: null as (() => void) | null, read: null as { gate: Promise<void>; entered: () => void } | null }
  const commands: Command[] = [], headers: (string | null)[] = [], receipts = new Map<string, Envelope<CommandData>>()
  const attempt = () => canonical.currentAttempt!
  const running = () => attempt().timingMode === 'ACTIVE' && attempt().activeSince ? Math.max(0, Math.floor((Math.min(now, lastEventAt + IDLE_CAP_MS) - Date.parse(attempt().activeSince!)) / 1000)) : 0
  const bank = () => { attempt().elapsedTimeSec += running(); attempt().activeSince = null }
  const summary = () => { const copy = clone(canonical); copy.currentAttempt!.elapsedTimeSec += running(); return copy }
  const client = new SessionClient(origin, saved, rng, nativeSessionDataSchema, async (url, init) => {
    now = Date.now()
    headers.push(new Headers(init?.headers).get(CONTRACT_HEADER))
    if (server.offline) throw new Error('offline')
    if (url.includes('/commands/') && (!init?.method || init.method === 'GET')) {
      const receipt = receipts.get(url.split('/').at(-1)!)
      return receipt ? json(receipt) : json({ error: { code: 'NOT_FOUND', message: 'No receipt' } }, 404)
    }
    if (url.endsWith('/commands')) {
      const body = JSON.parse(String(init?.body)) as Command
      commands.push(clone(body))
      if (server.failNext === body.type) { server.failNext = null; throw new Error('network dropped') }
      if (server.upgradeNext === body.type) { server.upgradeNext = null; return json({ error: { code: 'UPGRADE_REQUIRED', message: 'Update ScoreLogic to continue.', details: { minAppVersion: '9.0.0' } } }, 426) }
      if (server.gate && body.type === 'resume') { const wait = server.gate; server.gate = null; server.entered?.(); await wait }
      if (receipts.has(body.commandId)) return json(receipts.get(body.commandId))
      if (body.type === 'resume' || body.type === 'pause') {
        if (Number(new Headers(init?.headers).get(CONTRACT_HEADER)?.split('.')[1] ?? 0) < 3) return json({ error: { code: 'BAD_REQUEST', message: 'Contract required', details: { reason: 'CONTRACT_VERSION_REQUIRED' } } }, 400)
        if (attempt().status !== 'ACTIVE') return json({ error: { code: 'CONFLICT', message: 'Finished', details: { reason: 'ATTEMPT_TERMINAL' } } }, 409)
        if (body.type === 'resume') {
          if (attempt().timingMode !== 'ACTIVE') { attempt().elapsedTimeSec = Math.floor((now - Date.parse(attempt().startedAt)) / 1000); attempt().timingMode = 'ACTIVE' } else bank()
          attempt().activeSince = new Date(now).toISOString(); lastEventAt = now
        } else if (attempt().activeSince) { bank(); lastEventAt = now }
      } else {
        if (body.type === 'progress' && body.baseRevision !== canonical.revision) return json({ error: { code: 'REVISION_CONFLICT', message: 'Board changed on another device.' } }, 409)
        canonical = clone(canonical); canonical.revision++; lastEventAt = now
        if (body.type === 'progress') canonical.currentState = clone(body.payload.progress as typeof canonical.currentState)
        if (body.type === 'hint') { canonical.currentState!.hintsUsed++; canonical.hintsUsed++; canonical.currentAttempt!.hintsUsed++ }
      }
      const result = summary()
      const receipt = envelope({ commandId: body.commandId, revision: canonical.revision, result: { progress: result, attempt: result.currentAttempt! } })
      receipts.set(body.commandId, receipt)
      return json(receipt)
    }
    const board = summary()
    if (server.read) { const { gate, entered } = server.read; server.read = null; entered(); await gate }
    return json(envelope({ puzzle: current, progress: board }))
  })
  const controller = new PuzzleController(client, database, rng)
  const lifecycle = new LifecycleCoordinator(controller)
  const types = () => commands.map(command => command.type)
  /** The next resume POST waits until `release()`; `arrived` resolves once it reached the server. */
  const hold = () => {
    let release!: () => void
    const arrived = new Promise<void>(resolve => { server.entered = resolve })
    server.gate = new Promise<void>(resolve => { release = resolve })
    return { arrived, release: () => release() }
  }
  /** The next GET of the board reads the server now but answers only after `release()`. */
  const holdRead = () => {
    let release!: () => void, entered!: () => void
    const arrived = new Promise<void>(resolve => { entered = resolve })
    server.read = { gate: new Promise<void>(resolve => { release = resolve }), entered }
    return { arrived, release: () => release() }
  }
  /** Waits until loads, pauses and commands (including a queued refresh) have settled. */
  const idle = async () => { for (let i = 0; i < 200; i++) { await settle(); const state = controller.getSnapshot(); if (!state.loading && !controller.hasOperation()) { await settle(); if (!controller.getSnapshot().loading && !controller.hasOperation()) return } } throw new Error('never idle') }
  /** Focuses the game screen through the coordinator, as the Game route does, and waits for its load. */
  const open = async () => { const cleanup = lifecycle.focus('daily'); await idle(); return async () => { cleanup(); await idle() } }
  return { controller, lifecycle, database, server, commands, headers, types, hold, holdRead, attempt, idle, open, canonical: () => canonical }
}
/** Lets queued promises and local writes finish. */
const settle = async (rounds = 5) => { for (let i = 0; i < rounds; i++) await new Promise(resolve => setImmediate(resolve)) }

test('every v1 request declares contract 1.5, including auth requests and caller headers', async () => {
  const seen: Headers[] = []
  const transport = async (_url: string, init?: RequestInit) => { seen.push(new Headers(init?.headers)); return json(envelope({ ok: true })) }
  await request(transport, origin, '/auth/guest', { method: 'POST', body: '{}' })
  await request(transport, origin, '/puzzles/daily', { headers: { Authorization: 'Bearer token', [CONTRACT_HEADER]: '1.2' } })
  assert.equal(CONTRACT_VERSION, '1.5')
  assert.deepEqual(seen.map(headers => headers.get('X-ScoreLogic-Contract')), ['1.5', '1.5'])
  assert.equal(seen[1].get('Authorization'), 'Bearer token')
  const h = await harness()
  try {
    const cleanup = await h.open()
    h.controller.setScore('m1', 'home', '3'); await settle()
    await h.controller.sync()
    await cleanup()
    assert.ok(h.headers.length >= 4)
    assert.ok(h.headers.every(value => value === '1.5'))
  } finally { h.controller.dispose() }
})

test('focusing the game sends resume after the board loads and before a queued autosave', async () => {
  const h = await harness()
  try {
    await h.controller.load()
    h.controller.setScore('m1', 'home', '3'); await settle()
    assert.deepEqual(h.types(), [], 'a board without game focus sends no timing command')
    const cleanup = await h.open()
    assert.deepEqual(h.types(), ['resume'])
    const resume = h.commands[0]
    assert.deepEqual(resume.payload, { attemptId: h.attempt().id })
    assert.equal(resume.baseRevision, 1)
    const state = h.controller.getSnapshot()
    assert.equal(state.data!.data.progress!.currentAttempt!.timingMode, 'ACTIVE')
    assert.ok(state.data!.data.progress!.currentAttempt!.activeSince)
    assert.equal(state.pending, false, 'a timing command never shows as a pending operation')
    assert.equal(state.draft!.dirty, true, 'the unsynced edit survives the resume receipt')
    assert.equal(state.draft!.snapshot.inputs.m1.home, 3)
    assert.equal(state.draft!.revision, 1, 'timing does not move the board revision')
    assert.deepEqual(await h.database.commands('guest-one'), [], 'the receipt clears the outbox')
    await h.controller.sync()
    assert.deepEqual(h.types(), ['resume', 'progress'])
    assert.equal(h.commands[1].baseRevision, 1)
    assert.equal(h.controller.getSnapshot().error, null, 'no revision conflict after a resume')
    await cleanup()
  } finally { h.controller.dispose() }
})

test('resume repeats as a 60 s heartbeat with fresh command ids only while focused and active', async () => {
  mock.timers.enable({ apis: ['setInterval'] })
  const h = await harness()
  try {
    const cleanup = await h.open()
    assert.deepEqual(h.types(), ['resume'])
    mock.timers.tick(59_000); await settle()
    assert.deepEqual(h.types(), ['resume'])
    mock.timers.tick(1_000); await settle(10)
    assert.deepEqual(h.types(), ['resume', 'resume'])
    mock.timers.tick(60_000); await settle(10)
    assert.deepEqual(h.types(), ['resume', 'resume', 'resume'])
    assert.equal(new Set(h.commands.map(command => command.commandId)).size, 3)
    await h.lifecycle.activity(false)
    assert.deepEqual(h.types(), ['resume', 'resume', 'resume', 'pause'])
    mock.timers.tick(180_000); await settle(10)
    assert.equal(h.types().length, 4, 'no heartbeat in the background')
    await h.lifecycle.activity(true); await settle(10)
    assert.deepEqual(h.types().slice(4), ['resume'], 'foreground resumes once')
    await cleanup()
    const count = h.types().length
    assert.equal(h.types().at(-1), 'pause')
    mock.timers.tick(180_000); await settle(10)
    assert.equal(h.types().length, count, 'no heartbeat after leaving the game')
  } finally { h.controller.dispose(); mock.timers.reset() }
})

test('leaving the game or backgrounding flushes the unsynced board first, then pauses', async () => {
  const h = await harness()
  try {
    const cleanup = await h.open()
    h.controller.setScore('m1', 'home', '3'); await settle()
    await cleanup()
    assert.deepEqual(h.types(), ['resume', 'progress', 'pause'])
    let attempt = h.controller.getSnapshot().data!.data.progress!.currentAttempt!
    assert.equal(attempt.activeSince, null, 'the pause receipt shows the paused server value')
    assert.equal(h.controller.getSnapshot().draft!.dirty, false)
    const again = await h.open()
    h.controller.setScore('m1', 'away', '1'); await settle()
    await h.lifecycle.activity(false)
    assert.deepEqual(h.types().slice(3), ['resume', 'progress', 'pause'])
    attempt = h.controller.getSnapshot().data!.data.progress!.currentAttempt!
    assert.equal(attempt.activeSince, null)
    await again()
  } finally { h.controller.dispose() }
})

test('offline play sends and queues no timing command, and reconnecting resumes', async () => {
  const h = await harness()
  try {
    const cleanup = await h.open()
    await h.lifecycle.connectivity(false)
    h.server.offline = true
    await h.lifecycle.activity(false); await settle(10)
    await h.lifecycle.activity(true); await settle(10)
    assert.deepEqual(h.types(), ['resume'])
    assert.deepEqual(await h.database.commands('guest-one'), [], 'no stale pause waits in the outbox')
    h.server.offline = false
    await h.lifecycle.connectivity(true); await settle(10)
    assert.deepEqual(h.types(), ['resume', 'resume'])
    await cleanup()
  } finally { h.controller.dispose() }
})

test('a finished attempt gets no timing commands', async () => {
  const h = await harness({ solved: true })
  try {
    const cleanup = await h.open()
    await cleanup()
    await h.lifecycle.activity(false)
    assert.deepEqual(h.types(), [])
  } finally { h.controller.dispose() }
})

test('a timing command whose reply was lost is retried with the same command id, and never blocks a move', async () => {
  const h = await harness()
  try {
    h.server.failNext = 'resume'
    const cleanup = await h.open()
    assert.equal(h.controller.getSnapshot().error, null, 'a failed timing command is silent')
    assert.equal(h.controller.getSnapshot().offline, false)
    assert.equal((await h.database.commands('guest-one'))[0]?.body.type, 'resume', 'kept in the outbox for its retry')
    await h.lifecycle.refresh(); await h.idle()
    const [first, retry] = h.commands
    assert.deepEqual(h.types(), ['resume', 'resume'])
    assert.equal(retry.commandId, first.commandId)
    assert.deepEqual(await h.database.commands('guest-one'), [])
    // A failed pause is never replayed later: the next board command takes the outbox slot from it.
    h.server.failNext = 'pause'
    await cleanup()
    assert.equal((await h.database.commands('guest-one'))[0]?.body.type, 'pause')
    assert.equal(h.controller.setScore('m1', 'home', '3'), true); await settle()
    await h.controller.sync()
    assert.deepEqual(h.types(), ['resume', 'resume', 'pause', 'progress'])
    assert.equal(h.controller.getSnapshot().error, null)
    assert.deepEqual(await h.database.commands('guest-one'), [])
  } finally { h.controller.dispose() }
})

test('a timing command refused with 426 stays in the outbox for its retry', async () => {
  const h = await harness()
  try {
    h.server.upgradeNext = 'resume'
    await h.open()
    assert.equal((await h.database.commands('guest-one'))[0]?.body.type, 'resume')
  } finally { h.controller.dispose() }
})

test('edits and official actions are not blocked while a heartbeat is in flight', async () => {
  const h = await harness()
  try {
    const held = h.hold()
    const cleanup = h.lifecycle.focus('daily')
    await held.arrived
    assert.equal(h.controller.setScore('m1', 'home', '3'), true)
    const hint = h.controller.hint()
    held.release()
    await hint
    await h.idle()
    const state = h.controller.getSnapshot()
    assert.equal(state.draft!.snapshot.hintsUsed, 1)
    assert.equal(state.error, null)
    assert.deepEqual(h.types(), ['resume', 'hint'])
    cleanup(); await h.idle()
  } finally { h.controller.dispose() }
})

test('a stale timing command left by an earlier run is discarded on load, not replayed', async () => {
  const h = await harness()
  try {
    await h.controller.load()
    const attemptId = h.attempt().id
    await h.database.putCommand({ owner: 'guest-one', puzzleId: h.controller.getSnapshot().draft!.puzzleId, body: { commandId: '99999999-9999-4999-8999-999999999999', type: 'pause', baseRevision: 1, payload: { attemptId } } })
    await h.controller.load()
    assert.deepEqual(h.types(), [])
    assert.deepEqual(await h.database.commands('guest-one'), [])
    assert.equal(h.controller.getSnapshot().pending, false)
  } finally { h.controller.dispose() }
})

test('an account change flushes the board, then pauses before the owner switches', async () => {
  const h = await harness()
  try {
    await h.open()
    h.controller.setScore('m1', 'home', '3'); await settle()
    h.controller.lockEdits(true)
    await h.controller.flushBeforeAccountChange('guest-one')
    assert.deepEqual(h.types(), ['resume', 'progress', 'pause'])
  } finally { h.controller.dispose() }
})

test('a pause that fails transiently never blocks an account change', async () => {
  const h = await harness()
  try {
    await h.open()
    h.server.failNext = 'pause'
    h.controller.lockEdits(true)
    assert.deepEqual(await h.controller.flushBeforeAccountChange('guest-one'), { commandsSettled: true, draftsSynced: true })
    assert.deepEqual(h.types(), ['resume', 'pause'])
    assert.deepEqual(await h.database.commands('guest-one'), [], 'the failed pause is dropped, not left for the next owner check')
  } finally { h.controller.dispose() }
})

test('session changes wait for an in-flight timing command instead of refusing', async () => {
  const h = await harness()
  try {
    const held = h.hold()
    const leave = h.lifecycle.focus('daily')
    await held.arrived
    assert.equal(h.controller.hasOperation(), true)
    let settled = false
    const waiting = h.controller.settleBackground().then(() => { settled = true })
    await settle()
    assert.equal(settled, false)
    held.release()
    await waiting
    assert.equal(h.controller.hasOperation(), false)
    leave(); await h.idle()
  } finally { h.controller.dispose() }
})

test('ACTIVE clock: a running segment counts from the server value, a paused one is static, WALL is unchanged', () => {
  const current = puzzle(), state = progress(current), snapshot = emptySnapshot(current)
  const serverTime = '2026-11-23T10:00:00.400Z'
  Object.assign(state.currentAttempt!, { timingMode: 'ACTIVE', activeSince: '2026-11-23T09:59:50.800Z', elapsedTimeSec: 100 })
  const at = (iso: string) => Date.parse(iso)
  // 100 s at serverTime (9.6 s into the segment); 30 s later the segment is 39.6 s old.
  assert.equal(secondsElapsed(state, snapshot, 0, at('2026-11-23T10:00:00.400Z'), { serverTime }), 100)
  assert.equal(secondsElapsed(state, snapshot, 0, at('2026-11-23T10:00:30.400Z'), { serverTime }), 130)
  assert.equal(secondsElapsed(state, snapshot, 0, at('2026-11-23T10:00:00.200Z'), { serverTime }), 100, 'never below the server value')
  assert.equal(secondsElapsed(state, snapshot, 0, at('2026-11-23T10:00:30.400Z'), { serverTime, until: at('2026-11-23T10:00:10.400Z') }), 110, 'stops at a local pause')
  assert.equal(secondsElapsed(state, snapshot, 0, at('2026-11-23T11:00:00.400Z'), { serverTime }), 400, 'never runs past the idle cap')
  state.currentAttempt!.activeSince = null
  assert.equal(secondsElapsed(state, snapshot, 0, at('2026-11-23T11:00:00.400Z'), { serverTime }), 100)
  const wall = progress(current)
  assert.ok(secondsElapsed(wall, snapshot, 0, Date.now(), { serverTime }) >= 9001)
})

test('the controller clock runs during active play and stops at the pause', async () => {
  const h = await harness()
  try {
    const cleanup = await h.open()
    const started = h.controller.elapsed()
    assert.ok(Math.abs(started - 9001) <= 2, `wall time moved into the active total (${started})`)
    await cleanup()
    const paused = h.controller.elapsed()
    await new Promise(resolve => setTimeout(resolve, 1100))
    assert.equal(h.controller.elapsed(), paused)
  } finally { h.controller.dispose() }
})

test('durations of an hour or more show hours', () => {
  assert.equal(formatDuration(49788), '13:49:48')
  assert.equal(formatDuration(3600), '1:00:00')
  assert.equal(formatDuration(3599), '59:59')
  assert.equal(formatDuration(96), '01:36')
  assert.equal(duration(49788), '13:49:48')
  assert.equal(duration(3599), '59:59')
  assert.equal(duration(96), '01:36')
  assert.equal(duration(null), '—')
})

test('a heartbeat that lands inside a background refresh makes it run again, so another device\'s board still arrives', async () => {
  mock.timers.enable({ apis: ['setInterval'] })
  const h = await harness()
  try {
    const cleanup = await h.open()
    const read = h.holdRead()
    const refresh = h.lifecycle.refresh()
    await read.arrived
    mock.timers.tick(60_000); await settle(10) // the heartbeat goes out and settles while the refresh is fetching
    assert.deepEqual(h.types(), ['resume', 'resume'])
    // Another device moves the board after the held read was taken.
    const remote = h.canonical(); remote.revision += 1; remote.currentState!.inputs.m1 = { home: 4, away: 0 }
    read.release(); await refresh; await h.idle()
    const state = h.controller.getSnapshot()
    assert.equal(state.draft!.revision, remote.revision)
    assert.deepEqual(state.draft!.snapshot.inputs.m1, { home: 4, away: 0 })
    assert.equal(state.loading, false)
    await cleanup()
  } finally { h.controller.dispose(); mock.timers.reset() }
})

test('coming back online while typing clears the offline board and the autosave resumes', async () => {
  const h = await harness()
  try {
    const cleanup = await h.open()
    await h.lifecycle.connectivity(false)
    assert.equal(h.controller.setScore('m1', 'home', '3'), true); await settle()
    const read = h.holdRead()
    const back = h.lifecycle.connectivity(true)
    await read.arrived
    h.controller.setScore('m1', 'away', '1') // may be refused while the board reloads; must not strand it offline
    read.release(); await back; await h.idle()
    assert.equal(h.controller.getSnapshot().offline, false)
    await h.controller.sync(); await h.idle()
    assert.ok(h.types().includes('progress'))
    assert.equal(h.controller.getSnapshot().draft!.snapshot.inputs.m1.home, 3)
    assert.equal(h.controller.getSnapshot().draft!.dirty, false)
    await cleanup()
  } finally { h.controller.dispose() }
})

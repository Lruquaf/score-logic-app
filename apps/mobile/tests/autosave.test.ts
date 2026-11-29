import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { nativeSessionDataSchema } from '@scorelogic/contracts'
import { PuzzleController } from '../src/core/controller.ts'
import { SessionClient } from '../src/core/session.ts'
import type { Command, CommandData, Envelope } from '../src/core/types.ts'
import { clone, envelope, identity, json, origin, progress, puzzle, random, store, vault } from './helpers.ts'

/** A background progress save can be held open (`hold`) to edit while it is in flight, lose its reply, or meet a 409. */
async function harness() {
  const saved = vault(), database = store(), rng = random(), current = puzzle()
  await saved.set('session', identity())
  let canonical = progress(current), gate: Promise<void> | null = null, entered: (() => void) | null = null, lost = false, conflict = false
  const requests: Command[] = [], receipts = new Map<string, Envelope<CommandData>>()
  const client = new SessionClient(origin, saved, rng, nativeSessionDataSchema, async (url, init) => {
    if (url.includes('/commands/') && (!init?.method || init.method === 'GET')) {
      const receipt = receipts.get(url.split('/').at(-1)!)
      return receipt ? json(receipt) : json({ error: { code: 'NOT_FOUND', message: 'No receipt' } }, 404)
    }
    if (url.endsWith('/commands')) {
      const body = JSON.parse(String(init?.body)) as Command
      requests.push(clone(body))
      if (body.type === 'progress' && gate) { const wait = gate; gate = null; entered?.(); await wait }
      if (conflict) { conflict = false; canonical = clone(canonical); canonical.revision++; return json({ error: { code: 'REVISION_CONFLICT', message: 'Board changed on another device.' } }, 409) }
      if (receipts.has(body.commandId)) return json(receipts.get(body.commandId))
      canonical = clone(canonical); canonical.revision++
      if (body.type === 'progress') canonical.currentState = clone(body.payload.progress as typeof canonical.currentState)
      if (body.type === 'hint') { canonical.currentState!.hintsUsed++; canonical.hintsUsed++; canonical.currentAttempt!.hintsUsed++ }
      const receipt = envelope({ commandId: body.commandId, revision: canonical.revision, result: { progress: canonical } })
      receipts.set(body.commandId, receipt)
      if (lost) { lost = false; throw new Error('committed, reply lost') }
      return json(receipt)
    }
    return json(envelope({ puzzle: current, progress: canonical }))
  })
  const controller = new PuzzleController(client, database, rng)
  await controller.load()
  /** The next progress POST waits until `release()`; `arrived` resolves once it reached the server. */
  const hold = () => {
    let release!: () => void
    const arrived = new Promise<void>(resolve => { entered = resolve })
    gate = new Promise<void>(resolve => { release = resolve })
    return { arrived, release: () => release() }
  }
  const progressRequests = () => requests.filter(request => request.type === 'progress')
  return { controller, database, requests, progressRequests, hold, loseReply: () => { lost = true }, conflict: () => { conflict = true } }
}
/** Lets the queued local draft write finish, as the 1.2 s autosave timer would. */
const settle = () => new Promise(resolve => setImmediate(resolve))
const inputs = (body: Command) => (body.payload.progress as { inputs: Record<string, { home: number | null; away: number | null }> }).inputs

test('an edit made while a background progress save is in flight is accepted and synced afterwards', async () => {
  const h = await harness()
  try {
    assert.equal(h.controller.setScore('m1', 'home', '3'), true)
    await settle()
    const held = h.hold()
    const saving = h.controller.sync()
    await held.arrived
    assert.equal(h.controller.getSnapshot().pendingType, 'progress')
    assert.equal(h.controller.setScore('m1', 'away', '4'), true)
    assert.equal(h.controller.setCandidates('m2', 'home', [1, 2]), true)
    assert.equal(h.controller.getSnapshot().draft!.snapshot.inputs.m1.away, 4)
    held.release(); await saving
    let state = h.controller.getSnapshot()
    assert.equal(state.pending, false)
    assert.equal(state.draft!.dirty, true)
    assert.equal(state.draft!.snapshot.inputs.m1.home, 3)
    assert.equal(state.draft!.snapshot.inputs.m1.away, 4)
    assert.equal(state.draft!.snapshot.notes.m2.home, '1,2')
    assert.equal(state.draft!.revision, 2)
    await settle()
    await h.controller.sync()
    const [first, second] = h.progressRequests()
    assert.equal(h.progressRequests().length, 2)
    assert.equal(inputs(first).m1.away, null)
    assert.equal(inputs(second).m1.away, 4)
    assert.equal(second.baseRevision, 2)
    assert.notEqual(second.commandId, first.commandId)
    state = h.controller.getSnapshot()
    assert.equal(state.draft!.dirty, false)
    assert.equal(state.draft!.snapshot.inputs.m1.away, 4)
  } finally { h.controller.dispose() }
})

test('a progress receipt stored while the player keeps typing does not overwrite the newer local board', async () => {
  const h = await harness()
  try {
    h.controller.setScore('m1', 'home', '3')
    await settle()
    const acknowledge = h.database.acknowledge
    let release!: () => void, entered!: () => void
    const gate = new Promise<void>(resolve => { release = resolve }), arrived = new Promise<void>(resolve => { entered = resolve })
    h.database.acknowledge = async (command, draft) => { entered(); await gate; return acknowledge(command, draft) }
    const saving = h.controller.sync()
    await arrived
    assert.equal(h.controller.setScore('m2', 'away', '5'), true)
    release(); await saving
    const state = h.controller.getSnapshot()
    assert.equal(state.draft!.snapshot.inputs.m2.away, 5)
    assert.equal(state.draft!.snapshot.inputs.m1.home, 3)
    assert.equal(state.draft!.dirty, true)
    assert.equal(state.draft!.revision, 2)
    const stored = await h.database.getDraft('guest-one', state.draft!.puzzleId)
    assert.equal(stored!.snapshot.inputs.m2.away, 5)
    assert.equal(stored!.dirty, true)
  } finally { h.controller.dispose() }
})

test('a lost progress reply keeps editing open and its retry reuses the same command before the newer board syncs', async () => {
  const h = await harness()
  try {
    h.controller.setScore('m1', 'home', '3')
    await settle()
    h.loseReply()
    await assert.rejects(h.controller.sync())
    assert.equal(h.controller.getSnapshot().pendingType, 'progress')
    assert.equal(h.controller.setScore('m1', 'away', '6'), true)
    await h.controller.retryPending()
    const sent = h.progressRequests()
    assert.equal(sent.length, 1)
    assert.equal(h.controller.getSnapshot().draft!.dirty, true)
    assert.equal(h.controller.getSnapshot().draft!.snapshot.inputs.m1.away, 6)
    await settle()
    await h.controller.sync()
    assert.equal(h.progressRequests().length, 2)
    assert.equal(inputs(h.progressRequests()[1]).m1.away, 6)
  } finally { h.controller.dispose() }
})

test('a 409 during a background progress save still locks editing', async () => {
  const h = await harness()
  try {
    h.controller.setScore('m1', 'home', '3')
    await settle()
    const held = h.hold()
    h.conflict()
    const saving = h.controller.sync()
    await held.arrived
    assert.equal(h.controller.setScore('m1', 'away', '2'), true)
    held.release(); await assert.rejects(saving, /changed/)
    const state = h.controller.getSnapshot()
    assert.ok(state.conflict)
    assert.equal(state.draft!.snapshot.inputs.m1.away, 2)
    assert.equal(h.controller.setScore('m2', 'home', '1'), false)
    assert.equal(h.controller.setCandidates('m2', 'home', [1]), false)
  } finally { h.controller.dispose() }
})

test('official commands still lock editing while they are pending', async () => {
  const h = await harness()
  try {
    h.controller.setScore('m1', 'home', '3')
    await settle()
    await h.controller.sync()
    assert.equal(h.requests.length, 1)
    const hint = h.controller.hint()
    assert.equal(h.controller.getSnapshot().pendingType, 'hint')
    assert.equal(h.controller.setScore('m2', 'home', '1'), false)
    assert.equal(h.controller.clearSideNote('m2', 'home'), false)
    await hint
    assert.deepEqual(h.requests.map(request => request.type), ['progress', 'hint'])
  } finally { h.controller.dispose() }
})

test('an official command sent during an in-flight progress save waits for it, then runs', async () => {
  const h = await harness()
  try {
    h.controller.setScore('m1', 'home', '3')
    await settle()
    const held = h.hold()
    const saving = h.controller.sync()
    await held.arrived
    const hint = h.controller.hint()
    const second = h.controller.submit()
    held.release()
    await saving; await hint
    await assert.rejects(second, /pending/)
    assert.deepEqual(h.requests.map(request => request.type), ['progress', 'hint'])
    assert.equal(h.controller.getSnapshot().draft!.snapshot.hintsUsed, 1)
    assert.equal(h.controller.getSnapshot().error, null)
  } finally { h.controller.dispose() }
})

test('typing while an autosave waits for local writes neither fails the save nor shows an error', async () => {
  const h = await harness()
  try {
    h.controller.setScore('m1', 'home', '3')
    await settle()
    assert.equal(h.controller.getSnapshot().localSaved, true)
    const saving = h.controller.sync()
    assert.equal(h.controller.setScore('m1', 'away', '4'), true)
    await saving
    let state = h.controller.getSnapshot()
    assert.equal(state.error, null)
    assert.equal(state.pending, false)
    assert.equal(state.draft!.snapshot.inputs.m1.away, 4)
    await settle()
    if (state.draft!.dirty) await h.controller.sync()
    state = h.controller.getSnapshot()
    assert.equal(state.draft!.dirty, false)
    assert.equal(inputs(h.progressRequests().at(-1)!).m1.away, 4)
  } finally { h.controller.dispose() }
})

test('when device saves keep failing, the storage warning stays and the autosave does not loop', async () => {
  const h = await harness()
  try {
    h.controller.setScore('m1', 'home', '3')
    await settle()
    h.database.saveDraft = async () => { throw new Error('disk full') }
    h.controller.setScore('m1', 'away', '4')
    await settle()
    const warning = h.controller.getSnapshot().error
    assert.match(warning!, /could not be saved on this device/)
    let attempts = 0
    h.controller.subscribe(() => { if (h.controller.getSnapshot().busy === 'progress') attempts++ })
    await h.controller.sync()
    assert.equal(h.controller.getSnapshot().error, warning)
    await new Promise(resolve => setTimeout(resolve, 1500))
    assert.equal(attempts, 0)
    assert.equal(h.progressRequests().length, 0)
    assert.equal(h.controller.getSnapshot().error, warning)
  } finally { h.controller.dispose() }
})

test('a storage warning raised by an edit typed during the autosave wait is not replaced by the older error', async () => {
  const h = await harness()
  try {
    h.controller.setScore('m1', 'home', '3')
    await settle()
    const saving = h.controller.sync()
    h.database.saveDraft = async () => { throw new Error('disk full') }
    assert.equal(h.controller.setScore('m1', 'away', '4'), true)
    await saving
    const state = h.controller.getSnapshot()
    assert.match(state.error!, /could not be saved on this device/)
    assert.equal(state.localSaved, false)
    assert.equal(state.pending, false)
    assert.equal(h.progressRequests().length, 0)
  } finally { h.controller.dispose() }
})

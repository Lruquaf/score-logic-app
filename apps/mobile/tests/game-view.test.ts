import assert from 'node:assert/strict'
import { test } from 'node:test'
import { nextEditableCell } from '../src/core/game-view.ts'
import { emptySnapshot } from '../src/core/puzzle.ts'
import { puzzle } from './helpers.ts'

// helpers.puzzle(): m0 is a given fixture, m1..m5 are editable.
const board = () => { const current = puzzle(); return { current, snapshot: emptySnapshot(current) } }

test('nextEditableCell skips given cells and starts at the first editable home score', () => {
  const { current, snapshot } = board()
  assert.deepEqual(nextEditableCell(current, snapshot, null), { matchId: 'm1', side: 'home' })
  assert.deepEqual(nextEditableCell(current, snapshot, { matchId: 'm0', side: 'away' }), { matchId: 'm1', side: 'home' })
})

test('nextEditableCell moves from a filled home score to the away score of the same fixture', () => {
  const { current, snapshot } = board()
  snapshot.inputs.m0 = { home: 2, away: 0 }
  snapshot.inputs.m1.home = 3
  assert.deepEqual(nextEditableCell(current, snapshot, { matchId: 'm1', side: 'home' }), { matchId: 'm1', side: 'away' })
})

test('nextEditableCell wraps from the last cell back to the first empty entry cell', () => {
  const { current, snapshot } = board()
  assert.deepEqual(nextEditableCell(current, snapshot, { matchId: 'm5', side: 'away' }), { matchId: 'm1', side: 'home' })
  snapshot.inputs.m1 = { home: 1, away: 1 }
  snapshot.inputs.m5.away = 4
  assert.deepEqual(nextEditableCell(current, snapshot, { matchId: 'm5', side: 'away' }), { matchId: 'm2', side: 'home' })
})

test('nextEditableCell returns null when every entry cell is filled', () => {
  const { current, snapshot } = board()
  for (const match of current.matches) snapshot.inputs[match.id] = { home: 0, away: 0 }
  assert.equal(nextEditableCell(current, snapshot, null), null)
  assert.equal(nextEditableCell(current, snapshot, { matchId: 'm2', side: 'home' }), null)
})

test('nextEditableCell skips hint and answer cells', () => {
  const { current, snapshot } = board()
  snapshot.revealedMatchIds = ['m1']
  snapshot.revealedCells = [{ matchId: 'm2', side: 'home' }]
  assert.deepEqual(nextEditableCell(current, snapshot, null), { matchId: 'm2', side: 'away' })
  snapshot.answerRevealed = true
  assert.equal(nextEditableCell(current, snapshot, null), null)
})

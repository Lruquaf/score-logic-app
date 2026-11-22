import assert from 'node:assert/strict'
import { test } from 'node:test'
import { matchMarked, nextEditableCell, teamMarked } from '../src/core/game-view.ts'
import type { Feedback } from '../src/core/types.ts'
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

const feedback = (mode: Feedback['mode'], extra: Partial<Feedback> = {}): Feedback => ({ mode, message: '', wrongMatchIds: [], wrongCells: [], wrongOutcomeMatchIds: [], errorCount: null, violations: [], ...extra })

test('matchMarked follows WRONG_MATCH and EXACT_WRONG_OUTCOMES only', () => {
  assert.equal(matchMarked(feedback('WRONG_MATCH', { wrongMatchIds: ['m1'] }), 'm1'), true)
  assert.equal(matchMarked(feedback('EXACT_WRONG_OUTCOMES', { wrongOutcomeMatchIds: ['m2'] }), 'm2'), true)
  assert.equal(matchMarked(feedback('EXACT_WRONG_CELLS', { wrongMatchIds: ['m1'], wrongCells: [{ matchId: 'm1', side: 'home' }] }), 'm1'), false)
  assert.equal(matchMarked(null, 'm1'), false)
})

test('teamMarked works only in CONSTRAINT_VIOLATIONS mode', () => {
  const violations = [{ type: 'POINTS' as const, teamId: 't0', message: 'x', severity: 'error' as const }]
  assert.equal(teamMarked(feedback('CONSTRAINT_VIOLATIONS', { violations }), 't0'), true)
  assert.equal(teamMarked(feedback('CONSTRAINT_VIOLATIONS', { violations }), 't1'), false)
  assert.equal(teamMarked(feedback('ERROR_COUNT', { violations }), 't0'), false)
})

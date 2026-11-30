import assert from 'node:assert/strict'
import { test } from 'node:test'
import { bestStarsFor, continueTarget, dailyOutcome, dayLabel, levelState, matchMarked, nextEditableCell, packSummary, teamMarked } from '../src/core/game-view.ts'
import type { Draft, Feedback } from '../src/core/types.ts'
import { emptySnapshot } from '../src/core/puzzle.ts'
import { progress, puzzle } from './helpers.ts'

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

// Home and Pack: Continue selection and pack progress (spec 8.2, 8.3).
const catalog = ['BEGINNER', 'EASY'].flatMap((pack, p) => Array.from({ length: 30 }, (_, level) => ({
  id: `camp${p * 30 + level + 1}`, contentKey: `campaign:${pack.toLowerCase()}:${level + 1}`, campaignPack: pack as 'BEGINNER' | 'EASY', campaignLevel: level + 1,
  campaignOrder: p * 30 + level + 1, difficulty: 'EASY' as const, effectiveDifficulty: 'EASY' as const, isUnlocked: p === 0 && level < 3,
})))
const draftFor = (puzzleId: string, entries: Record<string, [number | null, number | null]>, updatedAt: string, patch: Partial<Draft['snapshot']> = {}): Draft => {
  const current = puzzle(puzzleId), snapshot = emptySnapshot(current)
  for (const [id, [home, away]] of Object.entries(entries)) snapshot.inputs[id] = { home, away }
  return { owner: 'guest-one', puzzleId, attemptId: 'a1', revision: 1, snapshot: { ...snapshot, updatedAt, elapsedTimeSec: 252, ...patch }, dirty: true }
}
const saved = (id: string, status: 'COMPLETED' | 'IN_PROGRESS', timeTakenSec: number | null, answerRevealed = false) => ({
  puzzleId: id, status, attempts: 1, hintsUsed: 0, answerRevealed, answerRevealedAt: null, timeTakenSec, completedAt: null, updatedAt: '2026-11-21T10:00:00.000Z',
  puzzle: { id, contentKey: 'k', mode: 'campaign' as const, difficulty: 'EASY' as const, dailyDate: null, campaignOrder: 1, campaignPack: 'BEGINNER' as const, campaignLevel: 1 },
})

// Drafts do not store the givens, so Home passes the cached puzzles along.
const cache = (...ids: string[]) => new Map(ids.map(id => [id, { puzzle: puzzle(id), progress: progress(puzzle(id)) }]))

test('continueTarget picks nothing from no drafts, empty drafts, or finished drafts', () => {
  assert.equal(continueTarget([], catalog, null), null)
  assert.equal(continueTarget([draftFor('camp2', {}, '2026-11-21T10:00:00.000Z')], catalog, null, cache('camp2')), null)
  const revealed = draftFor('camp2', { m1: [1, 0] }, '2026-11-21T10:00:00.000Z', { answerRevealed: true })
  assert.equal(continueTarget([revealed], catalog, null), null)
  const finished = draftFor('camp3', { m1: [1, 0] }, '2026-11-21T10:00:00.000Z')
  const done = progress(puzzle('camp3'))
  done.status = 'COMPLETED'; done.currentAttempt!.status = 'SOLVED'
  assert.equal(continueTarget([finished], catalog, null, new Map([['camp3', { puzzle: puzzle('camp3'), progress: done }]])), null)
})

test('continueTarget picks the most recently updated open draft and describes it', () => {
  const older = draftFor('camp2', { m1: [1, 0] }, '2026-11-21T09:00:00.000Z')
  const newer = draftFor('camp3', { m1: [2, 1], m2: [0, null] }, '2026-11-21T10:00:00.000Z')
  const picked = continueTarget([older, newer], catalog, null, cache('camp2', 'camp3'))
  assert.deepEqual(picked, { target: 'camp3', title: 'Beginner · Level 3', elapsedSec: 252, filled: 2, total: 6 })
})

test('continueTarget ignores given scores and can pick today\'s daily', () => {
  const daily = { puzzle: puzzle(), progress: progress(puzzle()) }
  const onlyGiven = draftFor(daily.puzzle.id, { m0: [2, 0] }, '2026-11-21T10:00:00.000Z')
  assert.equal(continueTarget([onlyGiven], catalog, daily), null)
  const started = draftFor(daily.puzzle.id, { m0: [2, 0], m1: [1, 1] }, '2026-11-21T10:00:00.000Z')
  assert.deepEqual(continueTarget([started], catalog, daily), { target: 'daily', title: 'Daily puzzle', elapsedSec: 252, filled: 2, total: 6 })
})

test('continueTarget titles a puzzle with an unknown future mode "Update required"', () => {
  const future = { puzzle: { ...puzzle(), mode: 'tournament' }, progress: progress(puzzle()) }
  const started = draftFor(future.puzzle.id, { m0: [2, 0], m1: [1, 1] }, '2026-11-21T10:00:00.000Z')
  assert.equal(continueTarget([started], catalog, future)?.title, 'Update required')
})

test('continueTarget does not count scores missing from a saved draft as filled', () => {
  const draft = draftFor('camp3', { m1: [2, null] }, '2026-11-21T10:00:00.000Z')
  for (const id of ['m2', 'm3', 'm4', 'm5']) draft.snapshot.inputs[id] = {} as Draft['snapshot']['inputs'][string]
  assert.equal(continueTarget([draft], catalog, null, cache('camp3'))?.filled, 1)
})

test('packSummary counts solved levels and ignores revealed results in BEST', () => {
  const list = [saved('camp1', 'COMPLETED', 150), saved('camp2', 'COMPLETED', 90, true), saved('camp3', 'COMPLETED', 112), saved('camp31', 'COMPLETED', 20)]
  const summary = packSummary('BEGINNER', catalog, list)
  assert.deepEqual({ solved: summary.solved, total: summary.total, best: summary.best, left: summary.left }, { solved: 3, total: 30, best: 112, left: 27 })
  assert.equal(packSummary('EASY', catalog, list).best, 20)
  assert.equal(packSummary('HARD', catalog, list).best, null)
})

test('packSummary next skips locked and solved levels', () => {
  assert.equal(packSummary('BEGINNER', catalog, []).next?.id, 'camp1')
  assert.equal(packSummary('BEGINNER', catalog, [saved('camp1', 'COMPLETED', 50), saved('camp2', 'COMPLETED', 60)]).next?.id, 'camp3')
  assert.equal(packSummary('BEGINNER', catalog, [1, 2, 3].map(n => saved(`camp${n}`, 'COMPLETED', 50))).next, null)
  assert.equal(packSummary('EASY', catalog, []).next, null)
})

test('levelState tells solved, next, open and locked apart', () => {
  const list = [saved('camp1', 'COMPLETED', 50)]
  assert.equal(levelState(catalog[0], list, 'camp2'), 'solved')
  assert.equal(levelState(catalog[1], list, 'camp2'), 'next')
  assert.equal(levelState(catalog[2], list, 'camp2'), 'open')
  assert.equal(levelState(catalog[3], list, 'camp2'), 'locked')
})

test('dayLabel formats a business date as day and short month', () => {
  assert.equal(dayLabel('2026-11-21'), '21 NOV')
  assert.equal(dayLabel(null), '')
})

test('dailyOutcome is solved only with the solved attempt the Solved screen renders', () => {
  assert.equal(dailyOutcome(progress(puzzle())), 'open')
  assert.equal(dailyOutcome(null), 'open')
  const solved = progress(puzzle())
  solved.currentAttempt!.status = 'SOLVED'
  assert.equal(dailyOutcome(solved), 'solved')
  const revealed = progress(puzzle())
  revealed.currentAttempt!.status = 'REVEALED'
  assert.equal(dailyOutcome(revealed), 'revealed')
  // Completed on the server without attempt data: no dead-end "solved" card, Play loads the result instead.
  const bare = { ...progress(puzzle()), status: 'COMPLETED' as const, currentAttempt: null }
  assert.equal(dailyOutcome(bare), 'open')
  assert.equal(dailyOutcome({ ...bare, answerRevealed: true }), 'revealed')
})

test('bestStarsFor reads the server best stars and is null when the server sent none', () => {
  const withStars = { ...saved('camp1', 'COMPLETED', 50), bestStars: 2 }
  assert.equal(bestStarsFor(catalog[0], [withStars]), 2)
  assert.equal(bestStarsFor(catalog[0], [saved('camp1', 'COMPLETED', 50)]), null)
  assert.equal(bestStarsFor(catalog[1], [withStars]), null)
})

import { PUZZLE_MODE_VALUES, isKnown, type campaignCatalogItemSchema, type userProgressItemSchema } from '@scorelogic/contracts'
import type { BoardAnalysis, Draft, Feedback, Puzzle, PuzzleData, Scores, Side, Snapshot } from './types.ts'
import { puzzleLabel, source, terminal } from './puzzle.ts'

export type CatalogItem = ReturnType<typeof campaignCatalogItemSchema.parse>
export type SavedProgress = ReturnType<typeof userProgressItemSchema.parse>

const monthNames = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']
/** "2026-11-21" becomes "21 NOV" (Home Daily card). */
export function dayLabel(date: string | null) {
  if (!date) return ''
  const [, month, day] = date.split('-').map(Number)
  return `${day} ${monthNames[month - 1]}`
}

/**
 * Where today's daily stands, for the Home card. A revealed answer is a result but never a solve.
 * "Solved" needs the solved attempt itself: that is what the Solved screen renders. A completed daily without
 * attempt data stays "open", so Play opens the board and loads the result instead of a dead end.
 */
export function dailyOutcome(progress: PuzzleData['progress']): 'solved' | 'revealed' | 'open' {
  if (!terminal(progress)) return 'open'
  if (progress?.currentAttempt?.status === 'SOLVED') return 'solved'
  return progress?.currentAttempt || progress?.answerRevealed ? 'revealed' : 'open'
}

export type ContinueTarget = { target: string; title: string; elapsedSec: number; filled: number; total: number }
/**
 * The open board to resume: the most recently updated unfinished draft with at least one score the player typed.
 * `cached` holds the last known puzzle and progress per puzzle id (givens and terminal state are not stored on a draft).
 */
export function continueTarget(drafts: Draft[], catalog: CatalogItem[], daily: PuzzleData | null, cached: ReadonlyMap<string, PuzzleData> = new Map()): ContinueTarget | null {
  const ordered = [...drafts].sort((a, b) => b.snapshot.updatedAt.localeCompare(a.snapshot.updatedAt))
  for (const draft of ordered) {
    const known = cached.get(draft.puzzleId) ?? (daily?.puzzle.id === draft.puzzleId ? daily : null)
    if (draft.snapshot.answerRevealed || (known && terminal(known.progress))) continue
    const isDaily = daily?.puzzle.id === draft.puzzleId
    const item = catalog.find(entry => entry.id === draft.puzzleId)
    if (!isDaily && !item) continue
    const { snapshot } = draft
    const given = new Set(known?.puzzle.initialRevealedMatches.map(match => match.id))
    const typed = Object.entries(snapshot.inputs).filter(([id]) => !given.has(id) && !snapshot.revealedMatchIds.includes(id))
    const cells = typed.flatMap(([id, score]) => (['home', 'away'] as const).filter(side => !snapshot.revealedCells.some(cell => cell.matchId === id && cell.side === side)).map(side => score[side] ?? null))
    if (!cells.some(value => value !== null)) continue
    const matches = Object.values(snapshot.inputs)
    const cap = (value: string) => `${value.charAt(0)}${value.slice(1).toLowerCase()}`
    return {
      target: isDaily ? 'daily' : item!.id,
      title: known && !isKnown(PUZZLE_MODE_VALUES, known.puzzle.mode) ? puzzleLabel(known.puzzle) : isDaily ? 'Daily puzzle' : `${cap(item!.campaignPack)} · Level ${item!.campaignLevel}`,
      elapsedSec: snapshot.elapsedTimeSec ?? 0,
      filled: matches.filter(score => score.home != null && score.away != null).length,
      total: matches.length,
    }
  }
  return null
}

export type LevelState = 'solved' | 'next' | 'open' | 'locked'
/** Best stars (0-3) the server reports for this level; null when it sent none (an older server or cache). */
export function bestStarsFor(item: CatalogItem, progress: SavedProgress[]): number | null {
  return progress.find(entry => entry.puzzleId === item.id)?.bestStars ?? null
}
const solvedIds = (progress: SavedProgress[]) => new Set(progress.filter(entry => entry.status === 'COMPLETED').map(entry => entry.puzzleId))
/** Pack summary strip: solved count, fastest honest solve (reveals excluded), what is left, and the level Play opens. */
export function packSummary(pack: string, catalog: CatalogItem[], progress: SavedProgress[]) {
  const levels = catalog.filter(item => item.campaignPack === pack).sort((a, b) => a.campaignLevel - b.campaignLevel)
  const solved = solvedIds(progress)
  const ids = new Set(levels.map(item => item.id))
  const times = progress.filter(entry => ids.has(entry.puzzleId) && entry.status === 'COMPLETED' && !entry.answerRevealed && entry.timeTakenSec !== null).map(entry => entry.timeTakenSec!)
  const count = levels.filter(item => solved.has(item.id)).length
  return {
    solved: count, total: 30 as const, best: times.length ? Math.min(...times) : null, left: 30 - count,
    next: levels.find(item => item.isUnlocked && !solved.has(item.id)) ?? null,
  }
}
/** `nextId` is the pack's next level (from packSummary); it is the one level drawn with a ring. */
export function levelState(item: CatalogItem, progress: SavedProgress[], nextId: string | null = null): LevelState {
  if (solvedIds(progress).has(item.id)) return 'solved'
  if (!item.isUnlocked) return 'locked'
  return item.id === nextId ? 'next' : 'open'
}
export interface CheckedBoard { owner: string; puzzleId: string; attemptId: string | null; key: string; feedback: Feedback }
export function boardKey(puzzle: Puzzle, inputs: Scores) { return JSON.stringify(puzzle.matches.map(match => [match.id, inputs[match.id]?.home ?? null, inputs[match.id]?.away ?? null])) }
export function checkedFeedback(puzzle: Puzzle, draft: Draft, checked: CheckedBoard | null) {
  return checked?.owner === draft.owner && checked.puzzleId === puzzle.id && checked.attemptId === draft.attemptId && checked.key === boardKey(puzzle, draft.snapshot.inputs) ? checked.feedback : null
}
// Interpret only the disclosure mode returned by the server, never solve locally.
export function feedbackMarks(feedback: Feedback | null, matchId: string, side: 'home' | 'away') {
  return {
    cell: feedback?.mode === 'EXACT_WRONG_CELLS' && feedback.wrongCells.some(cell => cell.matchId === matchId && cell.side === side),
    match: (feedback?.mode === 'WRONG_MATCH' && feedback.wrongMatchIds.includes(matchId)) || (feedback?.mode === 'EXACT_WRONG_OUTCOMES' && feedback.wrongOutcomeMatchIds.includes(matchId))
  }
}
/** Whole fixture row flagged after Check (WRONG_MATCH / EXACT_WRONG_OUTCOMES). */
export function matchMarked(feedback: Feedback | null, matchId: string) { return feedbackMarks(feedback, matchId, 'home').match }
/** Final Table team row flagged after Check; only CONSTRAINT_VIOLATIONS names teams. */
export function teamMarked(feedback: Feedback | null, teamId: string) {
  return feedback?.mode === 'CONSTRAINT_VIOLATIONS' && feedback.violations.some(item => item.teamId === teamId)
}
export function twoPanelLayout(width: number, height: number, fontScale: number) { return width >= 900 && height >= 650 && fontScale <= 1.2 }

export type CellRef = { matchId: string; side: Side }
/** Next empty entry cell after `from`, in fixture order (home, then away), wrapping to the start; null when none is left. */
export function nextEditableCell(puzzle: Puzzle, snapshot: Snapshot, from: CellRef | null): CellRef | null {
  const cells = puzzle.matches.flatMap(match => (['home', 'away'] as const).map(side => ({ matchId: match.id, side })))
  const start = from ? cells.findIndex(cell => cell.matchId === from.matchId && cell.side === from.side) + 1 : 0
  for (let step = 0; step < cells.length; step++) {
    const cell = cells[(start + step) % cells.length]
    if (source(puzzle, snapshot, cell.matchId, cell.side) === 'entry' && (snapshot.inputs[cell.matchId]?.[cell.side] ?? null) === null) return cell
  }
  return null
}

export type AnalysisTeam = BoardAnalysis['analysis']['teams'][number]
export type AnalysisMetric = 'played' | 'won' | 'drawn' | 'lost' | 'goalsFor' | 'goalsAgainst' | 'points'
/** One Analyze table cell: the target, what is left after the entered scores, and how to draw it. */
export function analysisCell(team: AnalysisTeam, metric: AnalysisMetric) {
  const target = team.target[metric], remaining = team.remaining[metric], struck = team.entered[metric] !== 0
  const tone: 'none' | 'done' | 'over' = !struck ? 'none' : remaining === 0 ? 'done' : remaining < 0 ? 'over' : 'none'
  return { target, remaining, struck, tone }
}
/** Satisfiability for the board that was analyzed; null when the result belongs to another board. */
export function boardVerdict(analysis: { key: string; data: BoardAnalysis } | null, currentKey: string) {
  if (!analysis || analysis.key !== currentKey) return null
  return { status: analysis.data.analysis.satisfiability.status, issues: analysis.data.analysis.issues.map(issue => issue.message) }
}

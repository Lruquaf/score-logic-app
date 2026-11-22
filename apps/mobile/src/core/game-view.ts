import type { BoardAnalysis, Draft, Feedback, Puzzle, Scores, Side, Snapshot } from './types.ts'
import { source } from './puzzle.ts'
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

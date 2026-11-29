import type { PuzzleProgressState, ScoreInput } from '@/lib/contracts/progress'

type GivenMatch = { id: string; homeScore: number; awayScore: number }

/**
 * Client boards may be stale or edited. Given scores and hint reveals belong to
 * the server, so they always win over the submitted values.
 */
export function applyLockedInputs(
  inputs: Record<string, ScoreInput>,
  givens: GivenMatch[],
  saved: Pick<PuzzleProgressState, 'inputs' | 'revealedCells' | 'revealedMatchIds'> | null
): Record<string, ScoreInput> {
  const locked = { ...inputs }
  for (const match of givens) {
    locked[match.id] = { home: match.homeScore, away: match.awayScore }
  }
  for (const cell of saved?.revealedCells ?? []) {
    const value = saved?.inputs[cell.matchId]?.[cell.side]
    if (value === undefined || value === null) throw new Error('A revealed score is missing from the saved attempt.')
    locked[cell.matchId] = { ...(locked[cell.matchId] ?? { home: null, away: null }), [cell.side]: value }
  }
  for (const matchId of saved?.revealedMatchIds ?? []) {
    const score = saved?.inputs[matchId]
    if (score) locked[matchId] = { ...score }
  }
  return locked
}

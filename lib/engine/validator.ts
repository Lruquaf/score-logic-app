import type {
  ConstraintViolation,
  Match,
  MatchSolution,
  Standing
} from '@/lib/engine/types'
import {
  matchesExactSolution,
  type ScoreMap,
  type ScoreValue
} from '@/lib/engine/solver'
import { DEFAULT_MAX_GOALS_PER_MATCH, validatePartialSolution } from '@/lib/board/partialValidation'

// The pure partial validator lives in a client-safe module; the engine re-exports it.
export { validatePartialSolution }

export function validateCompleteSolution(
  standings: Standing[],
  matches: Match[],
  userInputs: ScoreMap,
  maxGoalsPerMatch = DEFAULT_MAX_GOALS_PER_MATCH
): { isCorrect: boolean; violations: ConstraintViolation[] } {
  if (userInputs.size !== matches.length) {
    return { isCorrect: false, violations: [] }
  }

  const violations = validatePartialSolution(standings, matches, userInputs, maxGoalsPerMatch)
  return { isCorrect: violations.length === 0, violations }
}

export function validateSolveAnySolution(
  standings: Standing[],
  matches: Match[],
  userInputs: ScoreMap,
  solutions: ReadonlyArray<ReadonlyMap<string, ScoreValue> | MatchSolution[]>,
  maxGoalsPerMatch = DEFAULT_MAX_GOALS_PER_MATCH
): { isCorrect: boolean; violations: ConstraintViolation[] } {
  const semanticValidation = validateCompleteSolution(
    standings,
    matches,
    userInputs,
    maxGoalsPerMatch
  )

  if (!semanticValidation.isCorrect) {
    return semanticValidation
  }

  return {
    isCorrect: solutions.some((solution) => matchesExactSolution(userInputs, solution)),
    violations: semanticValidation.violations
  }
}

export function toScoreMap(
  inputs: Record<string, ScoreValue>
): ScoreMap {
  return new Map(Object.entries(inputs))
}

export function validateExactSolution(
  userInputs: ReadonlyMap<string, ScoreValue>,
  solution: ReadonlyMap<string, ScoreValue>
) {
  return matchesExactSolution(userInputs, solution)
}

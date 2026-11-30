import type { Difficulty, MatchPublicDTO, MatchSolutionDTO, StandingDTO, TeamDTO } from '@/lib/contracts/puzzle'

export type Team = TeamDTO
export type Standing = StandingDTO
export type Match = MatchPublicDTO
export type MatchSolution = MatchSolutionDTO

export interface Puzzle {
  id: string
  difficulty: Difficulty
  teams: Team[]
  standings: Standing[]
  matches: Match[]
  inferenceSteps: number
}

export interface PuzzleSolution {
  matches: MatchSolution[]
}

export type { ConstraintViolation } from '@/lib/board/partialValidation'

export interface GeneratedPuzzle {
  standings: Standing[]
  matches: MatchSolution[]
  allSolutions: MatchSolution[][]
  isValid: boolean
  solutionCount: number
  difficultyScore: number
  inferenceSteps: number
}

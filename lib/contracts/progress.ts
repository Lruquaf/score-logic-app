export const HINT_TYPE_VALUES = ['reveal'] as const
export const PUZZLE_PROGRESS_STATUS_VALUES = ['IN_PROGRESS', 'COMPLETED', 'ABANDONED'] as const
export const MATCH_OUTCOME_VALUES = ['HOME_WIN', 'DRAW', 'AWAY_WIN'] as const

export type HintType = (typeof HINT_TYPE_VALUES)[number]
export type PuzzleProgressStatus = (typeof PUZZLE_PROGRESS_STATUS_VALUES)[number]
export type ScoreSide = 'home' | 'away'
export type MatchOutcome = (typeof MATCH_OUTCOME_VALUES)[number]
export type PuzzleAttemptKind = 'STANDARD' | 'REPLAY'
export type PuzzleAttemptStatus = 'ACTIVE' | 'SOLVED' | 'REVEALED' | 'ABANDONED'

export interface ScoreInput {
  home: number | null
  away: number | null
}

export interface MatchNote {
  home: string
  match: string
  away: string
}

export interface RevealedScoreCell {
  matchId: string
  side: ScoreSide
}

export interface PuzzleProgressState {
  puzzleId: string
  inputs: Record<string, ScoreInput>
  outcomes: Record<string, MatchOutcome | null>
  notes: Record<string, MatchNote>
  completedMatchIds: string[]
  revealedMatchIds: string[]
  revealedCells: RevealedScoreCell[]
  hintsUsed: number
  hintTypes: HintType[]
  answerRevealed: boolean
  answerRevealedAt: string | null
  elapsedTimeSec?: number
  startedAt: string | null
  updatedAt: string
  lastSubmittedAt: string | null
}

export interface PuzzleProgressEnvelope {
  puzzleId: string
  revision?: number
  status: PuzzleProgressStatus
  attempts: number
  hintsUsed: number
  hintTypes: HintType[]
  answerRevealed: boolean
  answerRevealedAt: string | null
  timeTakenSec: number | null
  completedAt: string | null
  currentState: PuzzleProgressState | null
  currentAttempt?: PuzzleAttemptSummary | null
  firstAttempt?: PuzzleAttemptSummary | null
  bestAttempt?: PuzzleAttemptSummary | null
  /** Highest stars of the player's solved attempts (0 = none yet). Contract 1.4. */
  bestStars?: number
}

export interface PuzzleAttemptSummary {
  id: string
  kind: PuzzleAttemptKind
  status: PuzzleAttemptStatus
  startedAt: string
  completedAt: string | null
  elapsedTimeSec: number
  hintsUsed: number
  hintTypes: HintType[]
  answerRevealedAt: string | null
  submissionCount: number
  /** stars-v1 result: 1-3 once solved, null otherwise. Contract 1.4. */
  stars?: number | null
  /** Present only for attempts that use server-measured active play time. */
  timingMode?: 'WALL' | 'ACTIVE'
  activeSince?: string | null
}

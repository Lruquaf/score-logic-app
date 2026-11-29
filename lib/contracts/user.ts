import type { CampaignPack, Difficulty } from '@/lib/contracts/puzzle'
import type { PuzzleProgressStatus } from '@/lib/contracts/progress'

export interface UserStatsSummary {
  totalSolved: number
  successfulAttempts: number
  totalAttempts: number
  firstTrySolves: number
  assistedSolves: number
  answerReveals: number
  perfectSolves: number
  totalTimeSec: number
  bestDurationSec: number | null
  solvedEasy: number
  solvedMedium: number
  solvedHard: number
  currentStreak: number
  bestStreak: number
  avgTimeSec: number | null
}

export interface UserProgressSummaryItem {
  puzzleId: string
  status: PuzzleProgressStatus
  attempts: number
  hintsUsed: number
  answerRevealed: boolean
  answerRevealedAt: string | null
  timeTakenSec: number | null
  completedAt: string | null
  updatedAt: string
  /** Contract 1.4: highest stars of the player's solved attempts, 0 when none. */
  bestStars?: number
  puzzle: {
    id: string
    contentKey: string
    mode: 'daily' | 'campaign'
    difficulty: Difficulty
    dailyDate: string | null
    campaignOrder: number | null
    campaignPack: CampaignPack | null
    campaignLevel: number | null
  }
}

export interface UserProgressSummary {
  totalStarted: number
  totalCompleted: number
  byStatus: Record<PuzzleProgressStatus, number>
  entries: UserProgressSummaryItem[]
  pageInfo: {
    limit: number
    hasMore: boolean
    nextCursor: string | null
  }
}

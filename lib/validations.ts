import { z } from 'zod'
import { MAX_ELAPSED_TIME_SEC } from '@/lib/contracts/time'

import { CAMPAIGN_PACK_VALUES, DIFFICULTY_VALUES, PUZZLE_MODE_VALUES } from '@/lib/contracts/puzzle'
import { HINT_TYPE_VALUES, MATCH_OUTCOME_VALUES, PUZZLE_PROGRESS_STATUS_VALUES } from '@/lib/contracts/progress'

export const puzzleIdSchema = z.string().cuid()
export const teamIdSchema = z.string().min(1)
export const matchIdSchema = z.string().min(1)
export const dateStringSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)

export const difficultySchema = z.enum(DIFFICULTY_VALUES)
export const campaignPackSchema = z.enum(CAMPAIGN_PACK_VALUES)
export const puzzleModeSchema = z.enum(PUZZLE_MODE_VALUES)
export const hintTypeSchema = z.enum(HINT_TYPE_VALUES)
export const matchOutcomeSchema = z.enum(MATCH_OUTCOME_VALUES)
export const puzzleProgressStatusSchema = z.enum(PUZZLE_PROGRESS_STATUS_VALUES)
const hintTypesSchema = z.array(z.string()).default([]).transform((values) =>
  values.flatMap((value) => {
    const result = hintTypeSchema.safeParse(value)
    return result.success ? [result.data] : []
  })
)

export const teamSchema = z.object({
  id: teamIdSchema,
  code: z.string().min(2).max(5),
  nameEn: z.string().min(1),
  nameTr: z.string().min(1).nullable().optional(),
  flagEmoji: z.string().min(1).nullable().optional(),
  continent: z.string().min(1).nullable().optional()
})

export const standingSchema = z.object({
  teamId: teamIdSchema,
  position: z.number().int().min(1),
  played: z.number().int().min(0),
  won: z.number().int().min(0),
  drawn: z.number().int().min(0),
  lost: z.number().int().min(0),
  goalsFor: z.number().int().min(0),
  goalsAgainst: z.number().int().min(0),
  goalDiff: z.number().int(),
  points: z.number().int().min(0)
})

export const matchPublicSchema = z.object({
  id: matchIdSchema,
  homeTeamId: teamIdSchema,
  awayTeamId: teamIdSchema
})

export const matchSolutionSchema = matchPublicSchema.extend({
  homeScore: z.number().int().min(0).max(20),
  awayScore: z.number().int().min(0).max(20)
})

export const puzzlePublicSchema = z.object({
  id: puzzleIdSchema,
  mode: puzzleModeSchema,
  difficulty: difficultySchema,
  effectiveDifficulty: difficultySchema,
  inferenceSteps: z.number().int().min(0),
  tableDifficultyScore: z.number().int().min(0).nullable().default(null),
  presentationDifficultyScore: z.number().int().min(0).nullable().default(null),
  effectiveDifficultyScore: z.number().int().min(1).nullable().default(null),
  solutionCount: z.number().int().min(1).nullable().default(null),
  teams: z.array(teamSchema).length(4),
  standings: z.array(standingSchema).length(4),
  matches: z.array(matchPublicSchema).length(6),
  initialRevealedMatches: z.array(matchSolutionSchema).max(6).default([]),
  dailyDate: dateStringSchema.nullable(),
  campaignOrder: z.number().int().min(1).nullable(),
  campaignPack: campaignPackSchema.nullable().default(null),
  campaignLevel: z.number().int().min(1).max(30).nullable().default(null)
})

export const puzzlePrivateSchema = puzzlePublicSchema.extend({
  solution: z.array(matchSolutionSchema).length(6),
  allSolutions: z.array(z.array(matchSolutionSchema).length(6)).min(1)
})

export const scoreInputSchema = z.object({
  home: z.number().int().min(0).max(20).nullable(),
  away: z.number().int().min(0).max(20).nullable()
})

export const matchNoteSchema = z.object({
  home: z.string().max(120),
  match: z.string().max(180),
  away: z.string().max(120)
})

export const revealedScoreCellSchema = z.object({
  matchId: matchIdSchema,
  side: z.enum(['home', 'away'])
})

export const puzzleProgressStateSchema = z.object({
  puzzleId: puzzleIdSchema,
  inputs: z.record(z.string(), scoreInputSchema),
  outcomes: z.record(z.string(), matchOutcomeSchema.nullable()).default({}),
  notes: z.record(z.string(), matchNoteSchema).default({}),
  completedMatchIds: z.array(matchIdSchema),
  revealedMatchIds: z.array(matchIdSchema).default([]),
  revealedCells: z.array(revealedScoreCellSchema).default([]),
  hintsUsed: z.number().int().min(0),
  hintTypes: hintTypesSchema,
  answerRevealed: z.boolean().default(false),
  answerRevealedAt: z.string().datetime().nullable().default(null),
  elapsedTimeSec: z.number().int().min(0).max(MAX_ELAPSED_TIME_SEC).default(0),
  startedAt: z.string().datetime().nullable(),
  updatedAt: z.string().datetime(),
  lastSubmittedAt: z.string().datetime().nullable()
})

export const puzzleProgressEnvelopeSchema = z.object({
  puzzleId: puzzleIdSchema,
  revision: z.number().int().min(0).max(MAX_ELAPSED_TIME_SEC).default(0),
  status: puzzleProgressStatusSchema,
  attempts: z.number().int().min(0),
  hintsUsed: z.number().int().min(0),
  hintTypes: hintTypesSchema,
  answerRevealed: z.boolean().default(false),
  answerRevealedAt: z.string().datetime().nullable().default(null),
  timeTakenSec: z.number().int().min(0).max(MAX_ELAPSED_TIME_SEC).nullable(),
  completedAt: z.string().datetime().nullable(),
  currentState: puzzleProgressStateSchema.nullable(),
  currentAttempt: z.lazy(() => puzzleAttemptSummarySchema).nullable().optional(),
  firstAttempt: z.lazy(() => puzzleAttemptSummarySchema).nullable().optional(),
  bestAttempt: z.lazy(() => puzzleAttemptSummarySchema).nullable().optional(),
  // Contract 1.4 (packages/contracts keeps the public twin): best stars of the player's solved attempts.
  bestStars: z.number().int().min(0).max(3).optional()
})

export const saveProgressSchema = z.object({
  attemptId: z.string().uuid(),
  progress: puzzleProgressStateSchema
})

export const puzzleAttemptSummarySchema = z.object({
  id: z.string().uuid(),
  kind: z.enum(['STANDARD', 'REPLAY']),
  status: z.enum(['ACTIVE', 'SOLVED', 'REVEALED', 'ABANDONED']),
  startedAt: z.string().datetime(),
  completedAt: z.string().datetime().nullable(),
  elapsedTimeSec: z.number().int().min(0).max(MAX_ELAPSED_TIME_SEC),
  hintsUsed: z.number().int().min(0),
  hintTypes: hintTypesSchema,
  answerRevealedAt: z.string().datetime().nullable(),
  submissionCount: z.number().int().min(0),
  timingMode: z.enum(['WALL', 'ACTIVE']).optional(),
  activeSince: z.string().datetime().nullable().optional(),
  // Contract 1.4: stars-v1 result, 1-3 once solved, null otherwise.
  stars: z.number().int().min(1).max(3).nullable().optional()
})

export const startPuzzleAttemptSchema = z.object({
  kind: z.enum(['STANDARD', 'REPLAY']),
  forceNew: z.boolean().default(false)
})

const submitScoreInputSchema = z.object({
  home: z.number().int().min(0).max(20).nullable(),
  away: z.number().int().min(0).max(20).nullable()
})

export const submitPuzzleSchema = z.object({
  attemptId: z.string().uuid(),
  inputs: z.record(z.string(), submitScoreInputSchema).default({}),
  outcomes: z.record(z.string(), matchOutcomeSchema).default({}),
  notes: z.record(z.string(), matchNoteSchema).default({}),
  timeTakenSec: z.number().int().min(0).max(MAX_ELAPSED_TIME_SEC),
  completedMatchIds: z.array(matchIdSchema).default([]),
  revealedMatchIds: z.array(matchIdSchema).default([]),
  revealedCells: z.array(revealedScoreCellSchema).default([]),
  hintsUsed: z.number().int().min(0).max(100).default(0),
  hintTypes: hintTypesSchema,
  isReplay: z.boolean().default(false)
})

export const idempotencyKeySchema = z
  .string()
  .min(16)
  .max(128)
  .regex(
    /^[A-Za-z0-9._:-]+$/,
    'Idempotency key may contain only letters, numbers, dot, underscore, colon, and hyphen.'
  )

export const hintRequestSchema = z.object({
  attemptId: z.string().uuid(),
  requestId: z.string().uuid().optional(),
  expectedHintCount: z.number().int().min(0).optional(),
  hintType: hintTypeSchema,
  currentInputs: z.record(z.string(), scoreInputSchema).default({}),
  currentOutcomes: z.record(z.string(), matchOutcomeSchema.nullable()).default({}),
  notes: z.record(z.string(), matchNoteSchema).default({}),
  completedMatchIds: z.array(matchIdSchema).default([]),
  revealedMatchIds: z.array(matchIdSchema).default([]),
  revealedCells: z.array(revealedScoreCellSchema).default([]),
  hintsUsed: z.number().int().min(0).max(100).default(0),
  hintTypes: hintTypesSchema,
  answerRevealed: z.boolean().default(false),
  answerRevealedAt: z.string().datetime().nullable().default(null),
  isReplay: z.boolean().default(false)
})

export const analyzeBoardRequestSchema = z.object({
  inputs: z
    .record(z.string(), scoreInputSchema)
    .refine((inputs) => Object.keys(inputs).length <= 6, {
      message: 'Board analysis accepts at most six match entries.'
    })
    .default({})
})

export const answerRevealSchema = z.object({
  attemptId: z.string().uuid(),
  elapsedTimeSec: z.number().int().min(0).max(MAX_ELAPSED_TIME_SEC).optional(),
  currentInputs: z.record(z.string(), scoreInputSchema).default({}),
  currentOutcomes: z.record(z.string(), matchOutcomeSchema.nullable()).default({}),
  notes: z.record(z.string(), matchNoteSchema).default({}),
  hintsUsed: z.number().int().min(0).max(100).default(0),
  hintTypes: hintTypesSchema,
  isReplay: z.boolean().default(false)
})

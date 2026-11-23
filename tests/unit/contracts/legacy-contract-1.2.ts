import { z } from 'zod'

import {
  elapsedTimeSchema, hintTypesSchema, isoDateTimeSchema, puzzleCommandResultSchema, puzzleDataSchema,
  puzzleMutationResultSchema, puzzleProgressEnvelopeSchema
} from '@/packages/contracts/src'

// The attempt summary exactly as shipped in contract 1.2.0 (origin/main before
// active play time). Installed native apps parse every response with it.
export const legacyAttemptSummarySchema = z.object({
  id: z.string().uuid(), kind: z.enum(['STANDARD', 'REPLAY']),
  status: z.enum(['ACTIVE', 'SOLVED', 'REVEALED', 'ABANDONED']),
  startedAt: isoDateTimeSchema, completedAt: isoDateTimeSchema.nullable(),
  elapsedTimeSec: elapsedTimeSchema, hintsUsed: z.number().int().min(0), hintTypes: hintTypesSchema,
  answerRevealedAt: isoDateTimeSchema.nullable(), submissionCount: z.number().int().min(0)
}).strict()

export const legacyProgressEnvelopeSchema = puzzleProgressEnvelopeSchema.extend({
  currentAttempt: legacyAttemptSummarySchema.nullable().optional(),
  firstAttempt: legacyAttemptSummarySchema.nullable().optional(),
  bestAttempt: legacyAttemptSummarySchema.nullable().optional()
}).strict()

export const legacyPuzzleDataSchema = puzzleDataSchema.extend({ progress: legacyProgressEnvelopeSchema.nullable() })

export const legacyCommandResultSchema = puzzleCommandResultSchema.extend({
  result: puzzleMutationResultSchema.extend({
    progress: legacyProgressEnvelopeSchema, attempt: legacyAttemptSummarySchema.optional()
  }).strict()
}).strict()

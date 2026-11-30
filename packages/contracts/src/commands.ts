import { z } from 'zod'

import { commandIdSchema, elapsedTimeSchema, identifierSchema, revisionSchema, successEnvelopeSchema } from './common'
import {
  ATTEMPT_KIND_VALUES, hintTypeRequestSchema, hintTypeSchema, hintTypesSchema, inputsRequestSchema,
  matchNoteSchema, matchOutcomeSchema, matchRevealedSchema, notesRequestSchema, outcomesSchema,
  puzzleAttemptSummarySchema, puzzleProgressEnvelopeSchema, puzzleProgressStateRequestSchema,
  revealedScoreCellRequestSchema, revealedScoreCellSchema, submitFeedbackSchema
} from './game'

const attemptIdSchema = z.string().uuid()
// Request side. Echoed hint types may come from a newer server, so they stay open;
// the hint type the client chooses (`hintType`) stays closed.
const assistanceSnapshot = {
  notes: notesRequestSchema.default({}), hintsUsed: z.number().int().min(0).max(100).default(0),
  hintTypes: hintTypesSchema.default([]), isReplay: z.boolean().default(false)
}
export const attemptPayloadSchema = z.strictObject({
  kind: z.enum(ATTEMPT_KIND_VALUES), forceNew: z.boolean().default(false)
})
export const progressPayloadSchema = z.strictObject({ attemptId: attemptIdSchema, progress: puzzleProgressStateRequestSchema })
export const hintPayloadSchema = z.strictObject({
  attemptId: attemptIdSchema, requestId: commandIdSchema.optional(), expectedHintCount: z.number().int().min(0),
  hintType: hintTypeRequestSchema, currentInputs: inputsRequestSchema.default({}), currentOutcomes: outcomesSchema.default({}),
  ...assistanceSnapshot,
  completedMatchIds: z.array(identifierSchema).max(6).default([]),
  revealedMatchIds: z.array(identifierSchema).max(6).default([]),
  revealedCells: z.array(revealedScoreCellRequestSchema).max(12).default([]),
  answerRevealed: z.boolean().default(false), answerRevealedAt: z.string().datetime().nullable().default(null)
})
export const submitPayloadSchema = z.strictObject({
  attemptId: attemptIdSchema, inputs: inputsRequestSchema.default({}),
  outcomes: z.record(z.string(), matchOutcomeSchema).default({}), ...assistanceSnapshot,
  timeTakenSec: elapsedTimeSchema, completedMatchIds: z.array(identifierSchema).max(6).default([]),
  revealedMatchIds: z.array(identifierSchema).max(6).default([]),
  revealedCells: z.array(revealedScoreCellRequestSchema).max(12).default([])
})
export const revealPayloadSchema = z.strictObject({
  attemptId: attemptIdSchema, elapsedTimeSec: elapsedTimeSchema.optional(),
  currentInputs: inputsRequestSchema.default({}), currentOutcomes: outcomesSchema.default({}), ...assistanceSnapshot
})
// Active play time: the server measures it; the client only says the game
// screen opened/stayed open (resume, also the 60 s heartbeat) or closed (pause).
// No client time is accepted. baseRevision is required for envelope uniformity
// but is not checked or consumed: timing never changes the board revision.
export const attemptTimingPayloadSchema = z.strictObject({ attemptId: attemptIdSchema })
export const commandBaseSchema = z.object({ commandId: commandIdSchema, baseRevision: revisionSchema })
export const puzzleCommandSchema = z.discriminatedUnion('type', [
  commandBaseSchema.extend({ type: z.literal('attempt'), payload: attemptPayloadSchema }).strict(),
  commandBaseSchema.extend({ type: z.literal('progress'), payload: progressPayloadSchema }).strict(),
  commandBaseSchema.extend({ type: z.literal('hint'), payload: hintPayloadSchema }).strict(),
  commandBaseSchema.extend({ type: z.literal('submit'), payload: submitPayloadSchema }).strict(),
  commandBaseSchema.extend({ type: z.literal('reveal'), payload: revealPayloadSchema }).strict(),
  commandBaseSchema.extend({ type: z.literal('resume'), payload: attemptTimingPayloadSchema }).strict(),
  commandBaseSchema.extend({ type: z.literal('pause'), payload: attemptTimingPayloadSchema }).strict()
])
export const hintResultSchema = z.object({
  type: hintTypeSchema, message: z.string(), targetMatchId: identifierSchema.optional(),
  revealedCell: revealedScoreCellSchema.optional(), revealedScore: z.number().int().min(0).max(20).optional(),
  revealedOutcome: matchOutcomeSchema.optional()
})
export const hintProgressPatchSchema = z.object({
  hintsUsed: z.number().int().min(0), hintTypes: hintTypesSchema,
  revealedMatchIds: z.array(identifierSchema).optional(), revealedCells: z.array(revealedScoreCellSchema).optional(),
  revealedInputs: z.record(z.string(), z.object({ home: z.number().int().min(0).max(20).optional(), away: z.number().int().min(0).max(20).optional() })).optional(),
  revealedOutcomes: z.record(z.string(), matchOutcomeSchema).optional()
})
export const revealAnswerDataSchema = z.object({
  solution: z.array(matchRevealedSchema).length(6), allSolutions: z.array(z.array(matchRevealedSchema).length(6)),
  outcomes: z.record(z.string(), matchOutcomeSchema), solutionCount: z.number().int().min(1),
  totalSolutionCount: z.number().int().min(1).optional(), compatibleSolutionCount: z.number().int().min(0).optional()
})
// Mutations always return canonical progress. A hint patch alone cannot settle a
// durable command, because another device may have changed the attempt.
export const puzzleMutationResultSchema = z.object({
  progress: puzzleProgressEnvelopeSchema,
  attempt: puzzleAttemptSummarySchema.optional(),
  hint: hintResultSchema.optional(), progressPatch: hintProgressPatchSchema.optional(),
  isCorrect: z.boolean().optional(), isFirstCompletion: z.boolean().optional(),
  idempotencyReplayed: z.boolean().optional(),
  violations: z.array(submitFeedbackSchema.shape.violations.element).optional(),
  feedback: submitFeedbackSchema.optional(), answer: revealAnswerDataSchema.optional()
})
export const puzzleCommandResultSchema = z.object({
  commandId: commandIdSchema, revision: revisionSchema, result: puzzleMutationResultSchema
})
export const puzzleCommandResponseSchema = successEnvelopeSchema(puzzleCommandResultSchema)
export const puzzleCommandReceiptResponseSchema = puzzleCommandResponseSchema

// 409 CONFLICT `error.details` for puzzle commands, keyed by `reason`. Unknown
// future reasons parse through the open fallback; branch with `isKnown`.
export const PUZZLE_CONFLICT_REASON_VALUES = [
  'REVISION_REQUIRED', 'REVISION_CONFLICT', 'COMMAND_ID_REUSE', 'HINT_STATE_CHANGED',
  'ATTEMPT_NOT_FOUND', 'ATTEMPT_TERMINAL', 'IDEMPOTENCY_KEY_REUSE', 'STALE_PROGRESS'
] as const
const knownConflictDetailsSchema = z.discriminatedUnion('reason', [
  z.object({
    reason: z.enum(['REVISION_REQUIRED', 'REVISION_CONFLICT']),
    expectedRevision: revisionSchema.nullable(), actualRevision: revisionSchema,
    progress: puzzleProgressEnvelopeSchema.nullable()
  }),
  z.object({ reason: z.literal('HINT_STATE_CHANGED'), actualHintCount: z.number().int().min(0) }),
  z.object({ reason: z.enum(['COMMAND_ID_REUSE', 'ATTEMPT_NOT_FOUND', 'ATTEMPT_TERMINAL', 'IDEMPOTENCY_KEY_REUSE', 'STALE_PROGRESS']) })
])
export const conflictDetailsSchema = z.union([
  knownConflictDetailsSchema,
  z.object({ reason: z.string().min(1).max(64) })
])
export type ConflictDetails = z.infer<typeof conflictDetailsSchema>

export type PuzzleCommand = z.infer<typeof puzzleCommandSchema>
export type PuzzleCommandResult = z.infer<typeof puzzleCommandResultSchema>
export type PuzzleMutationResult = z.infer<typeof puzzleMutationResultSchema>

// Export this type through the public package instead of a backend engine import.
export type MatchNote = z.infer<typeof matchNoteSchema>

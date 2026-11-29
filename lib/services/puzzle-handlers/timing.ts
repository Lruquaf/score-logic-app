import { withPuzzleRequest, runPuzzleMutation, puzzleMutationErrorResponse } from '@/lib/services/puzzle-mutations'
import type { NextRequest } from 'next/server'
import { ZodError } from 'zod'

import { errorResponse, jsonResponse } from '@/lib/api/http'
import { getOptionalRequestUser } from '@/lib/auth/anonymous'
import {
  attemptTimingTransition,
  mapPuzzleAttemptSummary,
  puzzleAttemptSummarySelect,
  type AttemptTimingAction
} from '@/lib/db/mappers/attempt'
import { acquireAttemptLock, AttemptUnavailableError, getOwnedAttempt } from '@/lib/db/queries/attempts'
import { captureServerError } from '@/lib/observability/server'
import { applyRateLimitHeaders, enforceRateLimit, RATE_LIMIT_RULES } from '@/lib/security/rate-limit'
import { puzzleIdSchema } from '@/lib/validations'
import { attemptTimingPayloadSchema } from '@/packages/contracts/src'

// Native-only attempt timing. Reached through the v1 command dispatcher, which
// owns command-UUID idempotency. The server clock is the only time source.
function timingHandler(action: AttemptTimingAction) {
  return withPuzzleRequest(async (request: NextRequest, context: { params: Promise<{ id: string }> }) => {
    try {
      // Heartbeats arrive about once a minute per open game; the attempt limiter
      // (60/min per native user) leaves room for pause/resume around them.
      const rateLimit = await enforceRateLimit(request, { rule: RATE_LIMIT_RULES.attempt })
      if (rateLimit.response) return rateLimit.response

      const puzzleId = puzzleIdSchema.parse((await context.params).id)
      const body = attemptTimingPayloadSchema.parse(await request.json())
      const { userId } = await getOptionalRequestUser(request)
      if (!userId) return errorResponse(401, 'UNAUTHORIZED', 'A session is required.')

      const attempt = await runPuzzleMutation(userId, puzzleId, async (tx) => {
        await acquireAttemptLock(userId, puzzleId, tx)
        const current = await getOwnedAttempt({ attemptId: body.attemptId, userId, puzzleId }, tx)
        const now = new Date()
        const updated = await tx.puzzleAttempt.update({
          where: { id: current.id },
          data: attemptTimingTransition(current, action, now),
          select: puzzleAttemptSummarySelect
        })
        return mapPuzzleAttemptSummary(updated, now)
      }, { preserveRevision: true })

      return applyRateLimitHeaders(jsonResponse({ attempt }), rateLimit.result)
    } catch (error) {
      const mutationError = puzzleMutationErrorResponse(error)
      if (mutationError) return mutationError
      if (error instanceof AttemptUnavailableError) {
        return errorResponse(409, 'CONFLICT', error.message, { reason: error.code })
      }
      if (error instanceof ZodError) {
        return errorResponse(400, 'BAD_REQUEST', 'Invalid attempt timing request.', { issues: error.flatten() })
      }
      captureServerError(error, `native puzzle ${action}`)
      return errorResponse(500, 'INTERNAL_ERROR', 'Unexpected server error.')
    }
  })
}

export const resume = timingHandler('resume')
export const pause = timingHandler('pause')

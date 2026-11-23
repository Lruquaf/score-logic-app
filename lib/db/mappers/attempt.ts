import { AttemptStatus, AttemptTimingMode, type Prisma } from '@prisma/client'
import { normalizeElapsedTimeSec } from '@/lib/contracts/time'
import type { HintType, PuzzleAttemptSummary } from '@/lib/contracts/progress'

/** A running ACTIVE segment stops counting this long after the last activity. */
export const ACTIVE_IDLE_CAP_SEC = 300

export const puzzleAttemptSummarySelect = {
  id: true,
  kind: true,
  status: true,
  startedAt: true,
  lastEventAt: true,
  completedAt: true,
  elapsedTimeSec: true,
  timingMode: true,
  activeSince: true,
  hintsUsed: true,
  hintTypes: true,
  answerRevealedAt: true,
  submissionCount: true
} satisfies Prisma.PuzzleAttemptSelect

type AttemptSummaryRecord = Prisma.PuzzleAttemptGetPayload<{
  select: typeof puzzleAttemptSummarySelect
}>

export type AttemptTimingRecord = Pick<
  AttemptSummaryRecord,
  'startedAt' | 'lastEventAt' | 'elapsedTimeSec' | 'status' | 'timingMode' | 'activeSince'
>
export type AttemptTimingAction = 'resume' | 'pause'

function mapHintTypes(values: string[]): HintType[] {
  return values.filter((value): value is HintType => value === 'reveal')
}

/** End of the running segment, or null when the attempt is not running. */
function runningSegmentEnd(attempt: AttemptTimingRecord, now: Date) {
  if (attempt.status !== AttemptStatus.ACTIVE || attempt.timingMode !== AttemptTimingMode.ACTIVE || !attempt.activeSince) {
    return null
  }
  return Math.min(now.getTime(), attempt.lastEventAt.getTime() + ACTIVE_IDLE_CAP_SEC * 1000)
}

export function mapPuzzleAttemptSummary(
  record: AttemptSummaryRecord,
  now: Date = new Date()
): PuzzleAttemptSummary {
  const segmentEnd = runningSegmentEnd(record, now)
  return {
    id: record.id,
    kind: record.kind,
    status: record.status,
    startedAt: record.startedAt.toISOString(),
    completedAt: record.completedAt?.toISOString() ?? null,
    elapsedTimeSec: authoritativeElapsedTimeSec(record, now),
    hintsUsed: record.hintsUsed,
    hintTypes: mapHintTypes(record.hintTypes),
    answerRevealedAt: record.answerRevealedAt?.toISOString() ?? null,
    submissionCount: record.submissionCount,
    // Installed native clients parse attempts strictly and never opt in, so the
    // timing fields appear only after a client switched the attempt to ACTIVE.
    ...(record.timingMode === AttemptTimingMode.ACTIVE
      ? {
          timingMode: 'ACTIVE' as const,
          activeSince: segmentEnd !== null && segmentEnd >= now.getTime()
            ? record.activeSince!.toISOString()
            : null
        }
      : {})
  }
}

export function authoritativeElapsedTimeSec(
  attempt: AttemptTimingRecord,
  now: Date = new Date()
) {
  if (attempt.status !== AttemptStatus.ACTIVE) {
    return normalizeElapsedTimeSec(attempt.elapsedTimeSec)
  }

  if (attempt.timingMode === AttemptTimingMode.ACTIVE) {
    const segmentEnd = runningSegmentEnd(attempt, now)
    const runningSec = segmentEnd === null
      ? 0
      : Math.max(0, Math.floor((segmentEnd - attempt.activeSince!.getTime()) / 1000))
    return normalizeElapsedTimeSec(attempt.elapsedTimeSec + runningSec)
  }

  return normalizeElapsedTimeSec(
    Math.max(
      attempt.elapsedTimeSec,
      Math.floor((now.getTime() - attempt.startedAt.getTime()) / 1000)
    )
  )
}

/**
 * Any command that touches an active attempt (progress, hint, wrong submit)
 * stores `elapsedTimeSec = authoritativeElapsedTimeSec(attempt, now)` and
 * `lastEventAt = now`. A running ACTIVE segment is thereby banked, so it must
 * restart at `now`: an idle gap past the cap is never counted later. A paused
 * attempt stays paused. Terminal transitions instead store `activeSince: null`.
 */
export function activeSegmentAfterActivity(attempt: AttemptTimingRecord, now: Date): { activeSince?: Date } {
  return runningSegmentEnd(attempt, now) === null ? {} : { activeSince: now }
}

/** Timing write for the native `resume` / `pause` commands. Never uses client time. */
export function attemptTimingTransition(attempt: AttemptTimingRecord, action: AttemptTimingAction, now: Date) {
  if (action === 'resume') {
    const elapsedTimeSec = authoritativeElapsedTimeSec(attempt, now)
    return attempt.timingMode === AttemptTimingMode.WALL
      ? { timingMode: AttemptTimingMode.ACTIVE, elapsedTimeSec, activeSince: now, lastEventAt: now }
      : { elapsedTimeSec, activeSince: now, lastEventAt: now }
  }
  return runningSegmentEnd(attempt, now) === null
    ? { lastEventAt: now }
    : { elapsedTimeSec: authoritativeElapsedTimeSec(attempt, now), activeSince: null, lastEventAt: now }
}

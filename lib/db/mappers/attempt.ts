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
  submissionCount: true,
  stars: true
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
    // stars-v1 result; contract 1.4 field, stripped for older clients (lib/api/v1.ts).
    stars: record.stars,
    // Present only for ACTIVE timing. The v1 layer strips them again for clients
    // that do not declare contract 1.3 (lib/api/v1.ts), because installed apps
    // parse attempts strictly.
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
 * Banks a running segment. Whole seconds move into elapsedTimeSec; when the
 * segment was not capped, the sub-second remainder stays in the restarted
 * segment (activeSince moves forward by exactly the banked seconds), so frequent
 * heartbeats and saves never undercount. A capped segment restarts at `now`.
 */
function bankRunningSegment(attempt: AttemptTimingRecord, now: Date) {
  const segmentEnd = runningSegmentEnd(attempt, now)
  if (segmentEnd === null) return null
  const since = attempt.activeSince!.getTime()
  const runningSec = Math.max(0, Math.floor((segmentEnd - since) / 1000))
  return {
    elapsedTimeSec: normalizeElapsedTimeSec(attempt.elapsedTimeSec + runningSec),
    activeSince: segmentEnd < now.getTime() ? now : new Date(since + runningSec * 1000)
  }
}

/**
 * Timing write for board activity on an active attempt (progress, hint, wrong
 * submit). The caller also stores `lastEventAt = now`.
 * - WALL: the authoritative wall time.
 * - ACTIVE running: banks and restarts the segment (no double counting).
 * - ACTIVE paused: a move proves the player is playing even without a resume
 *   (web client, lost or rate-limited resume), so the gap since the last
 *   activity counts up to the idle cap. The attempt stays paused.
 */
export function attemptActivityTiming(attempt: AttemptTimingRecord, now: Date): { elapsedTimeSec: number; activeSince?: Date } {
  if (attempt.status !== AttemptStatus.ACTIVE || attempt.timingMode !== AttemptTimingMode.ACTIVE) {
    return { elapsedTimeSec: authoritativeElapsedTimeSec(attempt, now) }
  }
  const running = bankRunningSegment(attempt, now)
  if (running) return running
  const gapMs = Math.min(Math.max(0, now.getTime() - attempt.lastEventAt.getTime()), ACTIVE_IDLE_CAP_SEC * 1000)
  return { elapsedTimeSec: normalizeElapsedTimeSec(attempt.elapsedTimeSec + Math.floor(gapMs / 1000)) }
}

/** Timing write when board activity finishes the attempt (solve, reveal). */
export function attemptFinishTiming(attempt: AttemptTimingRecord, now: Date) {
  return { elapsedTimeSec: attemptActivityTiming(attempt, now).elapsedTimeSec, activeSince: null }
}

/** Timing write for the native `resume` / `pause` commands. Never uses client time. */
export function attemptTimingTransition(attempt: AttemptTimingRecord, action: AttemptTimingAction, now: Date) {
  const running = bankRunningSegment(attempt, now)
  if (action === 'resume') {
    if (running) return { ...running, lastEventAt: now }
    const elapsedTimeSec = authoritativeElapsedTimeSec(attempt, now)
    return attempt.timingMode === AttemptTimingMode.WALL
      ? { timingMode: AttemptTimingMode.ACTIVE, elapsedTimeSec, activeSince: now, lastEventAt: now }
      : { elapsedTimeSec, activeSince: now, lastEventAt: now }
  }
  // Pausing a paused or WALL attempt writes nothing: touching lastEventAt would
  // wipe the paused-move credit a later board move is owed.
  return running
    ? { elapsedTimeSec: running.elapsedTimeSec, activeSince: null, lastEventAt: now }
    : {}
}

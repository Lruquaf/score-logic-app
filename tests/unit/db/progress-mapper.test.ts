import type { UserPuzzleProgressRecord } from '@/lib/db/mappers/progress'
import { mapProgressStateFromJson, mapUserPuzzleProgressRecord } from '@/lib/db/mappers/progress'
import { sampleProgressEnvelope, sampleProgressState } from '@/lib/fixtures/samplePuzzle'

function asProgressJson<T>(value: T): UserPuzzleProgressRecord['currentState'] {
  return value as unknown as UserPuzzleProgressRecord['currentState']
}

function buildProgressRecord(overrides: Partial<UserPuzzleProgressRecord> = {}): UserPuzzleProgressRecord {
  return {
    puzzleId: sampleProgressEnvelope.puzzleId,
    status: sampleProgressEnvelope.status,
    attempts: sampleProgressEnvelope.attempts,
    hintsUsed: sampleProgressEnvelope.hintsUsed,
    hintTypes: sampleProgressEnvelope.hintTypes,
    answerRevealed: sampleProgressEnvelope.answerRevealed,
    answerRevealedAt: sampleProgressEnvelope.answerRevealedAt
      ? new Date(sampleProgressEnvelope.answerRevealedAt)
      : null,
    timeTakenSec: sampleProgressEnvelope.timeTakenSec,
    completedAt: sampleProgressEnvelope.completedAt
      ? new Date(sampleProgressEnvelope.completedAt)
      : null,
    currentState: asProgressJson(sampleProgressState),
    ...overrides
  }
}

describe('progress mapper', () => {
  it('keeps bestStars and attempt stars through the envelope schema', () => {
    const attempt = {
      id: '00000000-0000-4000-8000-0000000000a1', kind: 'REPLAY' as const, status: 'SOLVED' as const,
      startedAt: new Date('2026-11-29T10:00:00.000Z'), lastEventAt: new Date('2026-11-29T10:02:00.000Z'),
      completedAt: new Date('2026-11-29T10:02:00.000Z'), elapsedTimeSec: 120, timingMode: 'WALL' as const, activeSince: null,
      hintsUsed: 3, hintTypes: ['reveal'], answerRevealedAt: null, submissionCount: 1, stars: 1
    }
    const envelope = mapUserPuzzleProgressRecord(buildProgressRecord({ bestStars: 3, currentAttempt: attempt }))
    expect(envelope.bestStars).toBe(3)
    expect(envelope.currentAttempt?.stars).toBe(1)
  })

  it('maps a progress record to an envelope', () => {
    const envelope = mapUserPuzzleProgressRecord(buildProgressRecord())

    expect(envelope).toEqual(sampleProgressEnvelope)
  })

  it('drops malformed currentState safely', () => {
    const result = mapProgressStateFromJson(sampleProgressEnvelope.puzzleId, {
      puzzleId: 'different-id'
    })

    expect(result).toBeNull()
  })
})

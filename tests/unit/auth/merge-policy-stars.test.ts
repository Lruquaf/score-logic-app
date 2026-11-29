import { describe, expect, it } from 'vitest'

import { deriveMergedProgressSnapshot, type MergeAttemptRecord } from '@/lib/auth/mergePolicy'

const at = (minute: number) => new Date(Date.UTC(2026, 10, 29, 12, minute))
function attempt(id: string, overrides: Partial<MergeAttemptRecord>): MergeAttemptRecord {
  return {
    id, kind: 'STANDARD', status: 'SOLVED', startedAt: at(0), lastEventAt: at(1), completedAt: at(1),
    elapsedTimeSec: 120, hintsUsed: 0, hintTypes: [], answerRevealedAt: null, submissionCount: 1,
    currentState: null, stars: null, ...overrides
  }
}

describe('merged progress stars', () => {
  it('keeps the highest stars of the merged solved attempts, even when a faster attempt has fewer', () => {
    const snapshot = deriveMergedProgressSnapshot({
      attempts: [
        attempt('guest-slow', { elapsedTimeSec: 200, stars: 3, lastEventAt: at(2) }),
        attempt('account-fast', { elapsedTimeSec: 90, hintsUsed: 3, stars: 1, lastEventAt: at(3) })
      ],
      completion: null,
      fallbacks: []
    })
    expect(snapshot?.bestAttemptId).toBe('account-fast')
    expect(snapshot?.bestStars).toBe(3)
  })

  it('is zero when nothing was solved', () => {
    const snapshot = deriveMergedProgressSnapshot({
      attempts: [attempt('active', { status: 'ACTIVE', completedAt: null })],
      completion: null,
      fallbacks: []
    })
    expect(snapshot?.bestStars).toBe(0)
  })
})

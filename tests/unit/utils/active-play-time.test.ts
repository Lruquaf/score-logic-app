import {
  ACTIVE_IDLE_CAP_SEC,
  attemptActivityTiming,
  attemptFinishTiming,
  attemptTimingTransition,
  authoritativeElapsedTimeSec,
  mapPuzzleAttemptSummary,
  type AttemptTimingRecord
} from '@/lib/db/mappers/attempt'
import { puzzleAttemptSummarySchema as publicAttemptSchema } from '@/packages/contracts/src'

const now = new Date('2026-11-23T12:00:00.000Z')
const ago = (seconds: number) => new Date(now.getTime() - seconds * 1000)
const base = {
  id: '00000000-0000-4000-8000-000000000001', kind: 'STANDARD' as const, status: 'ACTIVE' as const,
  startedAt: ago(3600), completedAt: null, lastEventAt: ago(3600),
  elapsedTimeSec: 0, hintsUsed: 0, hintTypes: [], answerRevealedAt: null, submissionCount: 0,
  timingMode: 'WALL' as const, activeSince: null as Date | null, stars: null as number | null
}
const active = (elapsedTimeSec: number, activeSince: Date | null, lastEventAt: Date) => ({
  ...base, timingMode: 'ACTIVE' as const, elapsedTimeSec, activeSince, lastEventAt
})

describe('authoritative elapsed time', () => {
  it('keeps WALL attempts on wall-clock time from the attempt start', () => {
    expect(authoritativeElapsedTimeSec(base, now)).toBe(3600)
    expect(authoritativeElapsedTimeSec({ ...base, elapsedTimeSec: 4000 }, now)).toBe(4000)
  })

  it('adds a running ACTIVE segment to the banked seconds', () => {
    expect(authoritativeElapsedTimeSec(active(100, ago(30), ago(10)), now)).toBe(130)
  })

  it('counts nothing for a paused ACTIVE attempt, however long it stays open', () => {
    expect(authoritativeElapsedTimeSec(active(100, null, ago(36_000)), now)).toBe(100)
  })

  it('stops a running segment five minutes after the last activity', () => {
    expect(ACTIVE_IDLE_CAP_SEC).toBe(300)
    // Running since 2 h ago, last heartbeat 1 h ago: counts until lastEvent + 300 s.
    expect(authoritativeElapsedTimeSec(active(100, ago(7200), ago(3600)), now)).toBe(100 + 3600 + 300)
  })

  it('returns the stored value for finished attempts', () => {
    expect(authoritativeElapsedTimeSec({ ...active(42, ago(30), ago(10)), status: 'SOLVED' as const }, now)).toBe(42)
    expect(authoritativeElapsedTimeSec({ ...base, status: 'ABANDONED' as const, elapsedTimeSec: 7 }, now)).toBe(7)
  })
})

describe('timing transitions', () => {
  it('switches a WALL attempt to ACTIVE on resume and banks its wall time', () => {
    expect(attemptTimingTransition(base, 'resume', now)).toEqual({
      timingMode: 'ACTIVE', elapsedTimeSec: 3600, activeSince: now, lastEventAt: now
    })
  })

  it('restarts a paused ACTIVE attempt without adding the paused gap', () => {
    expect(attemptTimingTransition(active(100, null, ago(36_000)), 'resume', now)).toEqual({
      elapsedTimeSec: 100, activeSince: now, lastEventAt: now
    })
  })

  it('treats resume on a running attempt as a heartbeat that extends the idle cap', () => {
    const heartbeat = attemptTimingTransition(active(100, ago(60), ago(60)), 'resume', now)
    expect(heartbeat).toEqual({ elapsedTimeSec: 160, activeSince: now, lastEventAt: now })
    const next = { ...active(100, null, now), ...heartbeat }
    // 400 s later, with no further heartbeat, only the capped 300 s count.
    expect(authoritativeElapsedTimeSec(next, new Date(now.getTime() + 400_000))).toBe(460)
  })

  it('does not count an idle gap past the cap when a late heartbeat arrives', () => {
    expect(attemptTimingTransition(active(100, ago(3600), ago(3600)), 'resume', now))
      .toEqual({ elapsedTimeSec: 400, activeSince: now, lastEventAt: now })
  })

  it('banks the running segment on pause and is idempotent afterwards', () => {
    const paused = attemptTimingTransition(active(100, ago(50), ago(20)), 'pause', now)
    expect(paused).toEqual({ elapsedTimeSec: 150, activeSince: null, lastEventAt: now })
    const record = { ...active(0, null, now), ...paused }
    // A repeated pause writes nothing, so it cannot reset the paused-move credit.
    expect(attemptTimingTransition(record, 'pause', new Date(now.getTime() + 60_000))).toEqual({})
  })

  it('leaves a WALL attempt untouched on pause', () => {
    expect(attemptTimingTransition(base, 'pause', now)).toEqual({})
  })

  it('banks and restarts a running segment on board activity without double counting', () => {
    expect(attemptActivityTiming(base, now)).toEqual({ elapsedTimeSec: 3600 })
    const running = active(100, ago(40), ago(10))
    const timing = attemptActivityTiming(running, now)
    expect(timing).toEqual({ elapsedTimeSec: 140, activeSince: now })
    expect(authoritativeElapsedTimeSec({ ...running, ...timing, lastEventAt: now }, now)).toBe(140)
  })

  it('credits the gap since the last activity, up to the cap, for board activity on a paused attempt', () => {
    // No resume is sent (web client, or a lost/rate-limited native resume): moves still count.
    expect(attemptActivityTiming(active(100, null, ago(120)), now)).toEqual({ elapsedTimeSec: 220 })
    expect(attemptActivityTiming(active(100, null, ago(3600)), now)).toEqual({ elapsedTimeSec: 400 })
    // The attempt stays paused; only resume restarts the running segment.
    expect(attemptActivityTiming(active(100, null, ago(120)), now)).not.toHaveProperty('activeSince')
  })

  it('pause, 120 s, progress, 30 s, submit counts both gaps', () => {
    let record = { ...active(100, null, ago(150)) }
    record = { ...record, ...attemptActivityTiming(record, ago(30)), lastEventAt: ago(30) }
    expect(record.elapsedTimeSec).toBe(220)
    expect(attemptFinishTiming(record, now)).toEqual({ elapsedTimeSec: 250, activeSince: null })
  })

  it('carries sub-second remainders across banking so frequent heartbeats do not undercount', () => {
    let record: AttemptTimingRecord = { ...base, startedAt: now, lastEventAt: now }
    record = { ...record, ...attemptTimingTransition(record, 'resume', now) }
    for (let index = 1; index <= 10; index++) {
      const at = new Date(now.getTime() + index * 1900)
      record = { ...record, ...attemptTimingTransition(record, 'resume', at) }
    }
    expect(authoritativeElapsedTimeSec(record, new Date(now.getTime() + 19_000))).toBe(19)
    // Board activity carries the remainder the same way.
    let saved: AttemptTimingRecord = { ...active(0, now, now) }
    for (let index = 1; index <= 10; index++) {
      const at = new Date(now.getTime() + index * 1900)
      saved = { ...saved, ...attemptActivityTiming(saved, at), lastEventAt: at }
    }
    expect(authoritativeElapsedTimeSec(saved, new Date(now.getTime() + 19_000))).toBe(19)
  })

  it('restarts a capped segment at the activity instead of carrying the idle gap', () => {
    expect(attemptActivityTiming(active(100, ago(3600), ago(3600)), now)).toEqual({ elapsedTimeSec: 400, activeSince: now })
  })

  it('banks the running segment and closes it when the board finishes the attempt', () => {
    expect(attemptFinishTiming(active(100, ago(40), ago(10)), now)).toEqual({ elapsedTimeSec: 140, activeSince: null })
    expect(attemptFinishTiming(base, now)).toEqual({ elapsedTimeSec: 3600, activeSince: null })
  })

  it('banks the capped running segment when an attempt finishes', () => {
    const idle = active(100, ago(3600), ago(3600))
    const solved = { ...idle, status: 'SOLVED' as const, elapsedTimeSec: authoritativeElapsedTimeSec(idle, now), activeSince: null }
    expect(solved.elapsedTimeSec).toBe(400)
    expect(authoritativeElapsedTimeSec(solved, new Date(now.getTime() + 86_400_000))).toBe(400)
  })
})

describe('attempt summary timing fields', () => {
  it('omits timing fields for WALL attempts so installed strict clients still parse them', () => {
    const summary = mapPuzzleAttemptSummary(base, now)
    expect(summary).not.toHaveProperty('timingMode')
    expect(summary).not.toHaveProperty('activeSince')
    expect(summary.elapsedTimeSec).toBe(3600)
    // The schema shipped in installed apps: the same object without the new keys, strict.
    const installedClientSchema = publicAttemptSchema.omit({ timingMode: true, activeSince: true }).strict()
    expect(installedClientSchema.safeParse(summary).success).toBe(true)
  })

  it('exposes a live running segment and the server elapsed time for local ticking', () => {
    const summary = mapPuzzleAttemptSummary(active(100, ago(30), ago(10)), now)
    expect(summary).toMatchObject({ timingMode: 'ACTIVE', activeSince: ago(30).toISOString(), elapsedTimeSec: 130 })
    expect(publicAttemptSchema.parse(summary)).toEqual(summary)
  })

  it('reports a capped or paused segment as not running', () => {
    expect(mapPuzzleAttemptSummary(active(100, ago(7200), ago(3600)), now)).toMatchObject({ activeSince: null, elapsedTimeSec: 4000 })
    expect(mapPuzzleAttemptSummary(active(100, null, ago(5)), now)).toMatchObject({ timingMode: 'ACTIVE', activeSince: null })
  })
})

import { randomUUID } from 'node:crypto'
import { NextRequest } from 'next/server'

import { sampleDailyPuzzlePrivate, sampleProgressEnvelope } from '@/lib/fixtures/samplePuzzle'
import { jsonResponse } from '@/lib/api/http'
import { sampleDailyPuzzlePublic } from '@/lib/fixtures/samplePuzzle'
import { puzzleCommandResponseSchema, puzzleCommandSchema, puzzleDataSchema } from '@/packages/contracts/src'
import { legacyCommandResultSchema, legacyPuzzleDataSchema } from '../contracts/legacy-contract-1.2'

// A small in-memory stand-in for the rows runPuzzleMutation touches. It runs the
// real dispatcher, receipt and revision code; PostgreSQL locking is covered by
// the native-api integration suite.
const USER_ID = 'user-timing'
const PUZZLE_ID = sampleDailyPuzzlePrivate.id
const ATTEMPT_ID = '00000000-0000-4000-8000-0000000000aa'
const T0 = new Date('2026-11-23T10:00:00.000Z')
type Row = Record<string, any>
const db = vi.hoisted(() => ({
  attempt: {} as Row,
  progress: { revision: 0, requiresRevision: false } as Row,
  commands: new Map<string, Row>()
}))

vi.mock('@/lib/auth/native/request', () => ({
  requireNativeRequest: vi.fn(async () => ({ userId: 'user-timing', isAnonymous: true, sessionId: 's' })),
  resolveNativeRequest: vi.fn(async () => ({ userId: 'user-timing', isAnonymous: true, sessionId: 's' }))
}))
vi.mock('@/lib/auth/anonymous', () => ({
  ANON_COOKIE: 'anon',
  getOptionalRequestUser: vi.fn(async () => ({ userId: 'user-timing', isAnonymous: true })),
  ensureRequestUser: vi.fn(async () => ({ userId: 'user-timing', isAnonymous: true }))
}))
vi.mock('@/lib/db/queries/identity', () => ({ acquireUserIdentityLocks: vi.fn() }))
vi.mock('@/lib/db/queries/puzzles', async () => {
  const { sampleDailyPuzzlePrivate: puzzle } = await vi.importActual<typeof import('@/lib/fixtures/samplePuzzle')>('@/lib/fixtures/samplePuzzle')
  const privatePuzzle = { ...puzzle, allSolutions: [puzzle.solution] }
  return { getPuzzle: vi.fn(async () => privatePuzzle), getPuzzlePrivateById: vi.fn(async () => privatePuzzle) }
})
vi.mock('@/lib/puzzles/campaignAccess', async () => ({
  ...await vi.importActual<typeof import('@/lib/puzzles/campaignAccess')>('@/lib/puzzles/campaignAccess'),
  getCampaignAccessDecision: vi.fn(async () => ({ allowed: true }))
}))
vi.mock('@/lib/db/queries/stats', () => ({ rebuildUserAggregates: vi.fn() }))
vi.mock('@/lib/db/queries/submissions', async () => ({
  ...await vi.importActual<typeof import('@/lib/db/queries/submissions')>('@/lib/db/queries/submissions'),
  acquirePuzzleSubmissionLock: vi.fn(),
  registerPuzzleSubmission: vi.fn(async () => ({ kind: 'created', submissionId: 'submission-timing' })),
  recordFirstPuzzleCompletion: vi.fn(async () => true),
  finalizePuzzleSubmission: vi.fn()
}))
vi.mock('@/lib/observability/server', () => ({ captureServerEvent: vi.fn(), captureServerError: vi.fn() }))
vi.mock('@/lib/security/rate-limit', async () => {
  const actual = await vi.importActual<typeof import('@/lib/security/rate-limit')>('@/lib/security/rate-limit')
  return {
    ...actual,
    enforceRateLimit: vi.fn(async () => ({ response: null, result: { success: true, limit: 60, remaining: 59, reset: Date.now() + 60_000 } })),
    applyRateLimitHeaders: vi.fn((response: Response) => response)
  }
})
vi.mock('@/lib/db/queries/progress', async () => {
  const { mapPuzzleAttemptSummary } = await vi.importActual<typeof import('@/lib/db/mappers/attempt')>('@/lib/db/mappers/attempt')
  return {
    getPuzzleProgress: vi.fn(async () => ({
      ...sampleProgressEnvelope,
      puzzleId: PUZZLE_ID,
      currentState: { ...sampleProgressEnvelope.currentState!, puzzleId: PUZZLE_ID },
      revision: db.progress.revision,
      currentAttempt: mapPuzzleAttemptSummary(db.attempt as never)
    })),
    upsertPuzzleProgress: vi.fn(async () => ({
      ...sampleProgressEnvelope,
      puzzleId: PUZZLE_ID,
      currentState: { ...sampleProgressEnvelope.currentState!, puzzleId: PUZZLE_ID },
      revision: db.progress.revision
    }))
  }
})
vi.mock('@/lib/db/prisma', () => {
  const pick = (row: Row) => ({ ...row })
  const client: Row = {
    $queryRaw: vi.fn(async () => [{ locked: 1 }]),
    user: { findUnique: vi.fn(async () => ({ id: 'user-timing' })) },
    userPuzzleProgress: {
      findUnique: vi.fn(async () => pick(db.progress)),
      update: vi.fn(async ({ data }: Row) => {
        if (data.revision?.increment) db.progress.revision += data.revision.increment
        if (data.requiresRevision) db.progress.requiresRevision = true
        return pick(db.progress)
      })
    },
    puzzleCommand: {
      findUnique: vi.fn(async ({ where }: Row) => db.commands.get(where.userId_commandId.commandId) ?? null),
      create: vi.fn(async ({ data }: Row) => { db.commands.set(data.commandId, data); return data })
    },
    attemptEvent: {
      aggregate: vi.fn(async () => ({ _max: { sequence: 1 } })),
      findFirst: vi.fn(async () => null),
      create: vi.fn(async ({ data }: Row) => data)
    },
    puzzleAttempt: {
      findFirst: vi.fn(async ({ where }: Row) =>
        where.id === db.attempt.id && where.userId === db.attempt.userId && where.puzzleId === db.attempt.puzzleId ? pick(db.attempt) : null),
      update: vi.fn(async ({ data }: Row) => { Object.assign(db.attempt, data); return pick(db.attempt) })
    }
  }
  client.$transaction = vi.fn(async (callback: (tx: Row) => unknown) => callback(client))
  return { prisma: client }
})

// New clients declare contract 1.3; `contract: null` is an installed 1.2 app.
const headersFor = (contract: string | null = '1.3') => ({
  authorization: 'Bearer test', 'content-type': 'application/json', ...(contract ? { 'x-scorelogic-contract': contract } : {})
})
async function send(type: 'resume' | 'pause' | 'progress' | 'hint' | 'submit' | 'reveal', options: { baseRevision?: number; commandId?: string; payload?: Row; contract?: string | null } = {}) {
  const { nativePuzzleCommand } = await import('@/lib/services/mobile-api')
  const body = { type, commandId: options.commandId ?? randomUUID(), baseRevision: options.baseRevision ?? db.progress.revision, payload: options.payload ?? { attemptId: ATTEMPT_ID } }
  const response = await nativePuzzleCommand(new NextRequest(`https://scorelogic.test/api/v1/puzzles/${PUZZLE_ID}/commands`, {
    method: 'POST', headers: headersFor(options.contract), body: JSON.stringify(body)
  }), PUZZLE_ID)
  return { status: response.status, json: await response.json() }
}
const solvedInputs = Object.fromEntries(sampleDailyPuzzlePrivate.solution.map((match) => [match.id, { home: match.homeScore, away: match.awayScore }]))
const submitPayload = { attemptId: ATTEMPT_ID, inputs: solvedInputs, timeTakenSec: 1 }
const progressPayload = () => ({
  attemptId: ATTEMPT_ID,
  progress: { ...sampleProgressEnvelope.currentState!, puzzleId: PUZZLE_ID, elapsedTimeSec: 99_999, updatedAt: new Date().toISOString() }
})
const at = (seconds: number) => vi.setSystemTime(new Date(T0.getTime() + seconds * 1000))

describe('native resume / pause commands', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    at(0)
    db.commands.clear()
    db.progress = { revision: 3, requiresRevision: true }
    db.attempt = {
      id: ATTEMPT_ID, userId: USER_ID, puzzleId: PUZZLE_ID, kind: 'STANDARD', status: 'ACTIVE',
      startedAt: new Date(T0.getTime() - 90_000), lastEventAt: new Date(T0.getTime() - 90_000), completedAt: null,
      elapsedTimeSec: 0, timingMode: 'WALL', activeSince: null, hintsUsed: 0, hintTypes: [],
      answerRevealedAt: null, submissionCount: 0, currentState: null
    }
  })
  afterEach(() => { vi.useRealTimers() })

  it('accepts the two commands in the public command contract without any client time', () => {
    expect(puzzleCommandSchema.parse({ type: 'pause', commandId: randomUUID(), baseRevision: 0, payload: { attemptId: ATTEMPT_ID } }).type).toBe('pause')
    expect(puzzleCommandSchema.safeParse({ type: 'resume', commandId: randomUUID(), baseRevision: 0, payload: { attemptId: ATTEMPT_ID, elapsedTimeSec: 5 } }).success).toBe(false)
    expect(puzzleCommandSchema.safeParse({ type: 'pause', commandId: randomUUID(), baseRevision: 0, payload: { attemptId: ATTEMPT_ID, activeSince: T0.toISOString() } }).success).toBe(false)
  })

  it('switches a WALL attempt to ACTIVE, banking the wall time so far', async () => {
    const result = await send('resume')
    expect(result.status).toBe(200)
    puzzleCommandResponseSchema.parse(result.json)
    expect(db.attempt).toMatchObject({ timingMode: 'ACTIVE', elapsedTimeSec: 90, activeSince: T0, lastEventAt: T0 })
    expect(result.json.data.result.attempt).toMatchObject({ timingMode: 'ACTIVE', activeSince: T0.toISOString(), elapsedTimeSec: 90 })
  })

  it('does not consume the progress revision, so the next autosave keeps its base', async () => {
    const result = await send('resume', { baseRevision: 1 })
    expect(result.status).toBe(200)
    expect(result.json.data.revision).toBe(3)
    expect(db.progress.revision).toBe(3)
    at(30)
    expect((await send('pause', { baseRevision: 0 })).status).toBe(200)
    expect(db.progress.revision).toBe(3)
  })

  it('pauses, ignores the paused gap and is idempotent for repeated pause/resume', async () => {
    await send('resume')
    at(40)
    await send('pause')
    expect(db.attempt).toMatchObject({ elapsedTimeSec: 130, activeSince: null })
    at(4000)
    await send('pause')
    expect(db.attempt).toMatchObject({ elapsedTimeSec: 130, activeSince: null })
    await send('resume')
    at(4010)
    await send('resume')
    expect(db.attempt).toMatchObject({ elapsedTimeSec: 140, activeSince: new Date(T0.getTime() + 4_010_000) })
  })

  it('lets heartbeats extend the idle cap and stops counting without them', async () => {
    await send('resume')
    for (const second of [60, 120, 180]) { at(second); await send('resume') }
    at(180 + 3600)
    await send('pause')
    // 90 s banked wall time + 180 s of heartbeats + the capped 300 s.
    expect(db.attempt.elapsedTimeSec).toBe(90 + 180 + 300)
  })

  it('replays the same command UUID without banking twice', async () => {
    await send('resume')
    const commandId = randomUUID()
    at(50)
    const first = await send('pause', { commandId })
    at(500)
    db.attempt.activeSince = new Date(T0.getTime() + 450_000)
    db.attempt.lastEventAt = new Date(T0.getTime() + 450_000)
    const banked = db.attempt.elapsedTimeSec
    const replay = await send('pause', { commandId })
    expect(replay.json.data).toEqual(first.json.data)
    expect(db.attempt.elapsedTimeSec).toBe(banked)
    expect(db.attempt.activeSince).not.toBeNull()
  })

  it('rejects finished attempts with the terminal attempt error', async () => {
    db.attempt.status = 'SOLVED'
    for (const type of ['resume', 'pause'] as const) {
      const result = await send(type)
      expect(result.status).toBe(409)
      expect(result.json.error.details.reason).toBe('ATTEMPT_TERMINAL')
    }
    expect(db.commands.size).toBe(0)
  })

  it('counts a progress save as activity without double counting the banked segment', async () => {
    await send('resume')
    at(200)
    expect((await send('progress', { payload: progressPayload() })).status).toBe(200)
    expect(db.attempt).toMatchObject({ elapsedTimeSec: 290, activeSince: new Date(T0.getTime() + 200_000) })
    expect(db.progress.revision).toBe(4)
    at(600)
    await send('pause')
    // 290 banked + 300 s capped after the save at 200 s; never the 200 s twice.
    expect(db.attempt.elapsedTimeSec).toBe(590)
  })

  it('counts a hint as activity and restarts the banked segment', async () => {
    await send('resume')
    at(60)
    const result = await send('hint', { payload: { attemptId: ATTEMPT_ID, expectedHintCount: 0, hintType: 'reveal' } })
    expect(result.status).toBe(200)
    expect(db.attempt).toMatchObject({ hintsUsed: 1, elapsedTimeSec: 150, activeSince: new Date(T0.getTime() + 60_000) })
    expect(result.json.data.result.attempt).toMatchObject({ timingMode: 'ACTIVE', elapsedTimeSec: 150 })
  })

  it('does not resume a paused attempt on a late autosave and credits at most the idle cap', async () => {
    await send('resume')
    at(30)
    await send('pause')
    at(900)
    await send('progress', { payload: progressPayload() })
    expect(db.attempt).toMatchObject({ elapsedTimeSec: 120 + 300, activeSince: null })
  })

  it('submits after a pause with the banked active time, not the wall clock', async () => {
    const { recordFirstPuzzleCompletion } = await import('@/lib/db/queries/submissions')
    await send('resume')
    at(40)
    await send('pause')
    at(86_400)
    const result = await send('submit', { payload: submitPayload })
    expect(result.status).toBe(200)
    // Banked 130 s plus at most the 300 s idle cap for the move itself; never the 24 h gap.
    expect(db.attempt).toMatchObject({ status: 'SOLVED', elapsedTimeSec: 130 + 300, activeSince: null })
    expect(vi.mocked(recordFirstPuzzleCompletion).mock.calls.at(-1)?.[0]).toMatchObject({ timeTakenSec: 430 })
  })

  it('banks a running segment when the attempt is solved or revealed', async () => {
    await send('resume')
    at(100)
    await send('submit', { payload: submitPayload })
    expect(db.attempt).toMatchObject({ status: 'SOLVED', elapsedTimeSec: 190, activeSince: null })

    db.attempt = { ...db.attempt, status: 'ACTIVE', completedAt: null, elapsedTimeSec: 10, activeSince: new Date(T0.getTime() + 90_000), lastEventAt: new Date(T0.getTime() + 90_000) }
    const result = await send('reveal', { payload: { attemptId: ATTEMPT_ID, elapsedTimeSec: 99_999 } })
    expect(result.status).toBe(200)
    expect(db.attempt).toMatchObject({ status: 'REVEALED', elapsedTimeSec: 20, activeSince: null })
  })

  it('counts board moves on a paused attempt without any resume (pause, 120 s, progress, 30 s, submit)', async () => {
    await send('resume')
    at(40)
    await send('pause')
    expect(db.attempt.elapsedTimeSec).toBe(130)
    at(160)
    await send('progress', { payload: progressPayload(), contract: null })
    at(190)
    await send('submit', { payload: submitPayload, contract: null })
    expect(db.attempt).toMatchObject({ status: 'SOLVED', elapsedTimeSec: 130 + 120 + 30, activeSince: null })
  })

  it('does not lose sub-second time to frequent heartbeats', async () => {
    db.attempt.startedAt = T0
    db.attempt.lastEventAt = T0
    await send('resume')
    for (let index = 1; index <= 10; index++) {
      vi.setSystemTime(new Date(T0.getTime() + index * 1900))
      await send('resume')
    }
    at(19)
    await send('pause')
    expect(db.attempt.elapsedTimeSec).toBe(19)
  })

  it('requires contract 1.3 for resume and pause', async () => {
    for (const type of ['resume', 'pause'] as const) {
      const result = await send(type, { contract: null })
      expect(result.status).toBe(400)
      expect(result.json.error.details).toMatchObject({ reason: 'CONTRACT_VERSION_REQUIRED', requiredContract: '1.3' })
      expect((await send(type, { contract: '1.2' })).status).toBe(400)
    }
    expect(db.attempt.timingMode).toBe('WALL')
    expect(db.commands.size).toBe(0)
  })

  it('serves an ACTIVE attempt to an installed 1.2 app in the old strict shape', async () => {
    const { nativeCommandReceipt } = await import('@/lib/services/mobile-api')
    const resumeId = randomUUID()
    const resumed = await send('resume', { commandId: resumeId })
    expect(resumed.json.data.result.attempt).toMatchObject({ timingMode: 'ACTIVE' })
    at(30)

    // Command result for an old client: parses strictly, keeps the server elapsed time.
    const saveId = randomUUID(), savePayload = progressPayload(), saveBase = db.progress.revision
    const saved = await send('progress', { payload: savePayload, contract: null, commandId: saveId, baseRevision: saveBase })
    expect(saved.status).toBe(200)
    const legacy = legacyCommandResultSchema.parse(saved.json.data)
    expect(legacy.result.progress.currentAttempt).toMatchObject({ elapsedTimeSec: 120 })
    expect(saved.json.data.result.progress.currentAttempt).not.toHaveProperty('timingMode')

    // Same-UUID replay and receipt reads are stripped at read time, not store time.
    const replay = await send('progress', { payload: savePayload, contract: null, commandId: saveId, baseRevision: saveBase })
    expect(replay.status).toBe(200)
    expect(legacyCommandResultSchema.safeParse(replay.json.data).success).toBe(true)
    const receiptRequest = (contract: string | null, commandId: string) => nativeCommandReceipt(new NextRequest(
      `https://scorelogic.test/api/v1/puzzles/${PUZZLE_ID}/commands/${commandId}`, { headers: headersFor(contract) }), PUZZLE_ID, commandId)
    const oldReceipt = await (await receiptRequest(null, resumeId)).json()
    expect(legacyCommandResultSchema.safeParse(oldReceipt.data).success).toBe(true)
    const newReceipt = await (await receiptRequest('1.3', resumeId)).json()
    expect(newReceipt.data.result.attempt).toMatchObject({ timingMode: 'ACTIVE', activeSince: T0.toISOString() })
    expect(legacyCommandResultSchema.safeParse(newReceipt.data).success).toBe(false)
  })

  it('serves a puzzle read with an ACTIVE attempt to old and new clients', async () => {
    const { v1Read } = await import('@/lib/api/v1')
    const { mapPuzzleAttemptSummary } = await import('@/lib/db/mappers/attempt')
    db.attempt = { ...db.attempt, timingMode: 'ACTIVE', activeSince: T0, lastEventAt: T0, elapsedTimeSec: 50 }
    at(10)
    const progress = {
      ...sampleProgressEnvelope, puzzleId: sampleDailyPuzzlePublic.id,
      currentState: { ...sampleProgressEnvelope.currentState!, puzzleId: sampleDailyPuzzlePublic.id },
      currentAttempt: mapPuzzleAttemptSummary(db.attempt as never)
    }
    const read = async (contract: string | null) => (await v1Read(new NextRequest('https://scorelogic.test/api/v1/puzzles/x', { headers: headersFor(contract) }),
      async () => jsonResponse({ puzzle: sampleDailyPuzzlePublic, progress }))).json()
    const old = await read(null)
    expect(legacyPuzzleDataSchema.parse(old.data).progress?.currentAttempt).toMatchObject({ elapsedTimeSec: 60 })
    const current = await read('1.3')
    expect(puzzleDataSchema.parse(current.data).progress?.currentAttempt).toMatchObject({ timingMode: 'ACTIVE', activeSince: T0.toISOString(), elapsedTimeSec: 60 })
  })

  it('keeps the paused-move credit across a repeated pause (pause, 120 s, pause, progress)', async () => {
    await send('resume')
    at(40)
    await send('pause')
    at(160)
    const repeated = await send('pause')
    expect(repeated.status).toBe(200)
    expect(db.attempt.lastEventAt).toEqual(new Date(T0.getTime() + 40_000))
    await send('progress', { payload: progressPayload() })
    expect(db.attempt).toMatchObject({ elapsedTimeSec: 130 + 120, activeSince: null })
  })
})

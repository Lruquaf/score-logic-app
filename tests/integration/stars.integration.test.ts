import { randomBytes, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { NextRequest } from 'next/server'
import { Prisma } from '@prisma/client'

import { createNativeGuest, type NativeAuthResult } from '@/lib/auth/native/service'
import { prisma } from '@/lib/db/prisma'
import { getPuzzlePrivateById } from '@/lib/db/queries/puzzles'
import { sampleDailyPuzzlePrivate } from '@/lib/fixtures/samplePuzzle'
import type { PuzzlePrivateDTO } from '@/lib/contracts/puzzle'
import { starsFor } from '@/lib/puzzles/stars'
import { nativePuzzleCommand } from '@/lib/services/mobile-api'
import { GET as getProgress } from '@/app/api/v1/user/progress/route'
import { puzzleCommandResponseSchema, userProgressResponseSchema } from '@/packages/contracts/src'

describe('stars on solved attempts (PostgreSQL)', () => {
  let puzzle: PuzzlePrivateDTO
  let identity: NativeAuthResult
  const users = new Set<string>()
  const origin = 'https://scorelogic.test'
  const contract: Record<string, string> = { 'x-scorelogic-contract': '1.4' }
  const request = (path: string, body?: unknown) => new NextRequest(`${origin}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { authorization: `Bearer ${identity.session.accessToken}`, 'content-type': 'application/json', ...contract },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  })
  async function command(type: string, payload: unknown, baseRevision: number, commandId = randomUUID()) {
    const response = await nativePuzzleCommand(request(`/api/v1/puzzles/${puzzle.id}/commands`, { type, payload, baseRevision, commandId }), puzzle.id)
    const body = await response.json()
    expect(response.status, `${type}: ${JSON.stringify(body.error)}`).toBe(200)
    puzzleCommandResponseSchema.parse(body)
    return body.data as { revision: number; result: { progress: any; attempt?: { id: string } } }
  }
  const answer = () => Object.fromEntries(puzzle.solution.map(match => [match.id, { home: match.homeScore, away: match.awayScore }]))

  beforeAll(async () => {
    const url = new URL(process.env.DATABASE_URL ?? '')
    if (!['127.0.0.1', 'localhost'].includes(url.hostname) || !url.pathname.endsWith('_test')) throw new Error('Stars integration requires an isolated local *_test database.')
    const source = sampleDailyPuzzlePrivate
    const json = (value: unknown) => value as Prisma.InputJsonValue
    const row = await prisma.puzzle.create({ data: {
      contentKey: 'daily:2094-11-29', dailyDate: new Date('2094-11-29T00:00:00Z'), difficulty: source.difficulty,
      inferenceSteps: source.inferenceSteps, tableDifficultyScore: source.tableDifficultyScore,
      presentationDifficultyScore: source.presentationDifficultyScore!, effectiveDifficultyScore: source.effectiveDifficultyScore!,
      solutionCount: source.solutionCount, teamsConfig: json(source.teams), standings: json(source.standings),
      matchIds: json(source.matches), solution: json(source.solution), allSolutions: json(source.allSolutions),
      isActive: true, isTested: true, editorialStatus: 'APPROVED', editorialReviewedAt: new Date(),
      editorialReviewedBy: 'test:stars', activatedAt: new Date()
    } })
    puzzle = (await getPuzzlePrivateById(row.id))!
  })
  beforeEach(async () => {
    identity = await createNativeGuest({ commandId: randomUUID(), installationSecret: randomBytes(32).toString('base64url') })
    users.add(identity.user.id)
  })
  afterEach(async () => {
    const sessionIds = (await prisma.nativeSession.findMany({ where: { subjectUserId: { in: [...users] } }, select: { id: true } })).map(s => s.id)
    await prisma.nativeAuthReceipt.deleteMany({ where: { sessionId: { in: sessionIds } } })
    await prisma.nativeSession.deleteMany({ where: { id: { in: sessionIds } } })
    await prisma.user.deleteMany({ where: { id: { in: [...users] } } })
    users.clear()
  })
  afterAll(async () => { if (puzzle) await prisma.puzzle.deleteMany({ where: { id: puzzle.id } }); await prisma.$disconnect() })

  it('awards 3 stars for a quick hintless solve, keeps the best after a weaker replay, and gives a revealed attempt none', async () => {
    const first = await command('attempt', { kind: 'STANDARD', forceNew: false }, 0)
    const submitId = randomUUID()
    const solved = await command('submit', { attemptId: first.result.attempt!.id, inputs: answer(), timeTakenSec: 0 }, first.revision, submitId)
    expect(solved.result.progress.currentAttempt.stars).toBe(3)
    expect(solved.result.progress.bestStars).toBe(3)
    // An idempotent retry of the same submit returns the same receipt and does not recompute anything.
    expect(await command('submit', { attemptId: first.result.attempt!.id, inputs: answer(), timeTakenSec: 0 }, first.revision, submitId)).toEqual(solved)

    const replay = await command('attempt', { kind: 'REPLAY', forceNew: true }, solved.revision)
    const replayId = replay.result.progress.currentAttempt.id
    // Three hints' worth on the replay (set directly: the rule only reads the count).
    await prisma.puzzleAttempt.update({ where: { id: replayId }, data: { hintsUsed: 3 } })
    const weaker = await command('submit', { attemptId: replayId, inputs: answer(), timeTakenSec: 0 }, replay.revision)
    expect(weaker.result.progress.currentAttempt.stars).toBe(1)
    expect(weaker.result.progress.bestStars).toBe(3)

    const third = await command('attempt', { kind: 'REPLAY', forceNew: true }, weaker.revision)
    const revealed = await command('reveal', { attemptId: third.result.progress.currentAttempt.id }, third.revision)
    expect(revealed.result.progress.currentAttempt.status).toBe('REVEALED')
    expect(revealed.result.progress.currentAttempt.stars).toBeNull()
    expect(revealed.result.progress.bestStars).toBe(3)

    const read = await getProgress(request('/api/v1/user/progress'))
    const listed = userProgressResponseSchema.parse(await read.json())
    expect(listed.data.progress!.entries.find(entry => entry.puzzleId === puzzle.id)?.bestStars).toBe(3)

    // A 1.3 client (strict schemas without stars) gets neither field, on reads or on a receipt replay.
    contract['x-scorelogic-contract'] = '1.3'
    try {
      const old = await (await getProgress(request('/api/v1/user/progress'))).json()
      expect(old.data.progress.entries.find((entry: { puzzleId: string }) => entry.puzzleId === puzzle.id)).not.toHaveProperty('bestStars')
      const replayed = await command('submit', { attemptId: first.result.attempt!.id, inputs: answer(), timeTakenSec: 0 }, first.revision, submitId)
      expect(replayed.result.progress).not.toHaveProperty('bestStars')
      expect(replayed.result.progress.currentAttempt).not.toHaveProperty('stars')
    } finally { contract['x-scorelogic-contract'] = '1.4' }
  })

  it('backfills stars with the same rule as starsFor', async () => {
    const cases = [
      { elapsedTimeSec: 60, hintsUsed: 0 }, { elapsedTimeSec: 100_000, hintsUsed: 0 },
      { elapsedTimeSec: 60, hintsUsed: 2 }, { elapsedTimeSec: 60, hintsUsed: 3 }
    ]
    const score = puzzle.effectiveDifficultyScore!
    const par = 90 + score * 6
    cases.push({ elapsedTimeSec: par, hintsUsed: 0 }, { elapsedTimeSec: par + 1, hintsUsed: 0 }, { elapsedTimeSec: par * 2, hintsUsed: 2 }, { elapsedTimeSec: par * 2 + 1, hintsUsed: 1 })
    const ids: string[] = []
    for (const [index, entry] of cases.entries()) {
      const row = await prisma.puzzleAttempt.create({ data: {
        userId: identity.user.id, puzzleId: puzzle.id, kind: index === 0 ? 'STANDARD' : 'REPLAY', status: 'SOLVED',
        completedAt: new Date(), elapsedTimeSec: entry.elapsedTimeSec, hintsUsed: entry.hintsUsed
      } })
      ids.push(row.id)
    }
    await prisma.userPuzzleProgress.create({ data: { userId: identity.user.id, puzzleId: puzzle.id, status: 'COMPLETED', bestStars: 0 } })
    const sql = readFileSync(join(process.cwd(), 'prisma/migrations/20261129000000_attempt_stars/migration.sql'), 'utf8')
    const backfill = sql.slice(sql.indexOf('-- backfill:start'), sql.indexOf('-- backfill:end'))
    for (const statement of backfill.split(';').map(part => part.trim()).filter(part => /\bUPDATE\b/.test(part))) await prisma.$executeRawUnsafe(statement)
    const rows = await prisma.puzzleAttempt.findMany({ where: { id: { in: ids } }, select: { id: true, stars: true, elapsedTimeSec: true, hintsUsed: true } })
    for (const row of rows) expect(row.stars).toBe(starsFor({ elapsedTimeSec: row.elapsedTimeSec, hintsUsed: row.hintsUsed, effectiveDifficultyScore: score }))
    const progress = await prisma.userPuzzleProgress.findUniqueOrThrow({ where: { userId_puzzleId: { userId: identity.user.id, puzzleId: puzzle.id } } })
    expect(progress.bestStars).toBe(3)
  })
})

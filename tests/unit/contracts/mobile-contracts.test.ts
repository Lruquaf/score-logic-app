import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import {
  apiErrorEnvelopeSchema, apiMetaSchema, businessDateSchema, deleteAccountRequestSchema,
  nativeGuestRequestSchema, nativeLoginRequestSchema, nativeRegisterRequestSchema,
  nativeSessionResponseSchema, puzzleCommandSchema, puzzleCommandResponseSchema,
  puzzleAttemptSummarySchema, puzzlePublicSchema, puzzleResponseSchema, userProgressItemSchema
} from '@/packages/contracts/src'
import { stripPuzzleSolution } from '@/lib/db/mappers/puzzle'
import { puzzleProgressEnvelopeSchema } from '@/packages/contracts/src/game'
import { nativeUserSchema, setUsernameDataSchema, setUsernameRequestSchema, usernameAvailabilitySchema, usernameSchema } from '@/packages/contracts/src/auth'
import { legacyAttemptSummarySchema, legacyCommandResultSchema } from './legacy-contract-1.2'
import { sampleDailyPuzzlePrivate, sampleDailyPuzzlePublic, sampleProgressEnvelope, sampleProgressState } from '@/lib/fixtures/samplePuzzle'

const commandId = '00000000-0000-4000-8000-000000000001'
const meta = { apiVersion: '1', serverTime: '2026-11-13T11:00:00.000Z', businessDate: '2026-11-13', timeZone: 'Europe/Istanbul', nextDailyAt: '2026-11-13T21:00:00.000Z' }

describe('public mobile contracts', () => {
  it('validates current public reads and defaults legacy progress to revision zero', () => {
    const result = puzzleResponseSchema.parse({ data: { puzzle: sampleDailyPuzzlePublic, progress: sampleProgressEnvelope }, meta })
    expect(result.data.progress?.revision).toBe(0)
    expect(result.data.puzzle.matches).toHaveLength(6)
  })

  it('drops private solutions from public reads; leak protection lives on the server DTO', () => {
    const parsed = puzzlePublicSchema.parse(sampleDailyPuzzlePrivate) as Record<string, unknown>
    expect('solution' in parsed).toBe(false)
    expect('allSolutions' in parsed).toBe(false)
    const scored = puzzlePublicSchema.parse({ ...sampleDailyPuzzlePublic, matches: sampleDailyPuzzlePrivate.solution })
    for (const match of scored.matches as Record<string, unknown>[]) {
      expect('homeScore' in match).toBe(false)
      expect('awayScore' in match).toBe(false)
    }
    const stripped = stripPuzzleSolution(sampleDailyPuzzlePrivate) as unknown as Record<string, unknown>
    expect('solution' in stripped).toBe(false)
    expect('allSolutions' in stripped).toBe(false)
  })

  it('rejects impossible calendar dates, unsupported metadata versions and malformed errors', () => {
    expect(businessDateSchema.safeParse('2026-02-30').success).toBe(false)
    expect(businessDateSchema.safeParse('2028-02-29').success).toBe(true)
    expect(apiMetaSchema.safeParse({ ...meta, apiVersion: '2' }).success).toBe(true)
    expect(apiErrorEnvelopeSchema.safeParse({ error: { code: 'REVISION_CONFLICT', message: 'Choose which board to keep.', details: { revision: 2 } }, meta }).success).toBe(true)
    expect(apiErrorEnvelopeSchema.safeParse({ error: { code: 'FAIL' }, meta }).success).toBe(false)
  })

  it('requires installation capability and durable command identity, not installation id alone', () => {
    expect(nativeGuestRequestSchema.safeParse({ installationId: commandId }).success).toBe(false)
    expect(nativeGuestRequestSchema.safeParse({ commandId, installationSecret: 'a'.repeat(43) }).success).toBe(true)
    expect(nativeGuestRequestSchema.safeParse({ commandId, installationSecret: 'a'.repeat(42) }).success).toBe(false)
  })

  it('requires guest synchronization before login/registration merge and rejects forged identity fields', () => {
    const credentials = { commandId, email: ' Player@Example.com ', password: 'secret123', guestRefreshToken: 'r'.repeat(43) }
    expect(nativeLoginRequestSchema.safeParse(credentials).success).toBe(false)
    const parsed = nativeRegisterRequestSchema.parse({ ...credentials, guestBarrier: { commandsSettled: true, draftsSynced: true } })
    expect(parsed.email).toBe('player@example.com')
    expect(nativeLoginRequestSchema.safeParse({ ...credentials, userId: 'victim' }).success).toBe(false)
    expect(nativeRegisterRequestSchema.safeParse({ commandId, email: 'x@example.com', password: '1234567' }).success).toBe(false)
  })

  it('validates issued credentials and strips secret database fields from the public user', () => {
    const value = { data: { user: { id: 'guest', email: null, isAnonymous: true }, session: { id: commandId, accessToken: 'a'.repeat(43), refreshToken: 'r'.repeat(43), accessTokenExpiresAt: meta.serverTime, refreshTokenExpiresAt: meta.nextDailyAt } }, meta }
    expect(nativeSessionResponseSchema.safeParse(value).success).toBe(true)
    const leaked = nativeSessionResponseSchema.parse({ ...value, data: { ...value.data, user: { ...value.data.user, passwordHash: 'private' } } })
    expect('passwordHash' in leaked.data.user).toBe(false)
  })

  it('validates command CAS boundaries without reintroducing the 120 minute cutoff', () => {
    const value = { commandId, baseRevision: 4, type: 'progress', payload: { attemptId: commandId, progress: { ...sampleProgressState, elapsedTimeSec: 9_000 } } }
    expect(puzzleCommandSchema.safeParse(value).success).toBe(true)
    expect(puzzleCommandSchema.safeParse({ ...value, baseRevision: -1 }).success).toBe(false)
    expect(puzzleCommandSchema.safeParse({ ...value, commandId: 'new-per-retry' }).success).toBe(false)
    expect(puzzleCommandSchema.safeParse({ ...value, payload: { ...value.payload, progress: { ...sampleProgressState, notes: { m1: { home: '', away: '', match: 'x'.repeat(181) } } } } }).success).toBe(false)
  })

  it('cannot settle a mutation using only a hint patch without canonical progress', () => {
    expect(puzzleCommandResponseSchema.safeParse({ data: { commandId, revision: 1, result: { hint: { type: 'reveal', message: 'One score revealed.' } } }, meta }).success).toBe(false)
    expect(puzzleCommandResponseSchema.safeParse({ data: { commandId, revision: 1, result: { progress: { ...sampleProgressEnvelope, revision: 1 } } }, meta }).success).toBe(true)
  })

  it('requires explicit DELETE confirmation and does not accept a target user id', () => {
    expect(deleteAccountRequestSchema.safeParse({ confirmation: 'DELETE' }).success).toBe(true)
    expect(deleteAccountRequestSchema.safeParse({ confirmation: true }).success).toBe(false)
    expect(deleteAccountRequestSchema.safeParse({ confirmation: 'DELETE', userId: 'another-user' }).success).toBe(false)
  })

  it('keeps package imports confined to public source files and Zod', () => {
    const directory = path.join(process.cwd(), 'packages/contracts/src')
    for (const name of readdirSync(directory).filter((file) => file.endsWith('.ts'))) {
      const source = readFileSync(path.join(directory, name), 'utf8')
      const imports = [...source.matchAll(/(?:from|import)\s*['"]([^'"]+)['"]/g)].map((match) => match[1])
      expect(imports.every((specifier) => specifier === 'zod' || /^\.\/[\w-]+$/.test(specifier)), name).toBe(true)
      expect(source, name).not.toMatch(/@prisma|@\/|process\.env|server-only/)
    }
  })

  describe('username (contract 1.4, additive)', () => {
    const user = { id: 'account-one', email: 'player@example.invalid', isAnonymous: false }
    it('formats usernames: trimmed, 3-20 letters, digits or underscore', () => {
      expect(usernameSchema.parse('  Star_1 ')).toBe('Star_1')
      for (const bad of ['ab', 'a'.repeat(21), 'star-1', 'stär', 'a b']) expect(usernameSchema.safeParse(bad).success).toBe(false)
    })
    it('accepts users with or without a username and strips unknown fields (contract 1.5)', () => {
      expect(nativeUserSchema.parse(user)).toEqual(user)
      expect(nativeUserSchema.parse({ ...user, username: null }).username).toBeNull()
      expect(nativeUserSchema.parse({ ...user, username: 'Star_1' }).username).toBe('Star_1')
      expect(nativeUserSchema.parse({ ...user, nickname: 'x' })).not.toHaveProperty('nickname')
    })
    it('validates availability answers and the change request and result', () => {
      expect(usernameAvailabilitySchema.parse({ available: false, reason: 'TAKEN' })).toEqual({ available: false, reason: 'TAKEN' })
      // Contract 1.5: a newer rejection reason is kept as a string, never mapped to a known one.
      expect(usernameAvailabilitySchema.parse({ available: false, reason: 'MAYBE' }).reason).toBe('MAYBE')
      expect(setUsernameRequestSchema.safeParse({ username: 'Star_1', userId: 'forged' }).success).toBe(false)
      expect(setUsernameDataSchema.parse({ user: { ...user, username: 'Star_1' } }).user.username).toBe('Star_1')
    })
  })

  describe('stars (contract 1.4, additive)', () => {
    const attempt = {
      id: commandId, kind: 'STANDARD', status: 'SOLVED', startedAt: '2026-11-13T10:00:00.000Z', completedAt: '2026-11-13T10:02:00.000Z',
      elapsedTimeSec: 120, hintsUsed: 0, hintTypes: [], answerRevealedAt: null, submissionCount: 1
    }
    const item = {
      puzzleId: sampleProgressEnvelope.puzzleId, status: 'COMPLETED', attempts: 1, hintsUsed: 0, answerRevealed: false,
      answerRevealedAt: null, timeTakenSec: 120, completedAt: '2026-11-13T10:02:00.000Z', updatedAt: '2026-11-13T10:02:00.000Z',
      puzzle: { id: sampleProgressEnvelope.puzzleId, contentKey: 'daily:2026-11-13', mode: 'daily', difficulty: 'EASY', dailyDate: '2026-11-13', campaignOrder: null, campaignPack: null, campaignLevel: null }
    }

    it('accepts attempt stars 1-3 or null and rejects anything else; old attempts without stars still parse', () => {
      for (const stars of [1, 2, 3, null]) expect(puzzleAttemptSummarySchema.parse({ ...attempt, stars }).stars).toBe(stars)
      for (const stars of [0, 4, 2.5]) expect(puzzleAttemptSummarySchema.safeParse({ ...attempt, stars }).success).toBe(false)
      expect(puzzleAttemptSummarySchema.parse(attempt)).not.toHaveProperty('stars')
    })

    it('accepts bestStars 0-3 on progress envelopes and progress items, and both still parse without it', () => {
      for (const bestStars of [0, 3]) {
        expect(puzzleProgressEnvelopeSchema.parse({ ...sampleProgressEnvelope, bestStars }).bestStars).toBe(bestStars)
        expect(userProgressItemSchema.parse({ ...item, bestStars }).bestStars).toBe(bestStars)
      }
      expect(puzzleProgressEnvelopeSchema.safeParse({ ...sampleProgressEnvelope, bestStars: 4 }).success).toBe(false)
      expect(userProgressItemSchema.safeParse({ ...item, bestStars: -1 }).success).toBe(false)
      expect(puzzleProgressEnvelopeSchema.parse(sampleProgressEnvelope)).not.toHaveProperty('bestStars')
      expect(userProgressItemSchema.parse(item)).not.toHaveProperty('bestStars')
    })
  })

  describe('active play time (contract 1.3, additive)', () => {
    const attempt = {
      id: commandId, kind: 'STANDARD', status: 'ACTIVE', startedAt: '2026-11-13T10:00:00.000Z', completedAt: null,
      elapsedTimeSec: 90, hintsUsed: 0, hintTypes: [], answerRevealedAt: null, submissionCount: 0
    }
    const running = { ...attempt, timingMode: 'ACTIVE', activeSince: '2026-11-13T10:58:00.000Z' }

    it('parses attempts with and without the timing fields, including a paused segment', () => {
      expect(puzzleAttemptSummarySchema.parse(attempt)).toEqual(attempt)
      expect(puzzleAttemptSummarySchema.parse(running)).toEqual(running)
      expect(puzzleAttemptSummarySchema.parse({ ...running, activeSince: null }).activeSince).toBeNull()
      expect(puzzleAttemptSummarySchema.parse({ ...attempt, timingMode: 'WALL' }).timingMode).toBe('WALL')
    })

    it('keeps an unknown timing mode (contract 1.5) and rejects a malformed segment start', () => {
      expect(puzzleAttemptSummarySchema.parse({ ...running, timingMode: 'PAUSED' }).timingMode).toBe('PAUSED')
      expect(puzzleAttemptSummarySchema.safeParse({ ...running, activeSince: 'yesterday' }).success).toBe(false)
    })

    it('keeps the 1.2 strict schema of installed apps: old shape parses, timing fields do not', () => {
      expect(legacyAttemptSummarySchema.safeParse(attempt).success).toBe(true)
      expect(legacyAttemptSummarySchema.safeParse(running).success).toBe(false)
    })

    it('validates resume/pause commands and their result envelope', () => {
      for (const type of ['resume', 'pause'] as const) {
        expect(puzzleCommandSchema.safeParse({ type, commandId, baseRevision: 4, payload: { attemptId: commandId } }).success).toBe(true)
        expect(puzzleCommandSchema.safeParse({ type, commandId, baseRevision: 4, payload: { attemptId: commandId, elapsedTimeSec: 1 } }).success).toBe(false)
      }
      const result = { commandId, revision: 4, result: { attempt: running, progress: { ...sampleProgressEnvelope, revision: 4, currentAttempt: running } } }
      expect(puzzleCommandResponseSchema.safeParse({ data: result, meta }).success).toBe(true)
      expect(legacyCommandResultSchema.safeParse(result).success).toBe(false)
      const stripped = { ...result, result: { attempt, progress: { ...result.result.progress, currentAttempt: attempt } } }
      expect(legacyCommandResultSchema.safeParse(stripped).success).toBe(true)
    })
  })
})

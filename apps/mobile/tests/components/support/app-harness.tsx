import React from 'react'
import { render } from '@testing-library/react-native'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { nativeSessionDataSchema } from '@scorelogic/contracts'
import { AppRoot } from '../../../src/ui/navigation/RootStack'
import { SessionClient } from '../../../src/core/session'
import { PuzzleController } from '../../../src/core/controller'
import { LifecycleCoordinator, MobileRuntime } from '../../../src/core/runtime'
import { examplePuzzle } from '../../../src/design/fixtures'
import { markTutorialSeen } from '../../../src/core/tutorial'
import type { Puzzle } from '../../../src/core/types'
import type { Services } from '../../../src/ui/services'
import { envelope, identity, json, origin, progress, random, store, vault } from '../../helpers'

export const statsFixture = { totalSolved: 28, successfulAttempts: 31, totalAttempts: 42, firstTrySolves: 16, assistedSolves: 12, answerReveals: 2, perfectSolves: 16, totalTimeSec: 6720, bestDurationSec: 96 as number | null, solvedEasy: 16, solvedMedium: 9, solvedHard: 3, currentStreak: 4, bestStreak: 7, avgTimeSec: 240 as number | null }

/** Mutable switches a test can flip after the app is open: URL fragments that never answer, and a failing history read. */
export type Switches = { hang: string[]; historyFails: boolean; fail?: Record<string, number> }
type Options = { wrongLogin?: boolean; signedIn?: boolean; /** Signed-in account's username; defaults to Star_Player, null = none chosen yet. */ username?: string | null; stats?: typeof statsFixture | null; supportUrl?: string; switches?: Switches; firstRunTutorial?: boolean; tutorialSeen?: boolean; catalog?: 'missing' }

/** The real app root over a scripted API: Home, stats, history, auth and account deletion. */
export async function openApp(options: Options = {}) {
  const saved = vault(), database = store(), rng = random(), daily = examplePuzzle() as Puzzle
  let user = identity(), loginFails = Boolean(options.wrongLogin)
  if (options.signedIn) { user.user.id = 'account-one'; user.user.email = 'player@example.invalid'; user.user.isAnonymous = false; user.user.username = options.username === undefined ? 'Star_Player' : options.username }
  const takenNames = new Set(['taken_1']), usernameBodies: Record<string, unknown>[] = []
  const stuck: Array<() => void> = []
  const authBodies: Record<string, unknown>[] = [], deleteBodies: Record<string, unknown>[] = [], reads: string[] = []
  const packs = ['BEGINNER', 'EASY', 'MEDIUM', 'HARD', 'EXPERT']
  const catalog = packs.flatMap((pack, index) => Array.from({ length: 30 }, (_, level) => ({ id: `ckscorepuzzlecamp${String(index * 30 + level + 1).padStart(9, '0')}`, contentKey: `campaign:${pack.toLowerCase()}:${level + 1}`, campaignPack: pack, campaignLevel: level + 1, campaignOrder: index * 30 + level + 1, difficulty: 'EASY', effectiveDifficulty: 'EASY', isUnlocked: level === 0 })))
  await saved.set('session', user)
  const client = new SessionClient(origin, saved, rng, nativeSessionDataSchema, async (url, request) => {
    reads.push(url)
    if (options.switches?.hang.some(part => url.includes(part))) return new Promise<Response>((_resolve, reject) => { stuck.push(() => reject(new Error('Test ended while the request was pending.'))) })
    const failing = Object.entries(options.switches?.fail ?? {}).find(([part]) => url.includes(part))
    if (failing) { if (failing[1] === 0) throw new Error('Network request failed'); return json({ error: { code: 'FAILED', message: 'The request failed.' } }, failing[1]) }
    if (url.endsWith('/auth/login') || url.endsWith('/auth/register')) {
      authBodies.push(JSON.parse(String(request?.body)))
      if (loginFails) { loginFails = false; return json({ error: { code: 'INVALID_CREDENTIALS', message: 'Email or password is incorrect.' } }, 401) }
      const body = authBodies.at(-1)!
      if (typeof body.username === 'string' && takenNames.has(body.username.toLowerCase())) return json({ error: { code: 'USERNAME_TAKEN', message: 'This username is taken.', details: { reason: 'TAKEN' } } }, 409)
      user = identity('account-one'); user.user.email = 'player@example.invalid'; user.user.isAnonymous = false; user.user.username = typeof body.username === 'string' ? body.username : url.endsWith('/auth/login') ? 'Star_Player' : null
      return json(envelope(user))
    }
    if (url.includes('/account/username')) {
      if (request?.method === 'POST') {
        const body = JSON.parse(String(request.body)); usernameBodies.push(body)
        if (takenNames.has(String(body.username).toLowerCase())) return json({ error: { code: 'USERNAME_TAKEN', message: 'This username is taken.', details: { reason: 'TAKEN' } } }, 409)
        if (String(body.username).toLowerCase() === 'too_soon') return json({ error: { code: 'USERNAME_CHANGE_TOO_SOON', message: 'You can change your username once every 7 days.', details: { reason: 'COOLDOWN', retryAt: '2026-12-06T10:00:00.000Z' } } }, 409)
        user = { ...user, user: { ...user.user, username: body.username } }
        await saved.set('session', user)
        return json(envelope({ user: user.user }))
      }
      const name = new URL(url).searchParams.get('name') ?? ''
      return json(envelope(!/^[A-Za-z0-9_]{3,20}$/.test(name) ? { available: false, reason: 'INVALID' } : name.toLowerCase() === 'admin' ? { available: false, reason: 'RESERVED' } : takenNames.has(name.toLowerCase()) ? { available: false, reason: 'TAKEN' } : { available: true }))
    }
    if (url.endsWith('/account/delete')) { deleteBodies.push(JSON.parse(String(request?.body))); return json(envelope({ deleted: true })) }
    if (url.endsWith('/puzzles/campaign')) return options.catalog === 'missing' ? json({ error: { code: 'MAINTENANCE', message: 'Levels are unavailable.' } }, 503) : json(envelope({ puzzles: catalog, progress: [] }))
    if (url.includes('/user/progress') && options.switches?.historyFails) return json({ error: { code: 'MAINTENANCE', message: 'History is unavailable.' } }, 503)
    if (url.includes('/user/progress')) return json(envelope({ user: { userId: user.user.id, isAnonymous: user.user.isAnonymous }, progress: { totalStarted: 6, totalCompleted: 2, byStatus: { IN_PROGRESS: 4, COMPLETED: 2, ABANDONED: 0 }, entries: catalog.slice(0, 6).map((item, index) => ({ puzzleId: item.id, status: index < 2 ? 'COMPLETED' : 'IN_PROGRESS', attempts: index + 1, hintsUsed: index, answerRevealed: false, answerRevealedAt: null, timeTakenSec: index < 2 ? 125 : null, completedAt: null, updatedAt: new Date().toISOString(), puzzle: { id: item.id, contentKey: item.contentKey, mode: 'campaign', difficulty: 'EASY', dailyDate: null, campaignOrder: item.campaignOrder, campaignPack: item.campaignPack, campaignLevel: item.campaignLevel } })), pageInfo: { limit: 6, hasMore: false, nextCursor: null } } }))
    if (url.endsWith('/user/stats')) return json(envelope({ user: { userId: user.user.id, isAnonymous: user.user.isAnonymous }, stats: options.stats === undefined ? statsFixture : options.stats }))
    return json(envelope({ puzzle: daily, progress: progress(daily) }))
  })
  if (options.tutorialSeen) await markTutorialSeen(database, user.user.id)
  const controller = new PuzzleController(client, database, rng), runtime = new MobileRuntime(client, database, controller)
  await runtime.start()
  const services: Services = { client, controller, runtime, lifecycle: new LifecycleCoordinator(controller), config: { apiOrigin: origin, webOrigin: origin, scheme: 'scorelogic-dev', supportUrl: options.supportUrl, firstRunTutorial: options.firstRunTutorial } }
  const view = await render(<SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, bottom: 0, left: 0, right: 0 } }}><AppRoot services={services} /></SafeAreaProvider>)
  return { services, database, authBodies, deleteBodies, usernameBodies, reads, close: async () => { await view.unmount(); controller.dispose(); stuck.forEach(release => release()) } }
}

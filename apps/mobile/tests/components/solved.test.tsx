import React from 'react'
import { AccessibilityInfo, Share } from 'react-native'
import * as Clipboard from 'expo-clipboard'
import * as Haptics from 'expo-haptics'
import { act, render, screen, userEvent, waitFor, within } from '@testing-library/react-native'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { nativeSessionDataSchema } from '@scorelogic/contracts'
import { AppRoot } from '../../src/ui/navigation/RootStack'
import { AttemptSummary, isNewBest, isPerfect } from '../../src/ui/screens/solved/AttemptSummary'
import { SessionClient } from '../../src/core/session'
import { PuzzleController } from '../../src/core/controller'
import { LifecycleCoordinator, MobileRuntime } from '../../src/core/runtime'
import { examplePuzzle, exampleScores } from '../../src/design/fixtures'
import { color } from '../../src/ui/theme/tokens'
import type { Puzzle } from '../../src/core/types'
import type { Services } from '../../src/ui/services'
import { clone, envelope, identity, json, origin, progress, puzzle as basePuzzle, random, store, vault } from '../helpers'

beforeEach(() => {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false)
  jest.spyOn(AccessibilityInfo, 'addEventListener').mockReturnValue({ remove: jest.fn() })
})
afterEach(() => { jest.restoreAllMocks(); jest.clearAllMocks() })

const packs = ['BEGINNER', 'EASY', 'MEDIUM', 'HARD', 'EXPERT'] as const
const dailyId = examplePuzzle().id
const iso = () => new Date().toISOString()

type Options = {
  /** 0-based position in the 150-level campaign; omit for the daily puzzle. */
  level?: number
  /** Whether the level after `level` is unlocked in the catalog. */
  nextUnlocked?: boolean
  hints?: number
  best?: 'self' | 'earlier'
  /** Stars the fake server awards on a correct Check, and the best it reports alongside. */
  stars?: { current: number; best: number }
}

/**
 * A fake server for one player. Campaign puzzles are served by id, so Next level can really open the next board.
 * Correct Check solves with 125 s; Reveal fills the answers and ends the attempt as REVEALED.
 */
async function play(options: Options = {}) {
  const catalog = packs.flatMap((pack, index) => Array.from({ length: 30 }, (_, level) => ({
    id: `ckscorepuzzlecamp${String(index * 30 + level + 1).padStart(9, '0')}`, contentKey: `campaign:${pack.toLowerCase()}:${level + 1}`, campaignPack: pack, campaignLevel: level + 1,
    campaignOrder: index * 30 + level + 1, difficulty: 'EASY', effectiveDifficulty: 'EASY', isUnlocked: false,
  })))
  const current = options.level ?? -1
  catalog.forEach((item, index) => { item.isUnlocked = current >= 0 && (index <= current || (index === current + 1 && Boolean(options.nextUnlocked))) })
  const startId = current >= 0 ? catalog[current].id : dailyId
  const boards = new Map<string, { puzzle: Puzzle; progress: ReturnType<typeof progress> }>()
  const board = (id: string) => {
    if (!boards.has(id)) {
      const item = catalog.find(entry => entry.id === id), made = examplePuzzle(id) as Puzzle
      if (item) Object.assign(made, { mode: 'campaign', dailyDate: null, campaignPack: item.campaignPack, campaignLevel: item.campaignLevel, campaignOrder: item.campaignOrder })
      const canonical = progress(made)
      if (id === startId && options.hints) canonical.hintsUsed = canonical.currentAttempt!.hintsUsed = canonical.currentState!.hintsUsed = options.hints
      boards.set(id, { puzzle: made, progress: canonical })
    }
    return boards.get(id)!
  }
  const server = { commands: [] as string[], correct: true, catalogHits: 0 }
  const saved = vault(), database = store(), rng = random()
  await saved.set('session', identity())
  if (current >= 0) await saved.set('auth-return', { target: startId })
  const client = new SessionClient(origin, saved, rng, nativeSessionDataSchema, async (url, request) => {
    const path = new URL(url).pathname.replace('/api/v1', '')
    if (path === '/puzzles/campaign') { server.catalogHits++; return json(envelope({ puzzles: catalog, progress: [] })) }
    const id = path === '/puzzles/daily' ? dailyId : path.split('/')[2], { puzzle, progress: canonical } = board(id)
    if (path.endsWith('/commands')) {
      const body = JSON.parse(String(request?.body))
      server.commands.push(body.type)
      canonical.revision++
      const state = canonical.currentState!, attempt = canonical.currentAttempt!
      const result: Record<string, unknown> = {}
      if (body.type === 'progress') canonical.currentState = clone(body.payload.progress)
      if (body.type === 'submit') {
        state.inputs = clone(body.payload.inputs)
        result.isCorrect = server.correct
        if (server.correct) {
          Object.assign(attempt, { status: 'SOLVED', elapsedTimeSec: 125, completedAt: iso(), submissionCount: 1 }, options.stars ? { stars: options.stars.current } : {})
          if (options.stars) canonical.bestStars = options.stars.best
          Object.assign(canonical, { status: 'COMPLETED', timeTakenSec: 125, completedAt: iso() })
          canonical.firstAttempt ??= clone(attempt)
          canonical.bestAttempt = options.best === 'earlier' ? { ...clone(attempt), id: '44444444-4444-4444-8444-444444444444', elapsedTimeSec: 60 } : clone(attempt)
        } else result.feedback = { mode: 'CORRECTNESS_ONLY', message: '', wrongMatchIds: [], wrongCells: [], wrongOutcomeMatchIds: [], errorCount: null, violations: [] }
      }
      if (body.type === 'reveal') {
        attempt.status = 'REVEALED'; canonical.answerRevealed = state.answerRevealed = true
        puzzle.matches.forEach((match, index) => { state.inputs[match.id] = { home: exampleScores[index][0], away: exampleScores[index][1] } })
      }
      if (body.type === 'attempt' && body.payload.forceNew) {
        canonical.currentAttempt = { ...attempt, id: '55555555-5555-4555-8555-555555555555', kind: 'REPLAY', status: 'ACTIVE', elapsedTimeSec: 0, hintsUsed: 0, completedAt: null }
        canonical.currentState = { ...state, inputs: progress(puzzle).currentState!.inputs, revealedCells: [], hintsUsed: 0, answerRevealed: false }
      }
      return json(envelope({ commandId: body.commandId, revision: canonical.revision, result: { progress: clone(canonical), ...result } }))
    }
    return json(envelope({ puzzle, progress: canonical }))
  })
  const controller = new PuzzleController(client, database, rng), runtime = new MobileRuntime(client, database, controller)
  await runtime.start()
  const services: Services = { controller, runtime, client, lifecycle: new LifecycleCoordinator(controller), config: { apiOrigin: origin, webOrigin: origin, scheme: 'scorelogic-dev' } }
  const view = await render(<SafeAreaProvider><AppRoot services={services} /></SafeAreaProvider>)
  if (current < 0) await userEvent.press(screen.getByRole('button', { name: 'Play' }))
  await screen.findByTestId('game-screen')
  await waitFor(() => expect(controller.getSnapshot().loading).toBe(false))
  const solve = async () => { await userEvent.press(screen.getByRole('button', { name: 'Check' })); return screen.findByTestId('solved-screen') }
  const reveal = async () => {
    await userEvent.press(screen.getByRole('button', { name: 'More' }))
    await userEvent.press(within(screen.getByTestId('more-sheet')).getByRole('button', { name: 'Reveal answer' }))
    await userEvent.press(within(await screen.findByTestId('reveal-sheet')).getByRole('button', { name: 'Reveal answer' }))
    await screen.findByTestId('revealed-panel')
  }
  // The absence of "Next level" only means something once the catalog response has been served and rendered.
  const catalogLoaded = async () => {
    await waitFor(() => expect(server.catalogHits).toBeGreaterThan(0))
    await act(async () => { await new Promise(done => setTimeout(done, 0)) })
  }
  const success = () => jest.mocked(Haptics.notificationAsync).mock.calls.filter(call => call[0] === Haptics.NotificationFeedbackType.Success).length
  return { services, server, catalog, solve, reveal, catalogLoaded, success, close: async () => { await act(async () => { await controller.onBackground() }); await view.unmount(); controller.dispose() } }
}

function attemptProgress(kind: 'STANDARD' | 'REPLAY') {
  const current = progress(basePuzzle())
  current.currentAttempt!.kind = kind
  current.currentAttempt!.status = 'SOLVED'
  current.currentAttempt!.elapsedTimeSec = 75
  current.timeTakenSec = 90
  current.firstAttempt = { ...current.currentAttempt!, id: 'first', kind: 'STANDARD', status: 'SOLVED', elapsedTimeSec: 90 }
  current.bestAttempt = { ...current.firstAttempt, id: 'best', elapsedTimeSec: 60, hintsUsed: 1 }
  return current
}

test('replay distinguishes current, official, first and best results without replacing them', async () => {
  await render(<AttemptSummary progress={attemptProgress('REPLAY')} />)
  expect(screen.getByText('Replay attempt')).toBeOnTheScreen()
  expect(screen.getByLabelText('Replay attempt 01:15')).toBeOnTheScreen()
  expect(screen.getByLabelText('Official result 01:30')).toBeOnTheScreen()
  expect(screen.getByLabelText('First attempt 01:30')).toBeOnTheScreen()
  expect(screen.getByLabelText('Best solved attempt 01:00 · 1 hint')).toBeOnTheScreen()
  expect(screen.getByText('Your saved completion and unlocked levels stay protected.')).toBeOnTheScreen()
})

test('PERFECT needs zero hints and no reveal; NEW BEST needs the current attempt to be the best', () => {
  const solved = attemptProgress('STANDARD')
  expect(isPerfect(solved)).toBe(true)
  expect(isPerfect({ ...solved, currentAttempt: { ...solved.currentAttempt!, hintsUsed: 1 } })).toBe(false)
  expect(isPerfect({ ...solved, answerRevealed: true })).toBe(false)
  expect(isPerfect({ ...solved, currentAttempt: { ...solved.currentAttempt!, status: 'REVEALED' } })).toBe(false)
  expect(isNewBest(solved)).toBe(false)
  expect(isNewBest({ ...solved, bestAttempt: { ...solved.bestAttempt!, id: solved.currentAttempt!.id } })).toBe(true)
  expect(isNewBest({ ...solved, bestAttempt: null })).toBe(false)
})

test('a daily solve shows "Restart" and no "Next level", with one success haptic and the tick', async () => {
  const h = await play()
  try {
    const solved = within(await h.solve())
    expect(solved.getByText('Solved!')).toBeOnTheScreen()
    expect(solved.getByLabelText('Time 02:05')).toBeOnTheScreen()
    expect(screen.getByTestId('solved-tick', { includeHiddenElements: true })).toBeOnTheScreen()
    expect(screen.getByRole('button', { name: 'Restart' })).toBeOnTheScreen()
    expect(screen.queryByText('Back home')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Next level' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Share' })).toBeOnTheScreen()
    expect(h.success()).toBe(1)
    await userEvent.press(screen.getByRole('button', { name: 'Copy invitation' }))
    expect(h.success()).toBe(1)
  } finally { await h.close() }
})

test('a daily solve plays 24 confetti pieces in the brand colours', async () => {
  const h = await play()
  try {
    await h.solve()
    const pieces = await screen.findAllByTestId('confetti-piece', { includeHiddenElements: true })
    expect(pieces).toHaveLength(24)
    const colours = new Set(pieces.map(piece => (piece.props.style.flat?.(3) ?? [piece.props.style]).map((entry: { backgroundColor?: string }) => entry?.backgroundColor).find(Boolean)))
    expect([...colours].sort()).toEqual([color.lime, color.field, color.card, '#CFE6C4'].sort())
  } finally { await h.close() }
})

test('reduced motion shows the tick without confetti', async () => {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true)
  const h = await play()
  try {
    await h.solve()
    expect(screen.getByTestId('solved-tick', { includeHiddenElements: true })).toBeOnTheScreen()
    await act(async () => { await Promise.resolve() })
    expect(screen.queryByTestId('confetti', { includeHiddenElements: true })).toBeNull()
    expect(screen.queryAllByTestId('confetti-piece', { includeHiddenElements: true })).toHaveLength(0)
    expect(h.success()).toBe(1)
  } finally { await h.close() }
})

test('campaign shows "Next level" and opens the next board', async () => {
  const h = await play({ level: 0, nextUnlocked: true })
  try {
    await h.solve()
    await userEvent.press(await screen.findByRole('button', { name: 'Next level' }))
    expect(await screen.findByText('Beginner · Level 2')).toBeOnTheScreen()
    expect(screen.queryByTestId('solved-screen')).toBeNull()
    expect(h.services.controller.getSnapshot().data!.data.puzzle.id).toBe(h.catalog[1].id)
  } finally { await h.close() }
})

test('Next level crosses a pack boundary but never bypasses a locked neighbour', async () => {
  const boundary = await play({ level: 29, nextUnlocked: true })
  try {
    await boundary.solve()
    await userEvent.press(await screen.findByRole('button', { name: 'Next level' }))
    expect(await screen.findByText('Easy · Level 1')).toBeOnTheScreen()
  } finally { await boundary.close() }
  const locked = await play({ level: 29, nextUnlocked: false })
  try {
    await locked.solve()
    await locked.catalogLoaded()
    expect(screen.queryByRole('button', { name: 'Next level' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Restart' })).toBeOnTheScreen()
  } finally { await locked.close() }
})

test('the PERFECT badge shows only for zero hints; NEW BEST only when this attempt is the best', async () => {
  const perfect = await play({ hints: 0 })
  try {
    await perfect.solve()
    expect(screen.getByText('PERFECT')).toBeOnTheScreen()
    expect(screen.getByText('NEW BEST')).toBeOnTheScreen()
  } finally { await perfect.close() }
  const assisted = await play({ hints: 2, best: 'earlier' })
  try {
    await assisted.solve()
    expect(screen.queryByText('PERFECT')).toBeNull()
    expect(screen.queryByText('NEW BEST')).toBeNull()
    expect(screen.getByLabelText('Best solved attempt 01:00 · 2 hints')).toBeOnTheScreen()
  } finally { await assisted.close() }
})

test('share failure keeps a selectable invitation with official attempt values and no notes', async () => {
  const h = await play({ hints: 2 })
  const share = jest.spyOn(Share, 'share').mockRejectedValueOnce(new Error('unavailable')).mockResolvedValue({ action: Share.dismissedAction, activityType: undefined })
  try {
    await h.solve()
    await userEvent.press(screen.getByRole('button', { name: 'Share' }))
    expect(await screen.findByText(/Could not open sharing. Select and copy/)).toBeOnTheScreen()
    const text = screen.getByLabelText('Your puzzle invitation')
    expect(text.props.selectable).toBe(true)
    expect(text.props.children).toContain('Solved in 02:05 · 2 hints')
    expect(text.props.children).toContain(`/puzzles/${dailyId}`)
    await userEvent.press(screen.getByRole('button', { name: 'Share' }))
    await waitFor(() => expect(share).toHaveBeenCalledTimes(2))
    expect(h.services.controller.getSnapshot().data!.data.progress!.currentAttempt!.status).toBe('SOLVED')
  } finally { await h.close() }
})

test('copy invitation uses an explicit clipboard write and reports failures without changing progress', async () => {
  const h = await play({ hints: 2 })
  const copy = jest.mocked(Clipboard.setStringAsync)
  copy.mockClear(); copy.mockResolvedValueOnce(true).mockRejectedValueOnce(new Error('clipboard unavailable')).mockResolvedValueOnce(false)
  try {
    await h.solve()
    await userEvent.press(screen.getByRole('button', { name: 'Copy invitation' }))
    expect(await screen.findByText('Invitation copied. Paste it to challenge a friend.')).toBeOnTheScreen()
    expect(copy.mock.calls[0][0]).toContain('Solved in 02:05 · 2 hints')
    await userEvent.press(screen.getByRole('button', { name: 'Copy invitation' }))
    expect(await screen.findByText('Could not copy. Use Share or select the invitation text.')).toBeOnTheScreen()
    await userEvent.press(screen.getByRole('button', { name: 'Copy invitation' }))
    expect(await screen.findByText('Could not copy. Use Share or select the invitation text.')).toBeOnTheScreen()
    expect(copy).toHaveBeenCalledTimes(3)
    expect(h.services.controller.getSnapshot().data!.data.progress!.currentAttempt!.status).toBe('SOLVED')
  } finally { await h.close() }
})

test('after Reveal the board stays read-only with answer cells and the revealed panel; Solved is never opened', async () => {
  const h = await play()
  try {
    await h.reveal()
    expect(screen.getByTestId('game-screen')).toBeOnTheScreen()
    expect(screen.queryByTestId('solved-screen')).toBeNull()
    expect(screen.queryByTestId('confetti', { includeHiddenElements: true })).toBeNull()
    expect(screen.queryByTestId('game-dock')).toBeNull()
    expect(screen.queryByText('PERFECT')).toBeNull()
    expect(within(screen.getByTestId('revealed-panel')).getByText('Answer revealed · not counted as solved')).toBeOnTheScreen()
    expect(within(screen.getByTestId('revealed-panel')).getByRole('button', { name: 'Restart' })).toBeOnTheScreen()
    expect(within(screen.getByTestId('revealed-panel')).queryByRole('button', { name: 'Back home' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Next level' })).toBeNull()
    const cell = screen.getByRole('button', { name: 'Northbank home score against Rovers, 1, answer' })
    expect(cell).toBeDisabled()
    expect(cell).toHaveStyle({ backgroundColor: color.card })
    expect(within(cell).getByText('ANSWER', { includeHiddenElements: true })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /needs another look|, entered$/ })).toBeNull()
    expect(h.success()).toBe(0)
    expect(Haptics.impactAsync).toHaveBeenCalledWith(Haptics.ImpactFeedbackStyle.Medium)
  } finally { await h.close() }
})

test('a revealed board offers only "Restart", even when the next level is open', async () => {
  const h = await play({ level: 4, nextUnlocked: true })
  try {
    await h.reveal()
    await h.catalogLoaded()
    expect(screen.queryByRole('button', { name: 'Next level' })).toBeNull()
    await userEvent.press(within(screen.getByTestId('revealed-panel')).getByRole('button', { name: 'Restart' }))
    await waitFor(() => expect(h.server.commands.filter(type => type === 'reveal' || type === 'attempt')).toEqual(['reveal', 'attempt']))
    await waitFor(() => expect(screen.queryByTestId('revealed-panel')).toBeNull())
    expect(screen.getByTestId('game-dock')).toBeOnTheScreen()
    expect(h.services.controller.getSnapshot().data!.data.progress!.currentAttempt).toMatchObject({ kind: 'REPLAY', status: 'ACTIVE' })
  } finally { await h.close() }
})

test('a solved campaign level shows "Next level" and "Restart" side by side; Restart starts a fresh attempt on the same board', async () => {
  const h = await play({ level: 0, nextUnlocked: true })
  try {
    await h.solve()
    const next = await screen.findByRole('button', { name: 'Next level' })
    const row = within(screen.getByTestId('solved-primary-actions'))
    expect(row.getByRole('button', { name: 'Restart' })).toBeOnTheScreen()
    expect(row.getByRole('button', { name: 'Next level' })).toBe(next)
    await userEvent.press(screen.getByRole('button', { name: 'Restart' }))
    expect(await screen.findByTestId('game-dock')).toBeOnTheScreen()
    expect(screen.queryByTestId('solved-screen')).toBeNull()
    expect(screen.getByText('Beginner · Level 1')).toBeOnTheScreen()
    await waitFor(() => expect(h.server.commands.filter(type => type === 'attempt')).toHaveLength(1))
    expect(h.services.controller.getSnapshot().data!.data.progress!.currentAttempt).toMatchObject({ kind: 'REPLAY', status: 'ACTIVE' })
  } finally { await h.close() }
})

test('the solved screen keeps a way home in its top bar', async () => {
  const h = await play()
  try {
    await h.solve()
    await userEvent.press(screen.getByRole('button', { name: 'Close and go home' }))
    expect(await screen.findByTestId('home-screen')).toBeOnTheScreen()
  } finally { await h.close() }
})

test('closing the Reveal confirmation after More returns screen reader focus to the More button', async () => {
  const focus = jest.spyOn(AccessibilityInfo, 'setAccessibilityFocus').mockImplementation(() => undefined)
  const tags = new Map<unknown, number>()
  const rn = require('react-native')
  jest.spyOn(rn, 'findNodeHandle').mockImplementation((node: unknown) => node ? (tags.get(node) ?? (tags.set(node, tags.size + 1), tags.size)) : null)
  const h = await play()
  try {
    await userEvent.press(screen.getByRole('button', { name: 'More' }))
    await userEvent.press(within(screen.getByTestId('more-sheet')).getByRole('button', { name: 'Reveal answer' }))
    await userEvent.press(within(await screen.findByTestId('reveal-sheet')).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByTestId('reveal-sheet')).toBeNull())
    await waitFor(() => {
      const last = focus.mock.calls.at(-1)![0]
      const node = [...tags.entries()].find(([, tag]) => tag === last)![0] as { props: { accessibilityLabel?: string } }
      expect(node.props.accessibilityLabel).toBe('More')
    })
    await userEvent.press(screen.getByRole('button', { name: 'More' }))
    await userEvent.press(within(screen.getByTestId('more-sheet')).getByRole('button', { name: 'Start new attempt' }))
    await userEvent.press(within(await screen.findByTestId('replay-sheet')).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByTestId('replay-sheet')).toBeNull())
    await waitFor(() => {
      const last = focus.mock.calls.at(-1)![0]
      const node = [...tags.entries()].find(([, tag]) => tag === last)![0] as { props: { accessibilityLabel?: string } }
      expect(node.props.accessibilityLabel).toBe('More')
    })
  } finally { await h.close() }
})

test('the solved screen shows the attempt stars, and the best when a replay earned fewer', async () => {
  const h = await play({ stars: { current: 2, best: 2 } })
  try {
    await h.solve()
    expect(screen.getByLabelText('2 of 3 stars')).toBeOnTheScreen()
    expect(screen.queryByText(/^Best:/)).toBeNull()
  } finally { await h.close() }
  const replay = await play({ stars: { current: 1, best: 3 } })
  try {
    await replay.solve()
    expect(screen.getByLabelText('1 of 3 stars')).toBeOnTheScreen()
    expect(screen.getByText('Best: 3 stars')).toBeOnTheScreen()
  } finally { await replay.close() }
})

test('without stars from the server the solved screen shows no star row', async () => {
  const h = await play()
  try {
    await h.solve()
    expect(screen.queryByLabelText(/of 3 stars$/)).toBeNull()
  } finally { await h.close() }
})

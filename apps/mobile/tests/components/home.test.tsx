import React from 'react'
import { AccessibilityInfo, StyleSheet } from 'react-native'
import { act, render, screen, userEvent, waitFor, within } from '@testing-library/react-native'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { nativeSessionDataSchema } from '@scorelogic/contracts'
import { AppRoot } from '../../src/ui/navigation/RootStack'
import { SessionClient } from '../../src/core/session'
import { PuzzleController } from '../../src/core/controller'
import { LifecycleCoordinator, MobileRuntime } from '../../src/core/runtime'
import { emptySnapshot } from '../../src/core/puzzle'
import { examplePuzzle } from '../../src/design/fixtures'
import type { Puzzle } from '../../src/core/types'
import type { Services } from '../../src/ui/services'
import { clone, envelope, identity, json, origin, progress, random, store, vault } from '../helpers'

beforeEach(() => {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false)
  jest.spyOn(AccessibilityInfo, 'addEventListener').mockReturnValue({ remove: jest.fn() })
})
afterEach(() => { jest.restoreAllMocks(); jest.clearAllMocks() })

const packs = ['BEGINNER', 'EASY', 'MEDIUM', 'HARD', 'EXPERT'] as const
const dailyId = examplePuzzle().id

type Options = {
  /** Beginner levels solved (1..n). */
  solved?: number
  /** Best stars the server reports for solved levels 1..n, in order; omitted levels have no bestStars (older server). */
  stars?: number[]
  /** Beginner levels unlocked (1..n); defaults to solved + 1. */
  unlocked?: number
  /** Seed a half-played Beginner level 9 draft, as the player left it. */
  draft?: boolean
  dailySolved?: boolean
  insetTop?: number
}

async function open(options: Options = {}) {
  const solved = options.solved ?? 0, unlocked = options.unlocked ?? solved + 1
  const catalog = packs.flatMap((pack, index) => Array.from({ length: 30 }, (_, level) => ({
    id: `ckscorepuzzlecamp${String(index * 30 + level + 1).padStart(9, '0')}`, contentKey: `campaign:${pack.toLowerCase()}:${level + 1}`, campaignPack: pack, campaignLevel: level + 1,
    campaignOrder: index * 30 + level + 1, difficulty: 'EASY', effectiveDifficulty: 'EASY', isUnlocked: index === 0 && level < unlocked,
  })))
  const done = catalog.slice(0, solved).map((item, index) => ({
    puzzleId: item.id, status: 'COMPLETED', attempts: 1, hintsUsed: 0, answerRevealed: false, answerRevealedAt: null, timeTakenSec: 100 + index * 12, completedAt: null, updatedAt: new Date().toISOString(),
    ...(options.stars?.[index] !== undefined ? { bestStars: options.stars[index] } : {}),
    puzzle: { id: item.id, contentKey: item.contentKey, mode: 'campaign', difficulty: 'EASY', dailyDate: null, campaignOrder: item.campaignOrder, campaignPack: item.campaignPack, campaignLevel: item.campaignLevel },
  }))
  const campaignPuzzle = (id: string) => {
    const item = catalog.find(entry => entry.id === id)!, made = examplePuzzle(id) as Puzzle
    return Object.assign(made, { mode: 'campaign', dailyDate: null, campaignPack: item.campaignPack, campaignLevel: item.campaignLevel, campaignOrder: item.campaignOrder })
  }
  const dailyProgress = progress(examplePuzzle(dailyId) as Puzzle)
  if (options.dailySolved) {
    Object.assign(dailyProgress.currentAttempt!, { status: 'SOLVED', elapsedTimeSec: 125 })
    Object.assign(dailyProgress, { status: 'COMPLETED', timeTakenSec: 125 })
  }
  const reads: string[] = [], commands: { type: string; payload: Record<string, unknown> }[] = []
  // Campaign boards on the fake server: a solved level holds its SOLVED attempt with a filled board until a replay replaces it.
  const boards = new Map<string, ReturnType<typeof progress>>()
  const board = (id: string) => {
    if (!boards.has(id)) {
      const made = campaignPuzzle(id), saved = progress(made)
      if (catalog.findIndex(entry => entry.id === id) < solved) {
        Object.assign(saved.currentAttempt!, { status: 'SOLVED', elapsedTimeSec: 100 })
        Object.assign(saved, { status: 'COMPLETED', timeTakenSec: 100 })
        for (const match of made.matches) saved.currentState!.inputs[match.id] = { home: 1, away: 1 }
      }
      boards.set(id, saved)
    }
    return boards.get(id)!
  }
  const saved = vault(), database = store(), rng = random()
  await saved.set('session', identity())
  if (options.draft) {
    const item = catalog[8], made = campaignPuzzle(item.id), started = progress(made)
    const snapshot = emptySnapshot(made)
    snapshot.inputs.m1 = { home: 2, away: 1 }
    Object.assign(snapshot, { updatedAt: new Date().toISOString(), elapsedTimeSec: 252 })
    await database.savePuzzle('guest-one', item.id, envelope({ puzzle: made, progress: started }))
    await database.saveDraft({ owner: 'guest-one', puzzleId: item.id, attemptId: started.currentAttempt!.id, revision: 1, snapshot, dirty: false })
  }
  const client = new SessionClient(origin, saved, rng, nativeSessionDataSchema, async (url, request) => {
    reads.push(url)
    const path = new URL(url).pathname.replace('/api/v1', '')
    const commandFor = catalog.find(entry => path === `/puzzles/${entry.id}/commands`)
    if (commandFor) {
      const body = JSON.parse(String(request?.body)), made = campaignPuzzle(commandFor.id)
      commands.push({ type: body.type, payload: body.payload })
      // Active-time commands never move the board revision.
      let next = clone(board(commandFor.id)); if (body.type !== 'resume' && body.type !== 'pause') next.revision++
      if (body.type === 'attempt' && body.payload.forceNew) {
        const fresh = progress(made, next.revision)
        Object.assign(fresh.currentAttempt!, { id: '33333333-3333-4333-8333-333333333333', kind: 'REPLAY' })
        Object.assign(fresh, { status: next.status, timeTakenSec: next.timeTakenSec, firstAttempt: next.currentAttempt, bestAttempt: next.currentAttempt })
        next = fresh
      }
      if (body.type === 'submit') { next.currentAttempt!.status = 'SOLVED'; next.status = 'COMPLETED' }
      if (body.type === 'reveal') { next.currentAttempt!.status = 'REVEALED'; next.answerRevealed = next.currentState!.answerRevealed = true }
      boards.set(commandFor.id, next)
      if (body.type === 'submit') return json(envelope({ commandId: body.commandId, revision: next.revision, result: { progress: next, isCorrect: true } }))
      return json(envelope({ commandId: body.commandId, revision: next.revision, result: { progress: next } }))
    }
    if (path === '/puzzles/campaign') return json(envelope({ puzzles: catalog, progress: done }))
    if (path === '/puzzles/daily' || path === `/puzzles/${dailyId}`) return json(envelope({ puzzle: examplePuzzle(dailyId), progress: clone(dailyProgress) }))
    const item = catalog.find(entry => path.endsWith(`/${entry.id}`))
    if (item) return json(envelope({ puzzle: campaignPuzzle(item.id), progress: clone(board(item.id)) }))
    return json({ error: { code: 'NOT_FOUND', message: 'No such puzzle.' } }, 404)
  })
  const controller = new PuzzleController(client, database, rng), runtime = new MobileRuntime(client, database, controller)
  await runtime.start()
  const services: Services = { controller, runtime, client, lifecycle: new LifecycleCoordinator(controller), config: { apiOrigin: origin, webOrigin: origin, scheme: 'scorelogic-dev' } }
  const insets = { top: options.insetTop ?? 0, bottom: 0, left: 0, right: 0 }
  const view = await render(<SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets }}><AppRoot services={services} /></SafeAreaProvider>)
  /** Board commands only: the resume/pause active-time commands are covered by their own tests. */
  const moves = () => commands.filter(command => command.type !== 'resume' && command.type !== 'pause')
  return { services, catalog, reads, commands, moves, close: async () => { await view.unmount(); controller.dispose() } }
}

test('Home previews the public daily without starting an attempt', async () => {
  const h = await open()
  try {
    expect(await screen.findByText('TODAY · 20 NOV')).toBeVisible()
    expect(within(screen.getByTestId('daily-card')).getByText('Medium')).toBeVisible()
    expect(h.reads.some(url => url.endsWith('/commands'))).toBe(false)
    expect(h.reads.some(url => url.includes('/attempt'))).toBe(false)
  } finally { await h.close() }
})

test('with a draft, Continue and Daily sit side by side; without one, Daily is a wide strip', async () => {
  const withDraft = await open({ draft: true, solved: 8 })
  try {
    expect(await screen.findByTestId('continue-card')).toBeVisible()
    expect(screen.getByTestId('daily-card')).toBeVisible()
    expect(screen.getByText(/Level 9/)).toBeVisible()
    expect(screen.getByText('04:12 · 3 of 6 matches')).toBeVisible()
    const bar = within(screen.getByTestId('continue-card')).getByTestId('continue-progress')
    expect(bar.props.accessibilityValue).toEqual({ min: 0, max: 100, now: 50 })
    // The old four mini score boxes are gone from both cards.
    expect(within(screen.getByTestId('continue-card')).queryByText('–')).toBeNull()
    expect(within(screen.getByTestId('daily-card')).queryByText('–')).toBeNull()
    expect(within(screen.getByTestId('daily-card')).getByText('Medium')).toBeVisible()
    expect(within(screen.getByTestId('daily-card')).getByText('6 matches')).toBeVisible()
    await userEvent.press(screen.getByRole('button', { name: 'Resume' }))
    await waitFor(() => expect(withDraft.services.controller.target).toBe(withDraft.catalog[8].id))
  } finally { await withDraft.close() }
  const without = await open({ solved: 8 })
  try {
    expect(await screen.findByTestId('daily-card')).toBeVisible()
    expect(screen.queryByTestId('continue-card')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Resume' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Play' })).toBeVisible()
    expect(within(screen.getByTestId('daily-card')).getByText('6 matches')).toBeVisible()
  } finally { await without.close() }
})

test('solved daily shows its time and a tick instead of Play', async () => {
  const h = await open({ dailySolved: true })
  try {
    const card = await screen.findByRole('button', { name: 'Daily puzzle solved in 02:05. View result' })
    expect(screen.queryByRole('button', { name: 'Play' })).toBeNull()
    expect(screen.getByText('02:05')).toBeVisible()
    await userEvent.press(card)
    expect(await screen.findByTestId('solved-screen')).toBeVisible()
    expect(h.reads.some(url => url.endsWith('/commands'))).toBe(false)
  } finally { await h.close() }
})

test('five packs show progress and open the Pack screen', async () => {
  const h = await open({ solved: 8 })
  try {
    expect(await screen.findByRole('button', { name: 'Beginner pack, 8 of 30 solved' })).toBeVisible()
    for (const name of ['Easy', 'Medium', 'Hard', 'Expert']) expect(screen.getByRole('button', { name: `${name} pack, 0 of 30 solved` })).toBeVisible()
    expect(screen.getByText('8 / 150')).toBeVisible()
    await userEvent.press(screen.getByRole('button', { name: 'Beginner pack, 8 of 30 solved' }))
    expect(await screen.findByTestId('pack-screen')).toBeVisible()
    expect(screen.getByLabelText('Solved 8/30')).toBeVisible()
    expect(screen.getByLabelText('Best 01:40')).toBeVisible()
    expect(screen.getByLabelText('Left 22')).toBeVisible()
  } finally { await h.close() }
})

test('five packs show thirty levels; locked levels explain access without opening a puzzle', async () => {
  const h = await open()
  try {
    await userEvent.press(await screen.findByRole('button', { name: /^Expert pack/ }))
    await screen.findByRole('button', { name: 'Level 1, locked' })
    expect(screen.getAllByRole('button', { name: /^Level \d+, (solved|next|open|locked)$/ })).toHaveLength(30)
    const before = h.reads.length
    await userEvent.press(screen.getByRole('button', { name: 'Level 2, locked' }))
    expect(await screen.findByText(/Solve level 1 in this pack to unlock level 2/)).toBeOnTheScreen()
    expect(screen.queryByTestId('game-screen')).toBeNull()
    expect(h.reads.length).toBe(before)
    expect(h.services.controller.target).not.toMatch(/camp/)
  } finally { await h.close() }
})

test('Play level N opens the next level', async () => {
  const h = await open({ solved: 8 })
  try {
    await userEvent.press(await screen.findByRole('button', { name: /^Beginner pack/ }))
    expect(await screen.findByRole('button', { name: 'Level 9, next' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Level 1, solved' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Level 10, locked' })).toBeVisible()
    await userEvent.press(screen.getByRole('button', { name: 'Play level 9' }))
    await waitFor(() => expect(h.services.controller.target).toBe(h.catalog[8].id))
    expect(await screen.findByTestId('game-screen')).toBeVisible()
  } finally { await h.close() }
})

test('tapping a solved level starts one replay and opens an empty, editable board', async () => {
  const h = await open({ solved: 8 })
  try {
    await userEvent.press(await screen.findByRole('button', { name: /^Beginner pack/ }))
    await userEvent.press(await screen.findByRole('button', { name: 'Level 1, solved' }))
    expect(await screen.findByTestId('game-screen')).toBeOnTheScreen()
    await waitFor(() => expect(h.services.controller.getSnapshot().pending).toBe(false))
    expect(h.moves().map(command => command.type)).toEqual(['attempt'])
    expect(h.moves()[0].payload).toEqual({ kind: 'REPLAY', forceNew: true })
    const attempt = h.services.controller.getSnapshot().data!.data.progress!.currentAttempt!
    expect(attempt).toMatchObject({ kind: 'REPLAY', status: 'ACTIVE' })
    const empty = screen.getAllByRole('button', { name: 'Northbank home score against Rovers, empty, entered' })[0]
    await userEvent.press(empty)
    expect(screen.getByRole('button', { name: '2' })).toBeEnabled()
    await userEvent.press(screen.getByRole('button', { name: '2' }))
    expect(h.services.controller.getSnapshot().draft!.snapshot.inputs.m1.home).toBe(2)
    expect(h.moves()).toHaveLength(1)
  } finally { await h.close() }
})

/** Opens solved Beginner level 1 and waits for its replay attempt to arrive. */
async function openReplay(h: Awaited<ReturnType<typeof open>>) {
  await userEvent.press(await screen.findByRole('button', { name: /^Beginner pack/ }))
  await userEvent.press(await screen.findByRole('button', { name: 'Level 1, solved' }))
  await screen.findByTestId('game-screen')
  await waitFor(() => expect(h.services.controller.getSnapshot().data!.data.progress!.currentAttempt!.status).toBe('ACTIVE'))
  await waitFor(() => expect(h.services.controller.getSnapshot().pending).toBe(false))
}

test('solving a replayed level opens Solved instead of a stuck skeleton', async () => {
  const h = await open({ solved: 8 })
  try {
    await openReplay(h)
    await act(async () => { await h.services.controller.submit() })
    expect(await screen.findByTestId('solved-screen')).toBeOnTheScreen()
    expect(h.moves().map(command => command.type)).toEqual(['attempt', 'submit'])
  } finally { await h.close() }
})

test('revealing a replayed level shows the revealed panel, not a skeleton', async () => {
  const h = await open({ solved: 8 })
  try {
    await openReplay(h)
    await act(async () => { await h.services.controller.reveal() })
    expect(await screen.findByTestId('revealed-panel')).toBeOnTheScreen()
    expect(h.moves().map(command => command.type)).toEqual(['attempt', 'reveal'])
  } finally { await h.close() }
})

test('a replay refused before it starts (session change) is tried again once the board allows it', async () => {
  const h = await open({ solved: 8 })
  try {
    await userEvent.press(await screen.findByRole('button', { name: /^Beginner pack/ }))
    h.services.controller.lockEdits(true)
    await userEvent.press(await screen.findByRole('button', { name: 'Level 1, solved' }))
    await waitFor(() => expect(h.services.controller.getSnapshot().data?.data.puzzle.id).toBe(h.catalog[0].id))
    await waitFor(() => expect(h.services.controller.getSnapshot().loading).toBe(false))
    expect(h.commands).toEqual([]) // No resume either while edits are locked.
    h.services.controller.lockEdits(false)
    await act(async () => { h.services.controller.clearFailure() })
    await waitFor(() => expect(h.moves().map(command => command.type)).toEqual(['attempt']))
    expect(await screen.findByTestId('game-screen')).toBeOnTheScreen()
  } finally { await h.close() }
})

test('tapping an unsolved level resumes it without a new attempt', async () => {
  const h = await open({ solved: 8, unlocked: 9 })
  try {
    await userEvent.press(await screen.findByRole('button', { name: /^Beginner pack/ }))
    await userEvent.press(await screen.findByRole('button', { name: 'Level 9, next' }))
    expect(await screen.findByTestId('game-screen')).toBeOnTheScreen()
    await waitFor(() => expect(h.services.controller.target).toBe(h.catalog[8].id))
    await waitFor(() => expect(h.services.controller.getSnapshot().loading).toBe(false))
    // No new attempt: opening the game only resumes its active play time.
    await waitFor(() => expect(h.commands.map(command => command.type)).toEqual(['resume']))
    expect(h.commands[0].payload).toEqual({ attemptId: h.services.controller.getSnapshot().draft!.attemptId })
  } finally { await h.close() }
})

test('a status strip above the stack takes the status-bar inset; screens do not add it again', async () => {
  const online = await open({ insetTop: 47 })
  try {
    await screen.findByTestId('home-header')
    expect(StyleSheet.flatten(screen.getByTestId('home-header').props.style).paddingTop).toBe(47 + 8)
  } finally { await online.close() }
  const h = await open({ insetTop: 47 })
  try {
    await screen.findByTestId('home-header')
    await act(async () => { h.services.runtime.setOnline(false) })
    const strip = await screen.findByTestId('status-strip')
    expect(StyleSheet.flatten(strip.props.style).paddingTop).toBe(47 + 8)
    expect(StyleSheet.flatten(screen.getByTestId('home-header').props.style).paddingTop).toBe(8)
    await userEvent.press(screen.getByRole('button', { name: /^Beginner pack/ }))
    await screen.findByTestId('pack-screen')
    expect(StyleSheet.flatten(screen.getByTestId('pack-header').props.style).paddingTop).toBe(8)
  } finally { await h.close() }
})

test('solved levels show their best stars; a level without stars from the server keeps the tick', async () => {
  const h = await open({ solved: 3, stars: [3, 1] })
  try {
    await userEvent.press(await screen.findByRole('button', { name: /^Beginner pack/ }))
    expect(await screen.findByRole('button', { name: 'Level 1, solved, 3 of 3 stars' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Level 2, solved, 1 of 3 stars' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Level 3, solved' })).toBeVisible()
    expect(screen.getAllByTestId('level-stars', { includeHiddenElements: true })).toHaveLength(2)
    expect(screen.getAllByTestId('level-tick', { includeHiddenElements: true })).toHaveLength(1)
  } finally { await h.close() }
})

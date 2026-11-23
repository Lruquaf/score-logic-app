import React from 'react'
import { AccessibilityInfo, Dimensions } from 'react-native'
import { act, fireEvent, render, screen, userEvent, waitFor, within } from '@testing-library/react-native'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { nativeSessionDataSchema } from '@scorelogic/contracts'
import { AppRoot } from '../../src/ui/navigation/RootStack'
import { FinalTable } from '../../src/ui/screens/game/FinalTable'
import { SessionClient } from '../../src/core/session'
import { PuzzleController } from '../../src/core/controller'
import { LifecycleCoordinator, MobileRuntime } from '../../src/core/runtime'
import { examplePuzzle } from '../../src/design/fixtures'
import type { Puzzle } from '../../src/core/types'
import type { Services } from '../../src/ui/services'
import { clone, envelope, identity, json, origin, progress, random, store, vault } from '../helpers'

const mockTableRender = jest.fn()
jest.mock('../../src/ui/screens/game/FinalTable', () => {
  const actual = jest.requireActual('../../src/ui/screens/game/FinalTable'), React = jest.requireActual('react')
  return { ...actual, FinalTable: (props: object) => { mockTableRender(); return React.createElement(actual.FinalTable, props) } }
})
const mockEntrance = jest.fn()
jest.mock('../../src/ui/motion/entrance', () => {
  const actual = jest.requireActual('../../src/ui/motion/entrance')
  return { ...actual, useEntrance: (group: string, index: number, enabled: boolean) => { mockEntrance(group, index, enabled); return actual.useEntrance(group, index, enabled) } }
})

beforeEach(() => {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false)
  jest.spyOn(AccessibilityInfo, 'addEventListener').mockReturnValue({ remove: jest.fn() })
})
afterEach(() => { jest.restoreAllMocks() })

// Example board: m0 Northbank 2-1 Athletic and m3 Athletic 3-0 Rovers are given; m1 is Northbank vs Rovers.
async function game(id = 'ckscorepuzzledaily000000001') {
  const current = examplePuzzle(id) as Puzzle, canonical = progress(current), database = store(), saved = vault(), rng = random()
  const commands: string[] = []
  let gate: Promise<void> | null = null
  await saved.set('session', identity())
  const client = new SessionClient(origin, saved, rng, nativeSessionDataSchema, async (url, request) => {
    if (url.endsWith('/commands')) {
      const body = JSON.parse(String(request?.body)); commands.push(body.type)
      if (body.type === 'progress' && gate) { const wait = gate; gate = null; await wait }
      // Active play time as the server measures it: no revision change, ACTIVE from the first resume.
      const attempt = canonical.currentAttempt!, now = Date.now()
      const running = () => attempt.activeSince ? Math.floor((now - Date.parse(attempt.activeSince)) / 1000) : 0
      if (body.type === 'resume') { attempt.elapsedTimeSec = attempt.timingMode === 'ACTIVE' ? attempt.elapsedTimeSec + running() : Math.floor((now - Date.parse(attempt.startedAt)) / 1000); attempt.timingMode = 'ACTIVE'; attempt.activeSince = new Date(now).toISOString() }
      if (body.type === 'pause') { attempt.elapsedTimeSec += running(); attempt.activeSince = null }
      if (body.type !== 'resume' && body.type !== 'pause') canonical.revision++
      if (body.type === 'progress') canonical.currentState = clone(body.payload.progress)
      return json(envelope({ commandId: body.commandId, revision: canonical.revision, result: { progress: canonical, attempt: canonical.currentAttempt! } }))
    }
    return json(envelope({ puzzle: current, progress: canonical }))
  })
  const controller = new PuzzleController(client, database, rng), runtime = new MobileRuntime(client, database, controller)
  await runtime.start()
  const services: Services = { controller, runtime, client, lifecycle: new LifecycleCoordinator(controller), config: { apiOrigin: origin, webOrigin: origin, scheme: 'scorelogic-dev' } }
  const view = await render(<SafeAreaProvider><AppRoot services={services} /></SafeAreaProvider>)
  await userEvent.press(screen.getByRole('button', { name: 'Play' }))
  await screen.findByTestId('game-screen')
  /** Holds the next progress save open until the returned release is called. */
  const hold = () => { let release!: () => void; gate = new Promise<void>(resolve => { release = resolve }); return () => release() }
  return { services, view, commands, hold, close: async () => { await act(async () => { await controller.onBackground() }); await view.unmount(); controller.dispose() } }
}
// Labels name the team and its opponent, so each score cell has a unique label.
const cell = (label: string) => screen.getAllByRole('button', { name: label })[0]
const draft = (h: { services: Services }) => h.services.controller.getSnapshot().draft!.snapshot.inputs

test('Final Table rows speak position and every metric without relying on column abbreviations', async () => {
  await render(<FinalTable puzzle={examplePuzzle() as Puzzle} feedback={null} />)
  const row = screen.getByLabelText('Position 1. United. Played 3, won 2, drawn 1, lost 0, goals for 5, goals against 2, points 7.')
  expect(row.props.accessible).toBe(true)
  for (const column of ['P', 'W', 'D', 'L', 'GF', 'GA', 'PTS']) expect(screen.getByText(column, { includeHiddenElements: true })).toBeTruthy()
  expect(screen.queryByText('GD', { includeHiddenElements: true })).toBeNull()
})

test('tapping a cell and pressing keypad 2 writes the score and moves focus to the next empty entry cell', async () => {
  const h = await game()
  try {
    expect(screen.getByRole('button', { name: '2' })).toBeDisabled()
    await userEvent.press(cell('Northbank home score against Rovers, empty, entered'))
    expect(cell('Northbank home score against Rovers, empty, entered')).toBeSelected()
    await userEvent.press(screen.getByRole('button', { name: '2' }))
    expect(draft(h).m1.home).toBe(2)
    expect(cell('Northbank home score against Rovers, 2, entered')).not.toBeSelected()
    expect(cell('Rovers away score against Northbank, empty, entered')).toBeSelected()
  } finally { await h.close() }
})

test('the keypad and cells stay enabled while the draft autosaves, and a digit typed meanwhile is kept', async () => {
  const h = await game()
  try {
    await userEvent.press(cell('Northbank home score against Rovers, empty, entered'))
    await userEvent.press(screen.getByRole('button', { name: '2' }))
    const release = h.hold()
    let saving!: Promise<unknown>
    await act(async () => { saving = h.services.controller.sync() })
    expect(h.services.controller.getSnapshot().pendingType).toBe('progress')
    expect(screen.getByRole('button', { name: '3' })).toBeEnabled()
    expect(cell('Northbank home score against Rovers, 2, entered')).toBeEnabled()
    await userEvent.press(screen.getByRole('button', { name: '3' }))
    expect(draft(h).m1.away).toBe(3)
    await act(async () => { release(); await saving })
    expect(draft(h).m1.home).toBe(2)
    expect(draft(h).m1.away).toBe(3)
    expect(h.services.controller.getSnapshot().draft!.dirty).toBe(true)
  } finally { await h.close() }
})

test('Hint and Check stay enabled during an autosave, and Check sent meanwhile runs after it', async () => {
  const h = await game()
  try {
    await userEvent.press(cell('Northbank home score against Rovers, empty, entered'))
    await userEvent.press(screen.getByRole('button', { name: '2' }))
    const release = h.hold()
    let saving!: Promise<unknown>
    await act(async () => { saving = h.services.controller.sync() })
    expect(h.services.controller.getSnapshot().busy).toBe('progress')
    expect(screen.getByRole('button', { name: 'Hint' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Check' })).toBeEnabled()
    await userEvent.press(screen.getByRole('button', { name: 'Check' }))
    await act(async () => { release(); await saving })
    await waitFor(() => expect(h.commands.filter(type => type !== 'resume')).toEqual(['progress', 'submit']))
    await waitFor(() => expect(h.services.controller.getSnapshot().pending).toBe(false))
    expect(h.services.controller.getSnapshot().error).toBeNull()
  } finally { await h.close() }
})

test('backspace clears the active cell; given cells cannot be activated', async () => {
  const h = await game()
  try {
    await userEvent.press(cell('Northbank home score against Athletic, 2, given'))
    expect(cell('Northbank home score against Athletic, 2, given')).toBeDisabled()
    expect(screen.getByRole('button', { name: '2' })).toBeDisabled()
    await userEvent.press(cell('Northbank home score against Rovers, empty, entered'))
    await userEvent.press(screen.getByRole('button', { name: '5' }))
    await userEvent.press(cell('Northbank home score against Rovers, 5, entered'))
    await userEvent.press(screen.getByRole('button', { name: 'Clear score' }))
    expect(draft(h).m1.home).toBeNull()
    expect(cell('Northbank home score against Rovers, empty, entered')).toBeSelected()
    await userEvent.press(screen.getByRole('button', { name: '3' }))
    await userEvent.press(cell('Northbank home score against Rovers, 3, entered'))
    await userEvent.press(screen.getByRole('button', { name: 'Erase' }))
    expect(draft(h).m1.home).toBeNull()
  } finally { await h.close() }
})

test('10+ opens a picker for 10–19 and rejects 20', async () => {
  const h = await game()
  try {
    expect(screen.getByRole('button', { name: '10 or more' })).toBeDisabled()
    await userEvent.press(cell('Northbank home score against Rovers, empty, entered'))
    await userEvent.press(screen.getByRole('button', { name: '10 or more' }))
    for (let value = 10; value <= 19; value++) expect(screen.getByRole('button', { name: String(value) })).toBeVisible()
    expect(screen.queryByRole('button', { name: '20' })).toBeNull()
    await userEvent.press(screen.getByRole('button', { name: '14' }))
    expect(draft(h).m1.home).toBe(14)
    expect(screen.queryByRole('button', { name: '19' })).toBeNull()
    let accepted = true
    await act(() => { accepted = h.services.controller.setScore('m1', 'away', '20') })
    expect(accepted).toBe(false)
    expect(draft(h).m1.away).toBeNull()
  } finally { await h.close() }
})

test('score cells distinguish empty and zero in their accessibility label', async () => {
  const h = await game()
  try {
    await userEvent.press(cell('Northbank home score against Rovers, empty, entered'))
    await userEvent.press(screen.getByRole('button', { name: '0' }))
    expect(draft(h).m1.home).toBe(0)
    expect(cell('Northbank home score against Rovers, 0, entered')).toBeVisible()
    expect(screen.queryAllByRole('button', { name: 'Northbank home score against Rovers, empty, entered' })).toHaveLength(0)
    expect(cell('Northbank home score against United, empty, entered')).toBeVisible()
  } finally { await h.close() }
})

test('at fontScale 2 the scoreboard block is not sticky and digits cap their multiplier at 1.3', async () => {
  const window = Dimensions.get('window'), device = Dimensions.get('screen')
  // The React Native jest mock reports fontScale 2 by default; start from 100 % text.
  await act(async () => { Dimensions.set({ window: { ...window, width: 390, height: 844, fontScale: 1 }, screen: device }) })
  const h = await game()
  try {
    expect(screen.getByTestId('game-scroll').props.stickyHeaderIndices).toEqual([0])
    await act(async () => { Dimensions.set({ window: { ...window, fontScale: 2 }, screen: device }) })
    expect(screen.getByTestId('game-scroll').props.stickyHeaderIndices ?? []).toEqual([])
    expect(within(cell('Northbank home score against Athletic, 2, given')).getByText('2').props.maxFontSizeMultiplier).toBe(1.3)
    expect(within(screen.getByRole('button', { name: '7' })).getByText('7').props.maxFontSizeMultiplier).toBe(1.3)
  } finally { await act(async () => { Dimensions.set({ window, screen: device }) }); await h.close() }
})

test('timer ticks update only the clock leaf and do not redraw the board', async () => {
  const intervals = jest.spyOn(global, 'setInterval')
  const h = await game(), changes = jest.fn(), unsubscribe = h.services.controller.subscribe(changes)
  try {
    await waitFor(() => expect(h.services.controller.getSnapshot().loading).toBe(false))
    const elapsed = jest.spyOn(h.services.controller, 'elapsed').mockReturnValue(9001)
    mockTableRender.mockClear(); changes.mockClear()
    const tick = intervals.mock.calls.find(call => call[1] === 1000)![0] as () => void
    await act(() => { tick(); tick(); tick() })
    expect(elapsed).toHaveBeenCalled()
    expect(screen.getByLabelText('Elapsed time 2:30:01')).toBeTruthy()
    expect(mockTableRender).not.toHaveBeenCalled(); expect(changes).not.toHaveBeenCalled()
  } finally { unsubscribe(); await h.close() }
})

test('tablet resize and fold-sized reflow preserve the current draft and attempt without another command', async () => {
  const window = Dimensions.get('window'), device = Dimensions.get('screen')
  const h = await game()
  try {
    await userEvent.press(cell('Northbank home score against Rovers, empty, entered'))
    await userEvent.press(screen.getByRole('button', { name: '9' }))
    await act(async () => { await h.services.controller.onBackground() })
    const attempt = h.services.controller.getSnapshot().draft!.attemptId, writes = h.commands.length
    for (const [width, height, fontScale] of [[1024, 768, 1], [375, 812, 1], [540, 720, 2]]) {
      await act(async () => { Dimensions.set({ window: { ...window, width, height, fontScale }, screen: device }) })
      expect(screen.queryByTestId('game-two-panel') !== null).toBe(width === 1024)
      const current = h.services.controller.getSnapshot().draft!
      expect(current.attemptId).toBe(attempt); expect(current.snapshot.inputs.m1.home).toBe(9)
      expect(h.services.controller.getSnapshot().localSaved).toBe(true)
      expect(cell('Northbank home score against Rovers, 9, entered')).toBeVisible()
    }
    expect(h.commands).toHaveLength(writes)
  } finally { await act(async () => { Dimensions.set({ window, screen: device }) }); await h.close() }
})

test('first open plays the entrance once; reopening the same puzzle does not', async () => {
  mockEntrance.mockClear()
  const h = await game('ckscorepuzzledaily000000042')
  try {
    await waitFor(() => expect(mockEntrance.mock.calls.some(call => call[2] === true)).toBe(true))
    expect(mockEntrance.mock.calls.some(call => call[0] === 'fixture')).toBe(true)
    // Any touch completes the opening at once.
    mockEntrance.mockClear()
    await fireEvent(screen.getByTestId('game-screen'), 'touchStart')
    expect(mockEntrance).toHaveBeenCalled()
    expect(mockEntrance.mock.calls.every(call => call[2] === false)).toBe(true)
    await userEvent.press(screen.getByRole('button', { name: 'Back' }))
    mockEntrance.mockClear()
    await userEvent.press(screen.getByRole('button', { name: 'Play' }))
    await screen.findByTestId('game-screen')
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
    expect(mockEntrance).toHaveBeenCalled()
    expect(mockEntrance.mock.calls.every(call => call[2] === false)).toBe(true)
  } finally { await h.close() }
})

test('the entrance waits for the reduced-motion preference and ends after the stagger', async () => {
  let resolve: (value: boolean) => void = () => undefined
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockReturnValue(new Promise<boolean>(done => { resolve = done }))
  mockEntrance.mockClear()
  const h = await game('ckscorepuzzledaily000000043')
  try {
    // Unknown preference: nothing staggers yet, so a reduced-motion user never sees the slide.
    expect(mockEntrance.mock.calls.some(call => call[2] === true)).toBe(false)
    await act(async () => { resolve(false) })
    await waitFor(() => expect(mockEntrance.mock.calls.some(call => call[2] === true)).toBe(true))
    mockEntrance.mockClear()
    await act(async () => { await new Promise(done => setTimeout(done, 1100)) })
    expect(mockEntrance).toHaveBeenCalled()
    expect(mockEntrance.mock.calls.every(call => call[2] === false)).toBe(true)
  } finally { await h.close() }
})

test('leaving the Game screen stops its clock and pauses active play time after the board is saved', async () => {
  const h = await game()
  try {
    await waitFor(() => expect(h.commands).toEqual(['resume']))
    await waitFor(() => expect(h.services.controller.getSnapshot().data!.data.progress!.currentAttempt!.activeSince).toBeTruthy())
    expect(screen.getByLabelText(/^Elapsed time 2:30:0\d$/)).toBeTruthy()
    await userEvent.press(cell('Northbank home score against Rovers, empty, entered'))
    await userEvent.press(screen.getByRole('button', { name: '2' }))
    expect(h.services.controller.getSnapshot().draft!.dirty).toBe(true)
    await userEvent.press(screen.getAllByRole('button', { name: 'Back' })[0])
    await screen.findByTestId('home-header')
    await waitFor(() => expect(h.commands).toEqual(['resume', 'progress', 'pause']))
    const attempt = h.services.controller.getSnapshot().data!.data.progress!.currentAttempt!
    expect(attempt.activeSince).toBeNull()
    expect(h.services.lifecycle.isTicking()).toBe(false)
    const stopped = h.services.controller.elapsed()
    expect(stopped).toBe(attempt.elapsedTimeSec)
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 1100)) })
    expect(h.services.controller.elapsed()).toBe(stopped)
  } finally { await h.close() }
})

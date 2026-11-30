import React from 'react'
import { AccessibilityInfo, StyleSheet } from 'react-native'
import * as Haptics from 'expo-haptics'
import { act, fireEvent, render, screen, userEvent, waitFor, within } from '@testing-library/react-native'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { nativeSessionDataSchema } from '@scorelogic/contracts'
import { AppRoot } from '../../src/ui/navigation/RootStack'
import { SheetScope } from '../../src/ui/kit'
import { MoreSheet } from '../../src/ui/screens/game/sheets/MoreSheet'
import { checkToast } from '../../src/ui/screens/game/checkCopy'
import { gameTitle, officialReason } from '../../src/ui/screens/game/GameScreen'
import { SessionClient } from '../../src/core/session'
import { PuzzleController, editBlockingCommand } from '../../src/core/controller'
import { LifecycleCoordinator, MobileRuntime } from '../../src/core/runtime'
import { examplePuzzle } from '../../src/design/fixtures'
import { color } from '../../src/ui/theme/tokens'
import type { Feedback, Puzzle } from '../../src/core/types'
import type { Services } from '../../src/ui/services'
import { clone, envelope, identity, json, origin, progress, puzzle, random, store, vault } from '../helpers'

beforeEach(() => {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false)
  jest.spyOn(AccessibilityInfo, 'addEventListener').mockReturnValue({ remove: jest.fn() })
})
afterEach(() => { jest.restoreAllMocks(); jest.clearAllMocks() })

const feedback = (mode: Feedback['mode'], extra: Partial<Feedback> = {}): Feedback =>
  ({ mode, message: '', wrongMatchIds: [], wrongCells: [], wrongOutcomeMatchIds: [], errorCount: null, violations: [], ...extra })

/**
 * Example board: m0 Northbank 2-1 Athletic and m3 Athletic 3-0 Rovers are given; m1 is Northbank vs Rovers.
 * The fake server applies each command, keeps a receipt, and can lose the reply (`lose`) or reject it with 409 (`reject`).
 */
async function game() {
  const current = examplePuzzle() as Puzzle, canonical = progress(current), database = store(), saved = vault(), rng = random()
  const server = { reads: 0, commands: [] as string[], receipts: new Map<string, unknown>(), lose: false, reject: false, correct: false, feedback: feedback('EXACT_WRONG_CELLS', { wrongCells: [{ matchId: 'm1', side: 'home' }] }) }
  await saved.set('session', identity())
  const client = new SessionClient(origin, saved, rng, nativeSessionDataSchema, async (url, request) => {
    if (url.includes('/commands/')) {
      const receipt = server.receipts.get(url.split('/').at(-1)!)
      return receipt ? json(envelope(receipt)) : json({ error: { code: 'NOT_FOUND', message: 'No receipt.' } }, 404)
    }
    if (url.endsWith('/commands')) {
      const body = JSON.parse(String(request?.body))
      server.commands.push(body.type)
      if (server.reject && body.type !== 'progress') { server.reject = false; canonical.revision++; return json({ error: { code: 'STALE_PROGRESS', message: 'The board changed on another device.' } }, 409) }
      canonical.revision++
      const state = canonical.currentState!, attempt = canonical.currentAttempt!
      const result: Record<string, unknown> = {}
      if (body.type === 'progress') canonical.currentState = clone(body.payload.progress)
      if (body.type === 'hint') {
        state.inputs.m1.home = 1; state.revealedCells.push({ matchId: 'm1', side: 'home' })
        canonical.hintsUsed = state.hintsUsed = attempt.hintsUsed = canonical.hintsUsed + 1
        result.hint = { type: 'reveal', message: 'One score revealed.' }
      }
      if (body.type === 'submit') {
        state.inputs = clone(body.payload.inputs)
        result.isCorrect = server.correct
        if (server.correct) { attempt.status = 'SOLVED'; canonical.status = 'COMPLETED' } else result.feedback = server.feedback
      }
      if (body.type === 'reveal') { attempt.status = 'REVEALED'; canonical.answerRevealed = state.answerRevealed = true }
      if (body.type === 'attempt' && body.payload.forceNew) {
        canonical.currentAttempt = { ...attempt, id: '33333333-3333-4333-8333-333333333333', kind: 'REPLAY', status: 'ACTIVE' }
        canonical.currentState = { ...state, inputs: progress(current).currentState!.inputs, revealedCells: [], hintsUsed: 0 }
      }
      const receipt = { commandId: body.commandId, revision: canonical.revision, result: { progress: clone(canonical), ...result } }
      server.receipts.set(body.commandId, receipt)
      if (server.lose) { server.lose = false; throw new Error('committed reply lost') }
      return json(envelope(receipt))
    }
    server.reads++
    return json(envelope({ puzzle: current, progress: canonical }))
  })
  const controller = new PuzzleController(client, database, rng), runtime = new MobileRuntime(client, database, controller)
  await runtime.start()
  const services: Services = { controller, runtime, client, lifecycle: new LifecycleCoordinator(controller), config: { apiOrigin: origin, webOrigin: origin, scheme: 'scorelogic-dev' } }
  const view = await render(<SafeAreaProvider><AppRoot services={services} /></SafeAreaProvider>)
  await userEvent.press(screen.getByRole('button', { name: 'Play' }))
  await screen.findByTestId('game-screen')
  await waitFor(() => expect(controller.getSnapshot().loading).toBe(false))
  const count = (type: string) => server.commands.filter(item => item === type).length
  return { services, server, count, close: async () => { await act(async () => { await controller.onBackground() }); await view.unmount(); controller.dispose() } }
}
const gone = (testID: string) => waitFor(() => expect(screen.queryByTestId(testID)).toBeNull())
const tool = (name: string) => screen.getByRole('button', { name, hidden: true })

test('the game title of an unknown future mode reads "Update required", never daily or campaign', () => {
  expect(gameTitle({ ...puzzle(), mode: 'tournament' })).toBe('Update required')
  expect(gameTitle({ ...puzzle(), mode: 'daily', dailyDate: '2026-11-21' })).toBe('Daily · 21 Nov')
})

test('checkToast prefers the server message and otherwise uses the short copy for each mode', () => {
  expect(checkToast(feedback('EXACT_WRONG_CELLS', { message: 'Adjust your home score.' }))).toBe('Adjust your home score.')
  expect(checkToast(feedback('EXACT_WRONG_CELLS', { wrongCells: [{ matchId: 'm1', side: 'home' }, { matchId: 'm2', side: 'away' }] }))).toBe('2 scores need another look')
  expect(checkToast(feedback('WRONG_MATCH', { wrongMatchIds: ['m1'] }))).toBe('1 match needs another look')
  expect(checkToast(feedback('EXACT_WRONG_CELLS', { wrongCells: [{ matchId: 'm1', side: 'home' }] }))).toBe('1 score needs another look')
  expect(checkToast(feedback('EXACT_WRONG_OUTCOMES', { wrongOutcomeMatchIds: ['m1'] }))).toBe('1 match needs another look')
  expect(checkToast(feedback('ERROR_COUNT', { errorCount: 1 }))).toBe('1 score is off')
  expect(checkToast(feedback('EXACT_WRONG_OUTCOMES', { wrongOutcomeMatchIds: ['m1', 'm2', 'm4'] }))).toBe('3 matches need another look')
  expect(checkToast(feedback('ERROR_COUNT', { errorCount: 4 }))).toBe('4 scores are off')
  expect(checkToast(feedback('CORRECTNESS_ONLY'))).toBe('Not quite yet')
  expect(checkToast(feedback('CONSTRAINT_VIOLATIONS'))).toBe("Some teams don't add up yet")
})

test('hint sheet says "Opens or fixes one score box." and shows no remaining count', async () => {
  const h = await game()
  try {
    await userEvent.press(screen.getByRole('button', { name: 'Hint' }))
    const sheet = within(screen.getByTestId('hint-sheet'))
    expect(sheet.getByText('Use a hint?')).toBeOnTheScreen()
    expect(sheet.getByText('Opens or fixes one score box.')).toBeOnTheScreen()
    expect(sheet.getByText('Closing this costs nothing.')).toBeOnTheScreen()
    expect(sheet.queryByText(/remaining|left/i)).toBeNull()
    expect(h.count('hint')).toBe(0)
  } finally { await h.close() }
})

test('hint sheet has an explicit action and a lost reply retries one receipt then closes', async () => {
  const h = await game()
  try {
    h.server.lose = true
    await userEvent.press(screen.getByRole('button', { name: 'Hint' }))
    expect(h.count('hint')).toBe(0)
    await userEvent.press(screen.getByRole('button', { name: 'Use 1 hint' }))
    await userEvent.press(await screen.findByRole('button', { name: 'Retry the same hint' }))
    expect(await screen.findByText('One score revealed.')).toBeOnTheScreen()
    await gone('hint-sheet')
    expect(screen.getByLabelText('Hints used 1')).toBeOnTheScreen()
    expect(h.count('hint')).toBe(1)
    expect(Haptics.impactAsync).toHaveBeenCalledWith(Haptics.ImpactFeedbackStyle.Light)
  } finally { await h.close() }
})

test('an open hint hides the board from accessibility and escape closes it without requesting a hint', async () => {
  const h = await game()
  try {
    await userEvent.press(screen.getByRole('button', { name: 'Hint' }))
    expect(screen.queryByRole('button', { name: 'Check' })).toBeNull()
    expect(screen.getByText('Use a hint?')).toBeOnTheScreen()
    await fireEvent(screen.getByTestId('hint-sheet'), 'accessibilityEscape')
    await gone('hint-sheet')
    expect(screen.getByRole('button', { name: 'Check' })).toBeOnTheScreen()
    expect(h.services.controller.getSnapshot().draft!.snapshot.hintsUsed).toBe(0)
    expect(h.count('hint')).toBe(0)
  } finally { await h.close() }
})

test('foreground reconciliation closes the pending hint sheet without an extra tap', async () => {
  const h = await game()
  try {
    h.server.lose = true
    await userEvent.press(screen.getByRole('button', { name: 'Hint' }))
    await userEvent.press(screen.getByRole('button', { name: 'Use 1 hint' }))
    expect(await screen.findByRole('button', { name: 'Retry the same hint' })).toBeOnTheScreen()
    await act(async () => { await h.services.controller.load() })
    expect(await screen.findByText('One score revealed.')).toBeOnTheScreen()
    await gone('hint-sheet')
    expect(h.count('hint')).toBe(1)
  } finally { await h.close() }
})

test('a hinted cell gets the hint style and the label "hint"', async () => {
  const h = await game()
  try {
    await userEvent.press(screen.getByRole('button', { name: 'Hint' }))
    await userEvent.press(screen.getByRole('button', { name: 'Use 1 hint' }))
    await gone('hint-sheet')
    const hinted = screen.getByRole('button', { name: 'Northbank home score against Rovers, 1, hint' })
    expect(hinted).toBeDisabled()
    expect(hinted).toHaveStyle({ backgroundColor: color.hint })
    expect(within(hinted).getByText('HINT', { includeHiddenElements: true })).toBeTruthy()
  } finally { await h.close() }
})

test('Check marks the server-selected cell, editing clears feedback', async () => {
  const h = await game()
  try {
    await userEvent.press(screen.getByRole('button', { name: 'Northbank home score against Rovers, empty, entered' }))
    await userEvent.press(screen.getByRole('button', { name: '2' }))
    await userEvent.press(screen.getByRole('button', { name: 'Check' }))
    expect(await screen.findByText('1 score needs another look')).toBeOnTheScreen()
    const wrong = 'Northbank home score against Rovers, 2, needs another look'
    expect(screen.getByRole('button', { name: wrong })).toBeOnTheScreen()
    expect(Haptics.notificationAsync).toHaveBeenCalledWith(Haptics.NotificationFeedbackType.Error)
    // Selecting the marked cell keeps its mark; only a new value clears it.
    await userEvent.press(screen.getByRole('button', { name: wrong }))
    expect(screen.getByRole('button', { name: wrong })).toBeSelected()
    await userEvent.press(screen.getByRole('button', { name: '3' }))
    expect(screen.queryByRole('button', { name: /needs another look/ })).toBeNull()
    expect(screen.getByRole('button', { name: 'Northbank home score against Rovers, 3, entered' })).toBeOnTheScreen()
    expect(h.count('submit')).toBe(1)
  } finally { await h.close() }
})

test('WRONG_MATCH marks the whole fixture row; CONSTRAINT_VIOLATIONS marks Final Table team rows; CORRECTNESS_ONLY marks nothing and shows a toast', async () => {
  const h = await game()
  try {
    h.server.feedback = feedback('WRONG_MATCH', { message: 'One fixture is off.', wrongMatchIds: ['m1'] })
    await userEvent.press(screen.getByRole('button', { name: 'Check' }))
    expect(await screen.findByText('One fixture is off.')).toBeOnTheScreen()
    expect(screen.getByLabelText('Northbank against Rovers needs another look')).toBeOnTheScreen()
    expect(screen.queryByRole('button', { name: /needs another look/ })).toBeNull()

    h.server.feedback = feedback('CONSTRAINT_VIOLATIONS', { violations: [{ type: 'POINTS', teamId: 't0', message: 'Northbank points do not add up.', severity: 'error' }] })
    await userEvent.press(screen.getByRole('button', { name: 'Check' }))
    expect(await screen.findByText("Some teams don't add up yet")).toBeOnTheScreen()
    expect(screen.getByLabelText(/Northbank\..*Check this team after your last submission\./)).toBeOnTheScreen()
    expect(screen.queryByLabelText('Northbank against Rovers needs another look')).toBeNull()

    h.server.feedback = feedback('CORRECTNESS_ONLY')
    await userEvent.press(screen.getByRole('button', { name: 'Check' }))
    expect(await screen.findByText('Not quite yet')).toBeOnTheScreen()
    expect(screen.queryByLabelText(/Check this team after your last submission/)).toBeNull()
    expect(screen.queryByLabelText(/needs another look/)).toBeNull()
    expect(h.count('submit')).toBe(3)
  } finally { await h.close() }
})

test('a correct Check opens Solved', async () => {
  const h = await game()
  try {
    h.server.correct = true
    await userEvent.press(screen.getByRole('button', { name: 'Check' }))
    expect(await screen.findByTestId('solved-screen')).toBeOnTheScreen()
  } finally { await h.close() }
})

test('More shows Analyze only when analyzeModeFor returns a mode', async () => {
  const daily = examplePuzzle() as Puzzle, beginner = { ...daily, mode: 'campaign', dailyDate: null, campaignPack: 'BEGINNER', campaignLevel: 2 } as Puzzle
  const props = { visible: true, onClose: () => undefined, reasons: { reveal: null, replay: null, analyze: null }, onReveal: () => undefined, onReplay: () => undefined, onAnalyze: () => undefined }
  const view = await render(<SheetScope overlay={<MoreSheet {...props} puzzle={daily} />}>{null}</SheetScope>)
  expect(screen.getByRole('button', { name: 'Reveal answer' })).toBeOnTheScreen()
  expect(screen.getByRole('button', { name: 'Start new attempt' })).toBeOnTheScreen()
  expect(screen.queryByRole('button', { name: 'Analyze board' })).toBeNull()
  await view.rerender(<SheetScope overlay={<MoreSheet {...props} puzzle={beginner} />}>{null}</SheetScope>)
  expect(screen.getByRole('button', { name: 'Analyze board' })).toBeOnTheScreen()
  await view.rerender(<SheetScope overlay={<MoreSheet {...props} puzzle={{ ...beginner, campaignLevel: 16 }} />}>{null}</SheetScope>)
  expect(screen.queryByRole('button', { name: 'Analyze board' })).toBeNull()
  await view.unmount()
})

test('Reveal needs a second confirmation that says it is not counted as solved', async () => {
  const h = await game()
  try {
    await userEvent.press(screen.getByRole('button', { name: 'More' }))
    await userEvent.press(within(screen.getByTestId('more-sheet')).getByRole('button', { name: 'Reveal answer' }))
    const confirm = within(await screen.findByTestId('reveal-sheet'))
    expect(confirm.getByText('This attempt will not count as solved and will not unlock the next level.')).toBeOnTheScreen()
    expect(h.count('reveal')).toBe(0)
    await userEvent.press(confirm.getByRole('button', { name: 'Reveal answer' }))
    await gone('reveal-sheet')
    expect(h.count('reveal')).toBe(1)
    expect(Haptics.impactAsync).toHaveBeenCalledWith(Haptics.ImpactFeedbackStyle.Medium)
  } finally { await h.close() }
})

test('lost Reveal reply stays understandable inside the sheet and one retry confirms the same command', async () => {
  const h = await game()
  try {
    h.server.lose = true
    await userEvent.press(screen.getByRole('button', { name: 'More' }))
    await userEvent.press(within(screen.getByTestId('more-sheet')).getByRole('button', { name: 'Reveal answer' }))
    await userEvent.press(within(await screen.findByTestId('reveal-sheet')).getByRole('button', { name: 'Reveal answer' }))
    expect(await screen.findByText('Your original operation is unconfirmed. Retry confirmation checks the same action.')).toBeOnTheScreen()
    await userEvent.press(within(screen.getByTestId('reveal-sheet')).getByRole('button', { name: 'Retry confirmation' }))
    expect(await screen.findByText('Answer shown. This assisted attempt does not unlock a level.')).toBeOnTheScreen()
    await gone('reveal-sheet')
    expect(h.count('reveal')).toBe(1)
  } finally { await h.close() }
})

test('Start new attempt asks first and then starts a fresh attempt', async () => {
  const h = await game()
  try {
    await userEvent.press(screen.getByRole('button', { name: 'More' }))
    await userEvent.press(within(screen.getByTestId('more-sheet')).getByRole('button', { name: 'Start new attempt' }))
    const confirm = within(await screen.findByTestId('replay-sheet'))
    expect(h.count('attempt')).toBe(0)
    await userEvent.press(confirm.getByRole('button', { name: 'Start new attempt' }))
    await gone('replay-sheet')
    expect(h.services.controller.getSnapshot().draft!.attemptId).toBe('33333333-3333-4333-8333-333333333333')
  } finally { await h.close() }
})

test('official actions are disabled offline, during conflict and while pending, with the reason under each row', async () => {
  const h = await game()
  const reasons = async (reason: string) => {
    expect(tool('Hint')).toBeDisabled(); expect(tool('Check')).toBeDisabled()
    expect(tool('Hint').props.accessibilityHint).toBe(reason); expect(tool('Check').props.accessibilityHint).toBe(reason)
    await userEvent.press(screen.getByRole('button', { name: 'More' }))
    const more = within(screen.getByTestId('more-sheet'))
    expect(more.getByRole('button', { name: 'Reveal answer' })).toBeDisabled()
    expect(more.getByRole('button', { name: 'Start new attempt' })).toBeDisabled()
    expect(more.getAllByText(reason)).toHaveLength(2)
    await fireEvent(screen.getByTestId('more-sheet'), 'accessibilityEscape')
    await gone('more-sheet')
  }
  try {
    await act(() => { h.services.controller.setOnline(false) })
    await reasons('Connect to the internet to use this')
    await act(async () => { h.services.controller.setOnline(true); await h.services.controller.load() })
    expect(tool('Check')).toBeEnabled()

    h.server.lose = true
    await userEvent.press(screen.getByRole('button', { name: 'Check' }))
    await waitFor(() => expect(h.services.controller.getSnapshot().pending).toBe(true))
    await reasons('Waiting to confirm your last action')
    await act(async () => { await h.services.controller.retryPending() })
    expect(tool('Check')).toBeEnabled()

    h.server.reject = true
    await userEvent.press(screen.getByRole('button', { name: 'Check' }))
    expect(await screen.findByTestId('conflict-sheet')).toBeOnTheScreen()
    expect(tool('Hint')).toBeDisabled()
    expect(tool('Hint').props.accessibilityHint).toBe('Choose which board to keep first')
  } finally { await h.close() }
})

test('a conflict that arrives while More is open replaces it and keeps the board hidden from screen readers', async () => {
  const h = await game()
  try {
    await userEvent.press(screen.getByRole('button', { name: 'More' }))
    h.server.reject = true
    await act(async () => { await h.services.controller.submit().catch(() => undefined) })
    expect(await screen.findByTestId('conflict-sheet')).toBeOnTheScreen()
    await gone('more-sheet')
    const behind = screen.getByTestId('sheet-behind', { includeHiddenElements: true }).props
    expect(behind.importantForAccessibility).toBe('no-hide-descendants')
    expect(behind.accessibilityElementsHidden).toBe(true)
  } finally { await h.close() }
})

test('a checked-wrong cell shows a round "!" badge beside the digit', async () => {
  const h = await game()
  try {
    await userEvent.press(screen.getByRole('button', { name: 'Northbank home score against Rovers, empty, entered' }))
    await userEvent.press(screen.getByRole('button', { name: '2' }))
    await userEvent.press(screen.getByRole('button', { name: 'Check' }))
    const wrong = await screen.findByRole('button', { name: 'Northbank home score against Rovers, 2, needs another look' })
    const badge = within(wrong).getByTestId('wrong-badge', { includeHiddenElements: true })
    const style = StyleSheet.flatten(badge.props.style)
    expect(style.width).toBeGreaterThanOrEqual(14); expect(style.height).toBe(style.width)
    expect(style.borderRadius).toBe(style.width / 2); expect(style.backgroundColor).toBe(color.danger)
    const mark = StyleSheet.flatten(within(badge).getByText('!', { includeHiddenElements: true }).props.style)
    expect(mark.color).toBe(color.card); expect(mark.fontSize).toBeGreaterThanOrEqual(10)
  } finally { await h.close() }
})

test('conflict sheet offers "Keep this device\'s board" and "Use the saved board" and editing stays locked until one is chosen', async () => {
  const h = await game()
  try {
    h.server.reject = true
    await userEvent.press(screen.getByRole('button', { name: 'Check' }))
    const sheet = within(await screen.findByTestId('conflict-sheet'))
    expect(sheet.getByText('This puzzle changed on another device.')).toBeOnTheScreen()
    expect(sheet.getByRole('button', { name: "Keep this device's board" })).toBeOnTheScreen()
    expect(screen.queryByRole('button', { name: 'Northbank home score against Rovers, empty, entered' })).toBeNull()
    let accepted = true
    await act(() => { accepted = h.services.controller.setScore('m1', 'home', '4') })
    expect(accepted).toBe(false)
    await userEvent.press(sheet.getByRole('button', { name: 'Use the saved board' }))
    await gone('conflict-sheet')
    expect(h.services.controller.getSnapshot().conflict).toBeNull()
    await act(() => { accepted = h.services.controller.setScore('m1', 'home', '4') })
    expect(accepted).toBe(true)
  } finally { await h.close() }
})

test('sitting on the board for 3 minutes: the poll and the heartbeat reach the server but never disable Check, Hint or the keypad', async () => {
  jest.useFakeTimers()
  try {
    const h = await game()
    const { controller } = h.services
    try {
      const board = screen.getByTestId('game-screen')
      await userEvent.press(screen.getByRole('button', { name: 'Northbank home score against Rovers, empty, entered' }))
      const reads = h.server.reads, resumes = h.count('resume')
      // Every publish, not only what React happened to commit: a flash between two renders still counts.
      const flashes: string[] = []
      const unsubscribe = controller.subscribe(() => {
        const state = controller.getSnapshot()
        if (state.loading) flashes.push('loading')
        if (state.draft && officialReason(state, state.draft)) flashes.push(`official: ${officialReason(state, state.draft)}`)
        if (state.conflict || editBlockingCommand(state)) flashes.push('edit blocked')
      })
      for (let second = 0; second < 180; second += 5) await act(async () => { await jest.advanceTimersByTimeAsync(5_000) })
      unsubscribe()
      expect(flashes).toEqual([])
      expect(h.server.reads - reads).toBeGreaterThanOrEqual(2)
      expect(h.count('resume') - resumes).toBeGreaterThanOrEqual(2)
      expect(screen.getByTestId('game-screen')).toBe(board)
      expect(tool('Check')).toBeEnabled(); expect(tool('Hint')).toBeEnabled()
      await userEvent.press(screen.getByRole('button', { name: '2' }))
      expect(screen.getByRole('button', { name: 'Northbank home score against Rovers, 2, entered' })).toBeOnTheScreen()
    } finally { await h.close() }
  } finally { jest.useRealTimers() }
})

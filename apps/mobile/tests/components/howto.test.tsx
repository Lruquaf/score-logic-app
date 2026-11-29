import React from 'react'
import { AccessibilityInfo, AppState, Platform, StyleSheet } from 'react-native'
import * as Linking from 'expo-linking'
import { act, fireEvent, render, screen, userEvent, waitFor } from '@testing-library/react-native'
import { SolvingDemo, STEP_MS, SOLVED_HOLD_MS } from '../../src/ui/screens/howto/SolvingDemo'
import { practiceTarget } from '../../src/ui/screens/howto/HowToRoute'
import { HowToScreen } from '../../src/ui/screens/howto/HowToScreen'
import { demoSteps } from '../../src/ui/screens/howto/demoScript'
import { artScale, MAX_ART_SCALE } from '../../src/ui/screens/howto/Illustrations'
import { ANALYZE_STEP_MS, analyzeSteps } from '../../src/ui/screens/howto/analyzeScript'
import { tutorialSeen } from '../../src/core/tutorial'
import { origin } from '../helpers'
import { openApp } from './support/app-harness'

let reduceMotion = false, screenReader = false
const a11yListeners: Record<string, (value: boolean) => void> = {}
beforeEach(() => {
  reduceMotion = false; screenReader = false
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockImplementation(async () => reduceMotion)
  jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockImplementation(async () => screenReader)
  jest.spyOn(AccessibilityInfo, 'addEventListener').mockImplementation(((name: string, listener: (value: boolean) => void) => { a11yListeners[name] = listener; return { remove: jest.fn() } }) as never)
})
afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); jest.clearAllMocks() })

const caption = () => screen.getByTestId('demo-caption').props.children as string
const openHowTo = async () => {
  await userEvent.press(screen.getByRole('button', { name: 'Account' }))
  await screen.findByTestId('account-screen')
  await userEvent.press(screen.getByRole('button', { name: 'How to play' }))
  await screen.findByTestId('howto-screen')
}

test('Account opens the six-card tutorial; Next walks the cards and the close button leaves it', async () => {
  const h = await openApp()
  try {
    await openHowTo()
    expect(screen.getByTestId('howto-step')).toHaveTextContent('1 OF 6')
    expect(screen.getByText('Four teams. Six matches.')).toBeOnTheScreen()
    expect(screen.queryByText('Read the table. Reconstruct the scores.')).toBeNull()
    await userEvent.press(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByTestId('howto-step')).toHaveTextContent('2 OF 6')
    expect(screen.getByText('W won · D drew · L lost · GF scored · GA let in')).toBeOnTheScreen()
    await userEvent.press(screen.getByRole('button', { name: 'Next' }))
    await userEvent.press(screen.getByRole('button', { name: 'Watch how it’s solved' }))
    expect(screen.getByTestId('howto-step')).toHaveTextContent('4 OF 6 · SOLVING')
    await userEvent.press(screen.getByRole('button', { name: 'Close How to play' }))
    expect(await screen.findByTestId('account-screen')).toBeOnTheScreen()
    await waitFor(async () => expect(await tutorialSeen(h.database, 'guest-one')).toBe(true))
  } finally { await h.close() }
})

test('no card mentions points', async () => {
  const h = await openApp()
  try {
    await openHowTo()
    // Every card is mounted in the pager, so the whole tree covers all six cards, their text and their labels.
    const tree = JSON.stringify(screen.toJSON())
    expect(tree).toContain('Your turn.')
    expect(tree).not.toMatch(/\bpoints?\b|\bPts\b/i)
  } finally { await h.close() }
})

test('only the visible card is exposed to screen readers', async () => {
  const h = await openApp()
  try {
    await openHowTo()
    expect(screen.getByTestId('howto-card-1', { includeHiddenElements: true }).props.accessibilityElementsHidden).toBe(false)
    expect(screen.getByTestId('howto-card-2', { includeHiddenElements: true }).props.importantForAccessibility).toBe('no-hide-descendants')
    await userEvent.press(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByTestId('howto-card-2', { includeHiddenElements: true }).props.accessibilityElementsHidden).toBe(false)
    expect(screen.getByTestId('howto-card-1', { includeHiddenElements: true }).props.accessibilityElementsHidden).toBe(true)
  } finally { await h.close() }
})

test('Try a practice puzzle opens Beginner level 1 in place of the tutorial', async () => {
  const h = await openApp()
  try {
    await openHowTo()
    for (let i = 0; i < 5; i++) await userEvent.press(screen.getByRole('button', { name: i === 2 ? 'Watch how it’s solved' : 'Next' }))
    await userEvent.press(screen.getByRole('button', { name: 'Try a practice puzzle' }))
    await waitFor(() => expect(h.services.controller.target).toBe('ckscorepuzzlecamp000000001'))
    expect(screen.queryByTestId('howto-screen')).toBeNull()
  } finally { await h.close() }
})

test('without a catalog, practice opens the Beginner pack instead', async () => {
  const h = await openApp({ catalog: 'missing' })
  try {
    await openHowTo()
    for (let i = 0; i < 5; i++) await userEvent.press(screen.getByRole('button', { name: i === 2 ? 'Watch how it’s solved' : 'Next' }))
    await userEvent.press(screen.getByRole('button', { name: 'Try a practice puzzle' }))
    expect(await screen.findByTestId('pack-screen')).toBeOnTheScreen()
  } finally { await h.close() }
})

test('practiceTarget: level 1 when open, a replay when solved, the pack when locked or missing', () => {
  const item = { id: 'ckscorepuzzlecamp000000001', contentKey: 'campaign:beginner:1', campaignPack: 'BEGINNER' as const, campaignLevel: 1, campaignOrder: 1, difficulty: 'EASY' as const, effectiveDifficulty: 'EASY' as const, isUnlocked: true }
  expect(practiceTarget(null)).toEqual({ kind: 'pack' })
  expect(practiceTarget({ puzzles: [{ ...item, isUnlocked: false }], progress: [] })).toEqual({ kind: 'pack' })
  expect(practiceTarget({ puzzles: [item], progress: [] })).toEqual({ kind: 'game', target: item.id, replay: false })
  const solved = { puzzleId: item.id, status: 'COMPLETED', attempts: 1, hintsUsed: 0, answerRevealed: false, answerRevealedAt: null, timeTakenSec: 60, completedAt: new Date().toISOString(), updatedAt: new Date().toISOString(), puzzle: { id: item.id, contentKey: item.contentKey, mode: 'campaign', difficulty: 'EASY', dailyDate: null, campaignOrder: 1, campaignPack: 'BEGINNER', campaignLevel: 1 } }
  expect(practiceTarget({ puzzles: [item], progress: [solved] as never })).toEqual({ kind: 'game', target: item.id, replay: true })
})

test('first launch shows the tutorial once over Home; closing it marks it seen', async () => {
  const h = await openApp({ firstRunTutorial: true })
  try {
    expect(await screen.findByTestId('howto-screen')).toBeOnTheScreen()
    await userEvent.press(screen.getByRole('button', { name: 'Close How to play' }))
    expect(await screen.findByTestId('home-screen')).toBeOnTheScreen()
    await waitFor(async () => expect(await tutorialSeen(h.database, 'guest-one')).toBe(true))
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)) })
    expect(screen.queryByTestId('howto-screen')).toBeNull()
  } finally { await h.close() }
})

test('a player who has seen it goes straight to Home', async () => {
  const h = await openApp({ firstRunTutorial: true, tutorialSeen: true })
  try {
    expect(await screen.findByTestId('home-screen')).toBeOnTheScreen()
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)) })
    expect(screen.queryByTestId('howto-screen')).toBeNull()
  } finally { await h.close() }
})

test('a launch that opens a puzzle link never shows the tutorial', async () => {
  jest.spyOn(Linking, 'getInitialURL').mockResolvedValue(`${origin}/puzzles/ckscorepuzzledaily000000001`)
  const h = await openApp({ firstRunTutorial: true })
  try {
    expect(await screen.findByTestId('game-screen')).toBeOnTheScreen()
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)) })
    expect(screen.queryByTestId('howto-screen')).toBeNull()
    expect(await tutorialSeen(h.database, 'guest-one')).toBe(false)
  } finally { await h.close() }
})

describe('solving demo', () => {
  test('reduced motion: no autoplay, no Pause; the player steps through the seven steps', async () => {
    reduceMotion = true
    jest.useFakeTimers()
    await render(<SolvingDemo active reduced />)
    expect(caption()).toBe(demoSteps[0].caption)
    expect(screen.queryByRole('button', { name: /Pause demo|Play demo/ })).toBeNull()
    await act(async () => { jest.advanceTimersByTime(STEP_MS * 3) })
    expect(caption()).toBe(demoSteps[0].caption)
    expect(screen.getByRole('button', { name: 'Previous step' })).toBeDisabled()
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime })
    await user.press(screen.getByRole('button', { name: 'Next step' }))
    expect(caption()).toBe(demoSteps[1].caption)
    expect(screen.getByLabelText('ANT draw, CEL draw')).toBeOnTheScreen()
    expect(screen.getByTestId('demo-say').props.accessibilityLiveRegion).toBe('polite')
    for (let i = 2; i < demoSteps.length; i++) await user.press(screen.getByRole('button', { name: 'Next step' }))
    expect(caption()).toMatch(/Solved!$/)
    expect(screen.getByLabelText('CEL 1, DOV 2')).toBeOnTheScreen()
    expect(screen.getByRole('button', { name: 'Next step' })).toBeDisabled()
    await user.press(screen.getByRole('button', { name: 'Previous step' }))
    expect(caption()).toBe(demoSteps[5].caption)
    await user.press(screen.getByRole('button', { name: 'Replay demo' }))
    expect(caption()).toBe(demoSteps[0].caption)
  })

  test('autoplay moves on every 3 s, holds on Solved and loops; the caption is not live meanwhile', async () => {
    jest.useFakeTimers()
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined)
    await render(<SolvingDemo active reduced={false} />)
    expect(screen.getByTestId('demo-say').props.accessibilityLiveRegion).toBe('none')
    await act(async () => { jest.advanceTimersByTime(STEP_MS) })
    expect(caption()).toBe(demoSteps[1].caption)
    for (let i = 2; i < demoSteps.length; i++) await act(async () => { jest.advanceTimersByTime(STEP_MS) })
    expect(caption()).toMatch(/Solved!$/)
    await act(async () => { jest.advanceTimersByTime(STEP_MS) })
    expect(caption()).toMatch(/Solved!$/)
    await act(async () => { jest.advanceTimersByTime(SOLVED_HOLD_MS) })
    expect(caption()).toBe(demoSteps[0].caption)
    expect(announce).not.toHaveBeenCalled()
  })

  test('autoplay waits while the card is off screen or the app is in the background', async () => {
    jest.useFakeTimers()
    let change!: (state: string) => void
    jest.spyOn(AppState, 'addEventListener').mockImplementation(((_type: string, listener: (state: string) => void) => { change = listener; return { remove: jest.fn() } }) as never)
    const view = await render(<SolvingDemo active={false} reduced={false} />)
    await act(async () => { jest.advanceTimersByTime(STEP_MS * 2) })
    expect(caption()).toBe(demoSteps[0].caption)
    await view.rerender(<SolvingDemo active reduced={false} />)
    await act(async () => { change('background') })
    await act(async () => { jest.advanceTimersByTime(STEP_MS * 2) })
    expect(caption()).toBe(demoSteps[0].caption)
    await act(async () => { change('active') })
    await act(async () => { jest.advanceTimersByTime(STEP_MS) })
    expect(caption()).toBe(demoSteps[1].caption)
  })

  test('stepping by hand pauses autoplay, makes the caption live and announces it on iOS', async () => {
    jest.useFakeTimers()
    const os = Platform.OS
    Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'ios' })
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined)
    try {
      await render(<SolvingDemo active reduced={false} />)
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime })
      await user.press(screen.getByRole('button', { name: 'Next step' }))
      expect(caption()).toBe(demoSteps[1].caption)
      expect(announce).toHaveBeenCalledWith(demoSteps[1].caption)
      expect(screen.getByRole('button', { name: 'Play demo' })).toBeOnTheScreen()
      expect(screen.getByTestId('demo-say').props.accessibilityLiveRegion).toBe('polite')
      await act(async () => { jest.advanceTimersByTime(STEP_MS * 2) })
      expect(caption()).toBe(demoSteps[1].caption)
      await user.press(screen.getByRole('button', { name: 'Play demo' }))
      await act(async () => { jest.advanceTimersByTime(STEP_MS) })
      expect(caption()).toBe(demoSteps[2].caption)
      expect(announce).toHaveBeenCalledTimes(1)
    } finally { Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os }) }
  })

  // Regression: the GF digit had `flex: 1` inside an auto-height column. react-native-web sizes it to its content, but
  // native Yoga grew it to the scroll view's open height, so the board covered the whole card on Android.
  // Jest has no layout engine, so guard the cause: a growing child only inside a row or a box of definite height.
  test('nothing grows vertically inside an auto-height column', async () => {
    await render(<SolvingDemo active reduced={false} />)
    type Node = { type: string; props: { style?: unknown }; children: (Node | string)[] | null }
    const offenders: string[] = []
    const visit = (node: Node, parent: Node | null) => {
      const style = StyleSheet.flatten(node.props.style as never) ?? {}
      const grows = (style.flex ?? 0) > 0 || (style.flexGrow ?? 0) > 0
      if (grows && parent) {
        const box = StyleSheet.flatten(parent.props.style as never) ?? {}
        const row = box.flexDirection === 'row' || box.flexDirection === 'row-reverse'
        const definite = typeof box.height === 'number' || box.position === 'absolute'
        if (!row && !definite) offenders.push(`${node.type} ${JSON.stringify(node.children?.filter(c => typeof c === 'string'))}`)
      }
      for (const child of node.children ?? []) if (typeof child !== 'string') visit(child, node)
    }
    visit(screen.toJSON() as unknown as Node, null)
    expect(offenders).toEqual([])
  })

  test('every control is a labelled button of at least 44 pt', async () => {
    await render(<SolvingDemo active reduced={false} />)
    for (const name of ['Previous step', 'Pause demo', 'Replay demo', 'Next step']) {
      const style = StyleSheet.flatten(screen.getByRole('button', { name }).props.style)
      expect(style.minHeight).toBeGreaterThanOrEqual(44)
    }
  })
})

describe('pager without swiping', () => {
  const noop = () => undefined
  test('the step label is adjustable: increment and decrement move between cards', async () => {
    await render(<HowToScreen onClose={noop} onPractice={noop} />)
    const label = screen.getByTestId('howto-step')
    expect(label.props.accessibilityRole).toBe('adjustable')
    expect(label.props.accessibilityActions).toEqual([{ name: 'increment' }, { name: 'decrement' }])
    await act(async () => { fireEvent(label, 'accessibilityAction', { nativeEvent: { actionName: 'decrement' } }) })
    expect(screen.getByTestId('howto-step')).toHaveTextContent('1 OF 6')
    await act(async () => { fireEvent(label, 'accessibilityAction', { nativeEvent: { actionName: 'increment' } }) })
    expect(screen.getByTestId('howto-step')).toHaveTextContent('2 OF 6')
    expect(screen.getByTestId('howto-step').props.accessibilityValue).toEqual({ min: 1, max: 6, now: 2, text: 'Card 2 of 6' })
  })

  test('cards 2-6 offer a Previous card control of at least 44 pt; Next and Previous move focus to the new card', async () => {
    const focus = jest.spyOn(AccessibilityInfo, 'setAccessibilityFocus').mockImplementation(() => undefined)
    const tags = new Map<unknown, number>()
    jest.spyOn(require('react-native'), 'findNodeHandle').mockImplementation((node: unknown) => node ? (tags.get(node) ?? (tags.set(node, tags.size + 1), tags.size)) : null)
    const focusedText = () => { const tag = focus.mock.calls.at(-1)?.[0]; const node = [...tags.entries()].find(([, value]) => value === tag)?.[0] as { props: { children?: unknown } } | undefined; return node?.props.children }
    await render(<HowToScreen onClose={noop} onPractice={noop} />)
    expect(screen.queryByRole('button', { name: 'Previous card' })).toBeNull()
    await userEvent.press(screen.getByRole('button', { name: 'Next' }))
    await waitFor(() => expect(focusedText()).toBe('The final table is your clue.'))
    const previous = screen.getByRole('button', { name: 'Previous card' })
    expect(StyleSheet.flatten(previous.props.style).minHeight).toBeGreaterThanOrEqual(44)
    await userEvent.press(previous)
    expect(screen.getByTestId('howto-step')).toHaveTextContent('1 OF 6')
    await waitFor(() => expect(focusedText()).toBe('Four teams. Six matches.'))
    expect(focus).toHaveBeenCalledTimes(2)
  })

  test('the demo stops while the route is covered (not focused) and resumes when it is focused again', async () => {
    jest.useFakeTimers()
    const view = await render(<HowToScreen initialCard={3} focused={false} onClose={noop} onPractice={noop} />)
    await act(async () => { jest.advanceTimersByTime(STEP_MS * 2) })
    expect(caption()).toBe(demoSteps[0].caption)
    await view.rerender(<HowToScreen initialCard={3} focused onClose={noop} onPractice={noop} />)
    await act(async () => { jest.advanceTimersByTime(STEP_MS) })
    expect(caption()).toBe(demoSteps[1].caption)
  })
})

test('a screen reader turns autoplay off; manual stepping still works', async () => {
  jest.useFakeTimers()
  screenReader = true
  await render(<SolvingDemo active reduced={false} />)
  await act(async () => { jest.advanceTimersByTime(STEP_MS * 2) })
  expect(caption()).toBe(demoSteps[0].caption)
  expect(screen.getByTestId('demo-say').props.accessibilityLiveRegion).toBe('polite')
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime })
  await user.press(screen.getByRole('button', { name: 'Next step' }))
  expect(caption()).toBe(demoSteps[1].caption)
  await act(async () => { a11yListeners.screenReaderChanged(false) })
  await user.press(screen.getByRole('button', { name: 'Play demo' }))
  await act(async () => { jest.advanceTimersByTime(STEP_MS) })
  expect(caption()).toBe(demoSteps[2].caption)
})

test('art grows to fill a tall panel, never shrinks, and stops at the cap', () => {
  const content = { width: 200, height: 160 }
  // Before either layout arrives the drawing stays at its own size.
  expect(artScale({ width: 0, height: 0 }, { width: 0, height: 0 })).toBe(1)
  // Room for 1.2x in height and plenty in width: height decides.
  expect(artScale({ width: 400, height: 160 * 1.2 + 14 * 2 }, content)).toBeCloseTo(1.2)
  // Narrow panel: width decides, and a panel smaller than the drawing never scales it down.
  expect(artScale({ width: 200, height: 600 }, content)).toBe(1)
  // A very tall tablet panel is capped.
  expect(artScale({ width: 1000, height: 1000 }, content)).toBe(MAX_ART_SCALE)
})

test('the Analyze card loops entered/target examples only while it is the visible, focused card', async () => {
  jest.useFakeTimers()
  try {
    const noop = () => undefined
    const view = await render(<HowToScreen initialCard={4} focused={false} onClose={noop} onPractice={noop} />)
    expect(screen.getByText('Check your sums with Analyze.')).toBeOnTheScreen()
    const caption = () => screen.getByTestId('analyze-demo-caption')
    expect(caption()).toHaveTextContent(analyzeSteps[0].caption)
    await act(async () => { jest.advanceTimersByTime(ANALYZE_STEP_MS * 2) })
    expect(caption()).toHaveTextContent(analyzeSteps[0].caption)
    await view.rerender(<HowToScreen initialCard={4} focused onClose={noop} onPractice={noop} />)
    await act(async () => { jest.advanceTimersByTime(ANALYZE_STEP_MS) })
    expect(caption()).toHaveTextContent(analyzeSteps[1].caption)
    await act(async () => { jest.advanceTimersByTime(ANALYZE_STEP_MS) })
    expect(caption()).toHaveTextContent(analyzeSteps[2].caption)
    // Leaving the card (another route on top) rests it on the first step again.
    await view.rerender(<HowToScreen initialCard={4} focused={false} onClose={noop} onPractice={noop} />)
    expect(caption()).toHaveTextContent(analyzeSteps[0].caption)
  } finally { jest.useRealTimers() }
})

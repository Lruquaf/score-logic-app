import React from 'react'
import { AccessibilityInfo, AppState, Platform, StyleSheet } from 'react-native'
import * as Linking from 'expo-linking'
import { act, render, screen, userEvent, waitFor } from '@testing-library/react-native'
import { SolvingDemo, STEP_MS, SOLVED_HOLD_MS } from '../../src/ui/screens/howto/SolvingDemo'
import { practiceTarget } from '../../src/ui/screens/howto/HowToRoute'
import { demoSteps } from '../../src/ui/screens/howto/demoScript'
import { tutorialSeen } from '../../src/core/tutorial'
import { origin } from '../helpers'
import { openApp } from './support/app-harness'

let reduceMotion = false
beforeEach(() => {
  reduceMotion = false
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockImplementation(async () => reduceMotion)
  jest.spyOn(AccessibilityInfo, 'addEventListener').mockReturnValue({ remove: jest.fn() })
})
afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); jest.clearAllMocks() })

const caption = () => screen.getByTestId('demo-caption').props.children as string
const openHowTo = async () => {
  await userEvent.press(screen.getByRole('button', { name: 'Account' }))
  await screen.findByTestId('account-screen')
  await userEvent.press(screen.getByRole('button', { name: 'How to play' }))
  await screen.findByTestId('howto-screen')
}

test('Account opens the five-card tutorial; Next walks the cards and the close button leaves it', async () => {
  const h = await openApp()
  try {
    await openHowTo()
    expect(screen.getByTestId('howto-step')).toHaveTextContent('1 OF 5')
    expect(screen.getByText('Four teams. Six matches.')).toBeOnTheScreen()
    expect(screen.queryByText('Read the table. Reconstruct the scores.')).toBeNull()
    await userEvent.press(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByTestId('howto-step')).toHaveTextContent('2 OF 5')
    expect(screen.getByText('W won · D drew · L lost · GF scored · GA let in')).toBeOnTheScreen()
    await userEvent.press(screen.getByRole('button', { name: 'Next' }))
    await userEvent.press(screen.getByRole('button', { name: 'Watch how it’s solved' }))
    expect(screen.getByTestId('howto-step')).toHaveTextContent('4 OF 5 · SOLVING')
    await userEvent.press(screen.getByRole('button', { name: 'Close How to play' }))
    expect(await screen.findByTestId('account-screen')).toBeOnTheScreen()
    await waitFor(async () => expect(await tutorialSeen(h.database, 'guest-one')).toBe(true))
  } finally { await h.close() }
})

test('no card mentions points', async () => {
  const h = await openApp()
  try {
    await openHowTo()
    // Every card is mounted in the pager, so the whole tree covers all five cards, their text and their labels.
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
    for (let i = 0; i < 4; i++) await userEvent.press(screen.getByRole('button', { name: i === 2 ? 'Watch how it’s solved' : 'Next' }))
    await userEvent.press(screen.getByRole('button', { name: 'Try a practice puzzle' }))
    await waitFor(() => expect(h.services.controller.target).toBe('ckscorepuzzlecamp000000001'))
    expect(screen.queryByTestId('howto-screen')).toBeNull()
  } finally { await h.close() }
})

test('without a catalog, practice opens the Beginner pack instead', async () => {
  const h = await openApp({ catalog: 'missing' })
  try {
    await openHowTo()
    for (let i = 0; i < 4; i++) await userEvent.press(screen.getByRole('button', { name: i === 2 ? 'Watch how it’s solved' : 'Next' }))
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

  test('every control is a labelled button of at least 44 pt', async () => {
    await render(<SolvingDemo active reduced={false} />)
    for (const name of ['Previous step', 'Pause demo', 'Replay demo', 'Next step']) {
      const style = StyleSheet.flatten(screen.getByRole('button', { name }).props.style)
      expect(style.minHeight).toBeGreaterThanOrEqual(44)
    }
  })
})

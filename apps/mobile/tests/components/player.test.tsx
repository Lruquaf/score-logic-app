import { AccessibilityInfo } from 'react-native'
import { screen, userEvent } from '@testing-library/react-native'
import { openApp, statsFixture } from './support/app-harness'

beforeEach(() => {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false)
  jest.spyOn(AccessibilityInfo, 'addEventListener').mockReturnValue({ remove: jest.fn() })
})
afterEach(() => { jest.restoreAllMocks(); jest.clearAllMocks() })

test('Stats displays every metric and the latest six records with canonical times', async () => {
  const h = await openApp()
  try {
    await userEvent.press(screen.getByRole('button', { name: 'Stats' }))
    expect(await screen.findByTestId('stats-screen')).toBeVisible()
    // Dark strip: current streak, total solved, best time.
    for (const label of ['Streak 4', 'Solved 28', 'Best 01:36']) expect(await screen.findByLabelText(label)).toBeVisible()
    // HOW YOU SOLVE: the ring is successfulAttempts / totalAttempts.
    expect(screen.getByLabelText('74%')).toBeVisible()
    expect(screen.getByText('31 of 42 attempts')).toBeVisible()
    for (const label of ['First try, 16', 'Perfect, 16', 'With hints, 12', 'Answer revealed, 2']) expect(screen.getByLabelText(label)).toBeVisible()
    // DIFFICULTY: one stacked bar.
    expect(screen.getByLabelText('Solved by difficulty: Easy 16, Medium 9, Hard 3')).toBeVisible()
    // TIME.
    for (const label of ['Average, 04:00', 'Total played, 1h 52m', 'Best streak, 7 days']) expect(screen.getByLabelText(label)).toBeVisible()
    // RECENT: the latest six records with their official saved times.
    expect(screen.getByText('RECENT')).toBeVisible()
    expect(await screen.findAllByRole('button', { name: /^Open .+ puzzle$/ })).toHaveLength(6)
    expect(screen.getAllByText('Official saved time: 02:05')).toHaveLength(2)
  } finally { await h.close() }
})

test('Stats with zero attempts shows an empty ring and a dash', async () => {
  const h = await openApp({ stats: { ...statsFixture, totalSolved: 0, successfulAttempts: 0, totalAttempts: 0, firstTrySolves: 0, assistedSolves: 0, answerReveals: 0, perfectSolves: 0, totalTimeSec: 0, bestDurationSec: null, solvedEasy: 0, solvedMedium: 0, solvedHard: 0, currentStreak: 0, bestStreak: 0, avgTimeSec: null } })
  try {
    await userEvent.press(screen.getByRole('button', { name: 'Stats' }))
    expect(await screen.findByLabelText('Success rate, no attempts yet')).toBeVisible()
    expect(screen.getByLabelText('Solved by difficulty: Easy 0, Medium 0, Hard 0')).toBeVisible()
    expect(screen.getByLabelText('Average, —')).toBeVisible()
  } finally { await h.close() }
})

test('Stats with no plays shows one sentence and "Play today\'s puzzle"', async () => {
  const h = await openApp({ stats: null })
  try {
    await userEvent.press(screen.getByRole('button', { name: 'Stats' }))
    expect(await screen.findByText('You have not played yet. Your record builds as you solve puzzles.')).toBeVisible()
    expect(screen.queryByLabelText(/^Streak/)).toBeNull()
    await userEvent.press(screen.getByRole('button', { name: "Play today's puzzle" }))
    expect(h.services.controller.target).toBe('daily')
  } finally { await h.close() }
})

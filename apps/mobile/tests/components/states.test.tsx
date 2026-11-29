import type {} from 'react-native-reanimated/lib/typescript/jestUtils/index.native'
import React from 'react'
import { AccessibilityInfo, Linking, StyleSheet } from 'react-native'
import { act, fireEvent, render, screen, userEvent } from '@testing-library/react-native'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { GameSkeleton, HomeSkeleton, StatsSkeleton } from '../../src/ui/screens/states/LoadingSkeletons'
import { SectionError } from '../../src/ui/screens/states/SectionError'
import { UpdateRequired } from '../../src/ui/screens/states/UpdateRequired'
import { Skeleton } from '../../src/ui/kit'
import { AppRoot } from '../../src/ui/navigation/RootStack'
import { createStudioServices } from '../../src/design/fixtures'
import { openApp, type Switches } from './support/app-harness'

beforeEach(() => {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false)
  jest.spyOn(AccessibilityInfo, 'addEventListener').mockReturnValue({ remove: jest.fn() })
})
afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); jest.clearAllMocks() })

const switches = (): Switches => ({ hang: [], historyFails: false })

test('loading game shows the board skeleton, not a spinner', async () => {
  const s = switches(), h = await openApp({ switches: s })
  try {
    await screen.findByRole('button', { name: 'Play' })
    s.hang.push('/puzzles/daily')
    await userEvent.press(screen.getByRole('button', { name: 'Play' }))
    expect(await screen.findByTestId('game-skeleton')).toBeVisible()
    expect(screen.getByLabelText('Loading your puzzle')).toBeVisible()
    expect(screen.queryByRole('progressbar')).toBeNull()
    // The skeleton still offers a way out.
    expect(screen.getAllByRole('button', { name: 'Back' }).length).toBeGreaterThan(0)
  } finally { await h.close() }
})

test('home and stats show their own skeletons while their data loads', async () => {
  const s = switches()
  s.hang.push('/puzzles/campaign', '/puzzles/daily', '/user/stats')
  const h = await openApp({ switches: s })
  try {
    expect(await screen.findByTestId('home-skeleton')).toBeVisible()
    // The header stays usable while the content loads.
    await userEvent.press(screen.getByRole('button', { name: 'Stats' }))
    expect(await screen.findByTestId('stats-skeleton')).toBeVisible()
    expect(screen.queryByText(/Loading/)).toBeNull()
  } finally { await h.close() }
})

test('reduced motion disables the shimmer', async () => {
  jest.useFakeTimers()
  const Probe = () => <Skeleton testID="probe" width={40} height={10} radius={4} />
  const view = await render(<Probe />)
  await act(async () => { jest.advanceTimersByTime(700) })
  expect(screen.getByTestId('probe')).not.toHaveAnimatedStyle({ opacity: 1 })
  await view.unmount()

  ;(AccessibilityInfo.isReduceMotionEnabled as jest.Mock).mockResolvedValue(true)
  await render(<Probe />)
  await act(async () => { jest.advanceTimersByTime(700) })
  expect(screen.getByTestId('probe')).toHaveAnimatedStyle({ opacity: 1 })
})

test('skeleton screens announce one loading label each', async () => {
  await render(<SafeAreaProvider><GameSkeleton title="Daily puzzle" onBack={jest.fn()} /><HomeSkeleton /><StatsSkeleton /></SafeAreaProvider>)
  expect(screen.getByLabelText('Loading your puzzle')).toBeVisible()
  expect(screen.getByLabelText('Loading your home screen')).toBeVisible()
  expect(screen.getByLabelText('Loading your stats')).toBeVisible()
})

test('a failed stats section shows Retry and the rest of the screen stays usable', async () => {
  const s = switches()
  s.historyFails = true
  const h = await openApp({ switches: s })
  try {
    await userEvent.press(await screen.findByRole('button', { name: 'Stats' }))
    expect(await screen.findByText('Success rate')).toBeVisible()
    expect(await screen.findByText('Recent puzzles did not load.')).toBeVisible()
    s.historyFails = false
    await userEvent.press(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByLabelText('Open beginner level 1 puzzle')).toBeVisible()
    expect(screen.queryByText('Recent puzzles did not load.')).toBeNull()
  } finally { await h.close() }
})

test('SectionError names the problem and retries only that section', async () => {
  const retry = jest.fn()
  await render(<SectionError message="Daily puzzle did not load." hint="Check your connection." onRetry={retry} />)
  expect(screen.getByText('Daily puzzle did not load.')).toBeVisible()
  expect(screen.getByText('Check your connection.')).toBeVisible()
  await userEvent.press(screen.getByRole('button', { name: 'Retry' }))
  expect(retry).toHaveBeenCalledTimes(1)
})

test('offline strip text matches spec 8.9 and official actions are disabled while the board stays editable', async () => {
  const h = await openApp()
  try {
    await userEvent.press(await screen.findByRole('button', { name: 'Play' }))
    await screen.findByTestId('game-screen')
    await act(async () => { h.services.runtime.setOnline(false); h.services.controller.setOnline(false) })
    expect(await screen.findByText('Offline. Your moves are saved and sync when you are back.')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Hint' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Check' })).toBeDisabled()
    const before = JSON.stringify(h.services.controller.getSnapshot().draft!.snapshot.inputs)
    await userEvent.press(screen.getAllByRole('button', { name: /home score/ }).find(cell => !cell.props.accessibilityState?.disabled)!)
    await userEvent.press(screen.getByRole('button', { name: '2' }))
    expect(JSON.stringify(h.services.controller.getSnapshot().draft!.snapshot.inputs)).not.toBe(before)
  } finally { await h.close() }
})

test('UpdateRequired is calm, says progress is safe and opens the store', async () => {
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined)
  await render(<UpdateRequired storeUrl="https://store.example.invalid/app" />)
  expect(screen.getByRole('header', { name: 'Update ScoreLogic' })).toBeVisible()
  expect(screen.getByText('This version can no longer talk to the server. Update to keep playing. Your progress is safe.')).toBeVisible()
  await userEvent.press(screen.getByRole('button', { name: 'Open store' }))
  expect(open).toHaveBeenCalledWith('https://store.example.invalid/app')
})

test('a deleted player sees the fixed explanation, and a runtime message appears separately as an alert', async () => {
  const h = await openApp()
  try {
    await userEvent.press(await screen.findByRole('button', { name: 'Account' }))
    await userEvent.press(await screen.findByRole('button', { name: 'Delete guest data' }))
    await fireEvent.changeText(screen.getByLabelText('Type DELETE to confirm'), 'DELETE')
    await userEvent.press(screen.getByRole('button', { name: 'Permanently delete my data' }))
    expect(await screen.findByText('Your data has been deleted')).toBeVisible()
    await act(async () => { h.services.runtime.report(new Error('Could not start a new guest yet.')) })
    expect(screen.getByText('This player’s active service data and local saved data have been removed. Starting again creates a separate guest.')).toBeVisible()
    expect(screen.getByText('Could not start a new guest yet.')).toBeVisible()
    expect(screen.getByText('Could not start a new guest yet.').props.accessibilityRole).toBe('alert')
  } finally { await h.close() }
})

test('stats record rows show a focus ring', async () => {
  const h = await openApp()
  try {
    await userEvent.press(await screen.findByRole('button', { name: 'Stats' }))
    const row = await screen.findByLabelText('Open beginner level 1 puzzle')
    await fireEvent(row, 'focus')
    expect(screen.getByLabelText('Open beginner level 1 puzzle')).toHaveStyle({ outlineWidth: 3 })
  } finally { await h.close() }
})

test('the studio offline state keeps the strip even when the network probe says connected', async () => {
  const services = await createStudioServices('offline', 'Home')
  const view = await render(<SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, bottom: 0, left: 0, right: 0 } }}><AppRoot services={services} /></SafeAreaProvider>)
  try {
    expect(await screen.findByText('Offline. Your moves are saved and sync when you are back.')).toBeVisible()
    expect(services.runtime.getSnapshot().online).toBe(false)
  } finally { await view.unmount(); services.controller.dispose() }
})

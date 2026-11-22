import type {} from 'react-native-reanimated/lib/typescript/jestUtils/index.native'
import React, { createRef } from 'react'
import { AccessibilityInfo, Platform, StyleSheet, Text, View } from 'react-native'
import { act, fireEvent, render, screen, userEvent, within } from '@testing-library/react-native'
import { Button, Icon, iconNames, Press3D, PressRow, Sheet, SheetScope, ToastProvider, Txt, useToast } from '../../src/ui/kit'

test('Press3D disabled ignores presses and exposes disabled state', async () => {
  const onPress = jest.fn()
  await render(<Press3D variant="light" disabled onPress={onPress} accessibilityLabel="Go"><Text>Go</Text></Press3D>)
  const button = screen.getByRole('button', { name: 'Go' })
  expect(button).toBeDisabled()
  await userEvent.press(button)
  expect(onPress).not.toHaveBeenCalled()
})

test('Press3D enabled calls onPress', async () => {
  const onPress = jest.fn()
  await render(<Press3D variant="primary" onPress={onPress} accessibilityLabel="Go"><Text>Go</Text></Press3D>)
  await userEvent.press(screen.getByRole('button', { name: 'Go' }))
  expect(onPress).toHaveBeenCalledTimes(1)
})

test('Press3D scales to 0.97 on press in and skips it under reduced motion', async () => {
  jest.useFakeTimers()
  const reduce = jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
  try {
    reduce.mockResolvedValueOnce(false)
    const view = await render(<Press3D variant="light" onPress={() => undefined} accessibilityLabel="Go"><Text>Go</Text></Press3D>)
    const surface = () => screen.getByText('Go').parent!
    await fireEvent(screen.getByRole('button', { name: 'Go' }), 'pressIn')
    await act(async () => { jest.advanceTimersByTime(150) })
    expect(surface()).toHaveAnimatedStyle({ transform: [{ scale: 0.97 }] })
    await fireEvent(screen.getByRole('button', { name: 'Go' }), 'pressOut')
    await act(async () => { jest.advanceTimersByTime(150) })
    expect(surface()).toHaveAnimatedStyle({ transform: [{ scale: 1 }] })
    await view.unmount()
    reduce.mockResolvedValueOnce(true)
    await render(<Press3D variant="light" onPress={() => undefined} accessibilityLabel="Go"><Text>Go</Text></Press3D>)
    await fireEvent(screen.getByRole('button', { name: 'Go' }), 'pressIn')
    await act(async () => { jest.advanceTimersByTime(150) })
    expect(surface()).toHaveAnimatedStyle({ transform: [{ scale: 1 }] })
  } finally { jest.useRealTimers() }
})

test('Button meets the 48 unit target', async () => {
  await render(<Button title="Play" variant="primary" onPress={() => undefined} />)
  const style = StyleSheet.flatten(screen.getByRole('button', { name: 'Play' }).props.style)
  expect(style.minHeight).toBeGreaterThanOrEqual(48)
})

test('buttons expose hardware focus, a visible focus ring and 48-unit targets; disabled actions cannot activate', async () => {
  const press = jest.fn(), view = await render(<Button title="Action" variant="primary" onPress={press} />)
  const button = screen.getByRole('button', { name: 'Action' })
  expect(button.props.focusable).toBe(true); expect(button.props.tabIndex).toBe(0)
  expect(StyleSheet.flatten(button.props.style).minHeight).toBeGreaterThanOrEqual(48)
  await fireEvent(button, 'focus'); expect(screen.getByRole('button', { name: 'Action' })).toHaveStyle({ outlineWidth: 3 })
  await fireEvent(button, 'blur'); expect(StyleSheet.flatten(screen.getByRole('button', { name: 'Action' }).props.style).outlineWidth).toBeUndefined()
  await view.rerender(<Button title="Action" variant="primary" disabled onPress={press} />)
  expect(screen.getByRole('button', { name: 'Action' }).props.tabIndex).toBe(-1)
  await userEvent.press(screen.getByRole('button', { name: 'Action' })); expect(press).not.toHaveBeenCalled()
})

function Harness({ visible, onClose, returnFocus }: { visible: boolean; onClose: () => void; returnFocus: React.RefObject<React.ComponentRef<typeof View> | null> }) {
  return (
    <SheetScope overlay={<Sheet visible={visible} title="Hint" onClose={onClose} returnFocus={returnFocus} testID="sheet"><Text>Body</Text></Sheet>}>
      <View ref={returnFocus} testID="opener" accessible><Text>Opener</Text></View>
    </SheetScope>
  )
}

test('Sheet focuses its heading, escape closes it and focus returns to the opener', async () => {
  const focus = jest.spyOn(AccessibilityInfo, 'setAccessibilityFocus').mockImplementation(() => undefined)
  // Jest has no native tags; hand out a stable fake tag per node so the test can tell targets apart.
  const tags = new Map<unknown, number>()
  const rn = require('react-native')
  const handle = jest.spyOn(rn, 'findNodeHandle').mockImplementation((node: unknown) => node ? (tags.get(node) ?? (tags.set(node, tags.size + 1), tags.size)) : null)
  jest.useFakeTimers()
  const onClose = jest.fn()
  const ref = createRef<React.ComponentRef<typeof View>>()
  const view = await render(<Harness visible={false} onClose={onClose} returnFocus={ref} />)
  expect(screen.queryByText('Hint')).toBeNull()
  await view.rerender(<Harness visible onClose={onClose} returnFocus={ref} />)
  expect(screen.getByRole('header', { name: 'Hint' })).toBeOnTheScreen()
  expect(focus).toHaveBeenCalledTimes(1)
  const headingHandle = focus.mock.calls[0][0]
  await fireEvent(screen.getByTestId('sheet'), 'accessibilityEscape')
  expect(onClose).toHaveBeenCalledTimes(1)
  await view.rerender(<Harness visible={false} onClose={onClose} returnFocus={ref} />)
  // Not yet: the overlay is still animating out and the background is restored first.
  expect(focus).toHaveBeenCalledTimes(1)
  let hiddenAtCall: unknown = 'unset'
  focus.mockImplementation(() => { hiddenAtCall = screen.getByTestId('sheet-behind', { includeHiddenElements: true }).props.accessibilityElementsHidden })
  await act(async () => { jest.advanceTimersByTime(250) })
  expect(focus).toHaveBeenCalledTimes(2)
  expect(focus.mock.calls[1][0]).toBe(tags.get(ref.current))
  expect(focus.mock.calls[1][0]).not.toBe(headingHandle)
  expect(hiddenAtCall).toBeFalsy()
  focus.mockRestore()
  handle.mockRestore()
  jest.useRealTimers()
})

test('Sheet hides the content behind it from accessibility', async () => {
  const ref = createRef<React.ComponentRef<typeof View>>()
  const view = await render(<Harness visible={false} onClose={() => undefined} returnFocus={ref} />)
  expect(screen.getByTestId('sheet-behind', { includeHiddenElements: true }).props.importantForAccessibility).not.toBe('no-hide-descendants')
  await view.rerender(<Harness visible onClose={() => undefined} returnFocus={ref} />)
  expect(screen.getByTestId('sheet-behind', { includeHiddenElements: true }).props.importantForAccessibility).toBe('no-hide-descendants')
  expect(screen.getByTestId('sheet-behind', { includeHiddenElements: true }).props.accessibilityElementsHidden).toBe(true)
})

test('Sheet backdrop press closes it', async () => {
  const onClose = jest.fn()
  await render(<Sheet visible title="Hint" onClose={onClose}><Text>Body</Text></Sheet>)
  await userEvent.press(screen.getByLabelText('Close'))
  expect(onClose).toHaveBeenCalledTimes(1)
})

test('Sheet opens and closes where findNodeHandle and BackHandler are unsupported (web)', async () => {
  const rn = require('react-native')
  // Throw like react-native-web for the Sheet's own focus calls; gesture-handler and Reanimated jest paths still need a tag.
  const handle = jest.spyOn(rn, 'findNodeHandle').mockImplementation(() => {
    if (/react-native-(gesture-handler|reanimated)/.test(new Error().stack ?? '')) return 1
    throw new Error('findNodeHandle is not supported on web.')
  })
  const back = jest.spyOn(rn.BackHandler, 'addEventListener').mockReturnValue(undefined)
  jest.useFakeTimers()
  try {
    const ref = createRef<React.ComponentRef<typeof View>>()
    const view = await render(<Harness visible={false} onClose={() => undefined} returnFocus={ref} />)
    await view.rerender(<Harness visible onClose={() => undefined} returnFocus={ref} />)
    expect(screen.getByRole('header', { name: 'Hint' })).toBeOnTheScreen()
    await view.rerender(<Harness visible={false} onClose={() => undefined} returnFocus={ref} />)
    await act(async () => { jest.advanceTimersByTime(250) })
    expect(screen.queryByRole('header', { name: 'Hint' })).toBeNull()
    await view.unmount()
  } finally { handle.mockRestore(); back.mockRestore(); jest.useRealTimers() }
})

test('a Sheet open at mount ends opaque and in place once the reduced-motion preference resolves', async () => {
  jest.useFakeTimers()
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValueOnce(false)
  try {
    const view = await render(<Sheet visible title="Conflict" onClose={() => undefined}><Text>Body</Text></Sheet>)
    await act(async () => { jest.advanceTimersByTime(1000) })
    // Both keys stay in the style in both modes, so a value set while the preference was unknown cannot stick (web keeps stale keys).
    expect(screen.getByTestId('sheet-surface')).toHaveAnimatedStyle({ opacity: 1, transform: [{ translateY: 0 }] })
    await view.unmount()
  } finally { jest.useRealTimers() }
})

function Chain({ first, second, returnFocus }: { first: boolean; second: boolean; returnFocus: React.RefObject<React.ComponentRef<typeof View> | null> }) {
  return (
    <SheetScope overlay={<>
      <Sheet visible={first} title="First" onClose={() => undefined} returnFocus={returnFocus} testID="first"><Text>One</Text></Sheet>
      <Sheet visible={second} title="Second" onClose={() => undefined} returnFocus={returnFocus} testID="second"><Text>Two</Text></Sheet>
    </>}>
      <View ref={returnFocus} testID="opener" accessible><Text>Opener</Text></View>
    </SheetScope>
  )
}

test('closing a sheet into a follow-up sheet keeps focus in the follow-up, not on the opener behind it', async () => {
  const focus = jest.spyOn(AccessibilityInfo, 'setAccessibilityFocus').mockImplementation(() => undefined)
  const tags = new Map<unknown, number>()
  const rn = require('react-native')
  const handle = jest.spyOn(rn, 'findNodeHandle').mockImplementation((node: unknown) => node ? (tags.get(node) ?? (tags.set(node, tags.size + 1), tags.size)) : null)
  jest.useFakeTimers()
  try {
    const ref = createRef<React.ComponentRef<typeof View>>()
    const view = await render(<Chain first second={false} returnFocus={ref} />)
    await view.rerender(<Chain first={false} second returnFocus={ref} />)
    await act(async () => { jest.advanceTimersByTime(250) })
    expect(focus.mock.calls.map(call => call[0])).not.toContain(tags.get(ref.current))
    await view.rerender(<Chain first={false} second={false} returnFocus={ref} />)
    await act(async () => { jest.advanceTimersByTime(250) })
    expect(focus.mock.calls.at(-1)![0]).toBe(tags.get(ref.current))
  } finally { focus.mockRestore(); handle.mockRestore(); jest.useRealTimers() }
})

test('the background stays hidden while any sheet is open, even when another closes in a later commit', async () => {
  const ref = createRef<React.ComponentRef<typeof View>>()
  const behind = () => screen.getByTestId('sheet-behind', { includeHiddenElements: true }).props
  const view = await render(<Chain first second={false} returnFocus={ref} />)
  await view.rerender(<Chain first second returnFocus={ref} />)
  await view.rerender(<Chain first={false} second returnFocus={ref} />)
  expect(behind().importantForAccessibility).toBe('no-hide-descendants')
  expect(behind().accessibilityElementsHidden).toBe(true)
  await view.rerender(<Chain first={false} second={false} returnFocus={ref} />)
  expect(behind().accessibilityElementsHidden).toBe(false)
})

function ToastButton() {
  const toast = useToast()
  return <Button title="Show" variant="light" onPress={() => toast.show('Saved')} />
}

test('Toast announces politely and disappears after 2.5 s', async () => {
  jest.useFakeTimers()
  try {
    await render(<ToastProvider><ToastButton /></ToastProvider>)
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime })
    await user.press(screen.getByRole('button', { name: 'Show' }))
    await act(async () => { jest.advanceTimersByTime(300) })
    expect(screen.getByText('Saved')).toBeOnTheScreen()
    expect(screen.getByTestId('toast')).toHaveAnimatedStyle({ opacity: 1 })
    expect(screen.getByTestId('toast').props.accessibilityLiveRegion).toBe('polite')
    await act(async () => { jest.advanceTimersByTime(2100) })
    expect(screen.queryByText('Saved')).not.toBeNull()
    await act(async () => { jest.advanceTimersByTime(200) })
    expect(screen.queryByText('Saved')).toBeNull()
  } finally { jest.useRealTimers() }
})

test('every icon renders and the set covers the spec list', async () => {
  expect(iconNames).toHaveLength(28)
  await render(<>{iconNames.map(name => <Icon key={name} name={name} />)}</>)
})

test('the Press3D focus ring follows the radius of its own surface', async () => {
  await render(<>
    <Press3D variant="mint" onPress={() => undefined} accessibilityLabel="Key" style={{ borderRadius: 12 }}><Text>1</Text></Press3D>
    <Press3D variant="light" onPress={() => undefined} accessibilityLabel="Plain"><Text>2</Text></Press3D>
  </>)
  await fireEvent(screen.getByRole('button', { name: 'Key' }), 'focus')
  await fireEvent(screen.getByRole('button', { name: 'Plain' }), 'focus')
  expect(StyleSheet.flatten(screen.getByRole('button', { name: 'Key' }).props.style).borderRadius).toBe(12)
  expect(StyleSheet.flatten(screen.getByRole('button', { name: 'Plain' }).props.style).borderRadius).toBe(16)
})

test('a Press3D that becomes disabled drops its focus ring and does not bring it back when re-enabled', async () => {
  const view = await render(<Press3D variant="light" onPress={() => undefined} accessibilityLabel="Go"><Text>Go</Text></Press3D>)
  await fireEvent(screen.getByRole('button', { name: 'Go' }), 'focus')
  expect(screen.getByRole('button', { name: 'Go' })).toHaveStyle({ outlineWidth: 3 })
  await view.rerender(<Press3D variant="light" disabled onPress={() => undefined} accessibilityLabel="Go"><Text>Go</Text></Press3D>)
  expect(StyleSheet.flatten(screen.getByRole('button', { name: 'Go' }).props.style).outlineWidth).toBeUndefined()
  await view.rerender(<Press3D variant="light" onPress={() => undefined} accessibilityLabel="Go"><Text>Go</Text></Press3D>)
  expect(StyleSheet.flatten(screen.getByRole('button', { name: 'Go' }).props.style).outlineWidth).toBeUndefined()
})

test('on web the focus ring shows for keyboard focus only, not after a pointer click', async () => {
  const os = jest.replaceProperty(Platform, 'OS', 'web')
  try {
    await render(<Press3D variant="light" onPress={() => undefined} accessibilityLabel="Go"><Text>Go</Text></Press3D>)
    await fireEvent(screen.getByRole('button', { name: 'Go' }), 'focus', { target: { matches: () => false } })
    expect(StyleSheet.flatten(screen.getByRole('button', { name: 'Go' }).props.style).outlineWidth).toBeUndefined()
    await fireEvent(screen.getByRole('button', { name: 'Go' }), 'blur')
    await fireEvent(screen.getByRole('button', { name: 'Go' }), 'focus', { target: { matches: () => true } })
    expect(screen.getByRole('button', { name: 'Go' })).toHaveStyle({ outlineWidth: 3 })
  } finally { os.restore() }
})

test('PressRow is a labelled button with a focus ring', async () => {
  const press = jest.fn()
  await render(<PressRow label="Privacy" onPress={press}><Text>Privacy</Text></PressRow>)
  const row = screen.getByRole('button', { name: 'Privacy' })
  await fireEvent(row, 'focus')
  expect(screen.getByRole('button', { name: 'Privacy' })).toHaveStyle({ outlineWidth: 3 })
  await userEvent.press(row)
  expect(press).toHaveBeenCalledTimes(1)
})

test('Sheet content scrolls and keeps the bottom inset clear', async () => {
  await render(<Sheet visible title="Hint" onClose={() => undefined} testID="sheet"><Text>Body</Text></Sheet>)
  const scroll = screen.getByTestId('sheet-scroll')
  expect(StyleSheet.flatten(scroll.props.contentContainerStyle).paddingBottom).toBeGreaterThanOrEqual(24)
  expect(scroll.props.scrollEnabled).not.toBe(false)
  expect(StyleSheet.flatten(scroll.props.style).flexShrink).toBe(1)
})

test('only the sheet handle and title take the drag gesture; scrolling content is outside it', async () => {
  await render(<Sheet visible title="Hint" onClose={() => undefined} testID="sheet"><Text>Body</Text></Sheet>)
  const grab = within(screen.getByTestId('sheet-grab'))
  expect(grab.getByRole('header', { name: 'Hint' })).toBeOnTheScreen()
  expect(grab.queryByTestId('sheet-scroll')).toBeNull()
  expect(grab.queryByText('Body')).toBeNull()
})

test('Toast is announced explicitly on iOS only; Android relies on its live region', async () => {
  const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined)
  const original = Platform.OS
  jest.useFakeTimers()
  try {
    for (const os of ['ios', 'android'] as const) {
      announce.mockClear()
      Platform.OS = os
      const view = await render(<ToastProvider><ToastButton /></ToastProvider>)
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime })
      await user.press(screen.getByRole('button', { name: 'Show' }))
      if (os === 'ios') { expect(announce).toHaveBeenCalledTimes(1); expect(announce).toHaveBeenCalledWith('Saved') } else expect(announce).not.toHaveBeenCalled()
      await act(async () => { jest.advanceTimersByTime(3000) })
      await view.unmount()
    }
  } finally { Platform.OS = original; announce.mockRestore(); jest.useRealTimers() }
})

test('a Sheet still unmounts when reduced motion flips during its exit', async () => {
  jest.useFakeTimers()
  let resolve!: (value: boolean) => void
  const reduce = jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockImplementationOnce(() => new Promise<boolean>(done => { resolve = done }))
  try {
    const ref = createRef<React.ComponentRef<typeof View>>()
    const view = await render(<Harness visible onClose={() => undefined} returnFocus={ref} />)
    await view.rerender(<Harness visible={false} onClose={() => undefined} returnFocus={ref} />)
    expect(screen.getByTestId('sheet')).toBeOnTheScreen()
    // The preference resolves (reduced true -> false) mid-exit and used to cancel the unmount timer.
    await act(async () => { resolve(false); jest.advanceTimersByTime(60) })
    await act(async () => { jest.advanceTimersByTime(400) })
    expect(screen.queryByTestId('sheet')).toBeNull()
    await view.unmount()
  } finally { reduce.mockRestore(); jest.useRealTimers() }
})

test('focus rings show on the home, level, more-sheet and analysis pressables', async () => {
  const { DailyCard } = require('../../src/ui/screens/home/DailyCard')
  const { AnalysisStatus } = require('../../src/ui/screens/game/AnalysisStatus')
  const { LevelGrid } = require('../../src/ui/screens/pack/LevelGrid')
  const progress = { status: 'COMPLETED', answerRevealed: false, timeTakenSec: 90, currentAttempt: { id: 'a', status: 'SOLVED', elapsedTimeSec: 90, hintsUsed: 0, kind: 'FIRST' } }
  const daily = { puzzle: { dailyDate: '2026-11-21', effectiveDifficulty: 'BEGINNER', initialRevealedMatches: [], matches: [] }, progress }
  const item = { id: 'p1', campaignLevel: 2, campaignPack: 'BEGINNER' }
  await render(<>
    <DailyCard daily={daily} wide={false} onPlay={() => undefined} onOpenSolved={() => undefined} />
    <AnalysisStatus mode="GUIDED" analyzing={false} paused={null} verdict={null} onCheck={() => undefined} onDone={() => undefined} />
    <LevelGrid levels={[item]} states={new Map([['p1', 'locked']])} onOpen={() => undefined} onLocked={() => undefined} />
  </>)
  for (const name of [/Daily puzzle solved/, 'Check board', 'Level 2, locked']) {
    await fireEvent(screen.getByRole('button', { name }), 'focus')
    expect(screen.getByRole('button', { name })).toHaveStyle({ outlineWidth: 3 })
  }
})

test('label text is uppercased in JS, not by locale-dependent textTransform (a Turkish device would show a dotted İ)', async () => {
  await render(<Txt variant="label">Continue · campaign</Txt>)
  const node = screen.getByText('CONTINUE · CAMPAIGN')
  expect(StyleSheet.flatten(node.props.style).textTransform).toBeUndefined()
})

import React from 'react'
import { AccessibilityInfo, Text } from 'react-native'
import { act, render, screen, userEvent } from '@testing-library/react-native'
import { TenPlusPicker } from '../../src/ui/screens/game/TenPlusPicker'
import { useReducedMotion } from '../../src/ui/motion/useReducedMotion'
import { openApp, type Switches } from './support/app-harness'

beforeEach(() => {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false)
  jest.spyOn(AccessibilityInfo, 'addEventListener').mockReturnValue({ remove: jest.fn() })
})
afterEach(() => { jest.restoreAllMocks(); jest.clearAllMocks() })

function Preference() { return <Text>{useReducedMotion() ? 'Motion off' : 'Motion on'}</Text> }
test('Reduce Motion starts conservatively and a late query cannot undo a newer preference event', async () => {
  let resolve!: (enabled: boolean) => void, emit!: (enabled: boolean) => void
  const remove = jest.fn()
  const query = jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockImplementation(() => new Promise(done => { resolve = done }))
  const listener = jest.spyOn(AccessibilityInfo, 'addEventListener').mockImplementation(((_name: string, handler: (enabled: boolean) => void) => { emit = handler; return { remove } }) as never)
  const view = await render(<Preference />)
  try {
    expect(screen.getByText('Motion off')).toBeVisible()
    await act(() => { emit(true); resolve(false) })
    expect(screen.getByText('Motion off')).toBeVisible()
    await act(() => emit(false))
    expect(screen.getByText('Motion on')).toBeVisible()
  } finally { await view.unmount(); expect(remove).toHaveBeenCalled(); query.mockRestore(); listener.mockRestore() }
})

/** Every control that reacts to a press must be a labelled button, so a screen reader can find and name it. */
function expectEveryPressableNamed() {
  const buttons = screen.getAllByRole('button')
  expect(buttons.length).toBeGreaterThan(0)
  for (const button of buttons) {
    const name = button.props.accessibilityLabel ?? button.props['aria-label']
    expect(typeof name === 'string' && name.trim().length > 0).toBe(true)
  }
  type Node = { type: unknown; props: Record<string, unknown>; children: unknown[] }
  const pressable: Node[] = []
  const walk = (node: unknown) => {
    if (typeof node !== 'object' || node === null) return
    const item = node as Node
    if (typeof item.type === 'string' && typeof item.props.onClick === 'function' && item.props.accessible !== false) pressable.push(item)
    item.children.forEach(walk)
  }
  walk(screen.root)
  for (const node of pressable) {
    expect({ role: node.props.accessibilityRole ?? node.props.role, label: Boolean(node.props.accessibilityLabel) }).toEqual({ role: 'button', label: true })
  }
}

test('every pressable in Home, Pack, Game and Account has an accessibility label and role', async () => {
  const h = await openApp()
  try {
    await screen.findByTestId('home-screen')
    expectEveryPressableNamed()
    await userEvent.press(screen.getByRole('button', { name: /^Beginner pack/ }))
    await screen.findByTestId('pack-screen')
    expectEveryPressableNamed()
    await userEvent.press(screen.getByRole('button', { name: 'Back' }))
    await userEvent.press(await screen.findByRole('button', { name: 'Play' }))
    await screen.findByTestId('game-screen')
    expectEveryPressableNamed()
    await userEvent.press(screen.getByRole('button', { name: 'Back' }))
    await userEvent.press(await screen.findByRole('button', { name: 'Account' }))
    await screen.findByTestId('account-screen')
    expectEveryPressableNamed()
  } finally { await h.close() }
})

test('the 10+ picker is a named heading that takes screen reader focus when it opens', async () => {
  const focus = jest.spyOn(AccessibilityInfo, 'setAccessibilityFocus').mockImplementation(() => undefined)
  jest.spyOn(require('react-native'), 'findNodeHandle').mockReturnValue(7)
  await render(<TenPlusPicker onPick={jest.fn()} onClose={jest.fn()} />)
  expect(screen.getByRole('header', { name: 'Scores from 10 to 19' })).toBeOnTheScreen()
  expect(focus).toHaveBeenCalledWith(7)
  expect(screen.getByRole('button', { name: '12' })).toBeVisible()
})

test('a puzzle that cannot open names the failure kind, with a way to retry and a way back', async () => {
  const s: Switches = { hang: [], historyFails: false, fail: {} }
  const h = await openApp({ switches: s })
  try {
    await screen.findByRole('button', { name: 'Play' })
    s.fail!['/puzzles/daily'] = 0
    await userEvent.press(screen.getByRole('button', { name: 'Play' }))
    expect(await screen.findByText('You are offline')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Back' })).toBeVisible()
  } finally { await h.close() }
})

test('hardware back closes the 10+ picker instead of leaving the screen', async () => {
  const rn = require('react-native')
  const handlers: (() => boolean)[] = []
  const remove = jest.fn()
  const back = jest.spyOn(rn.BackHandler, 'addEventListener').mockImplementation((_event: unknown, handler: unknown) => { handlers.push(handler as () => boolean); return { remove } })
  const onClose = jest.fn()
  const view = await render(<TenPlusPicker onPick={jest.fn()} onClose={onClose} />)
  expect(handlers).toHaveLength(1)
  expect(handlers[0]()).toBe(true)
  expect(onClose).toHaveBeenCalledTimes(1)
  await view.unmount()
  expect(remove).toHaveBeenCalled()
  back.mockRestore()
})

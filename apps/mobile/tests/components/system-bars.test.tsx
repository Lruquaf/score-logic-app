import React from 'react'
import { AppState, Platform } from 'react-native'
import * as NavigationBar from 'expo-navigation-bar'
import { act, render } from '@testing-library/react-native'
import { useHiddenNavigationBar } from '../../src/ui/systemBars'

function Probe() { useHiddenNavigationBar(); return null }
const hide = jest.mocked(NavigationBar.setVisibilityAsync)
let changes: ((state: string) => void)[] = []
beforeEach(() => {
  hide.mockClear(); changes = []
  jest.spyOn(AppState, 'addEventListener').mockImplementation((type, listener) => {
    if (type === 'change') changes.push(listener as (state: string) => void)
    return { remove: jest.fn() }
  })
})
afterEach(() => { jest.restoreAllMocks() })

test('Android hides the system navigation bar on start and again whenever the app returns to the foreground', async () => {
  jest.replaceProperty(Platform, 'OS', 'android')
  const view = await render(<Probe />)
  expect(hide).toHaveBeenCalledTimes(1)
  expect(hide).toHaveBeenLastCalledWith('hidden')
  await act(async () => { changes.forEach(listener => listener('background')) })
  expect(hide).toHaveBeenCalledTimes(1)
  await act(async () => { changes.forEach(listener => listener('active')) })
  expect(hide).toHaveBeenCalledTimes(2)
  await view.unmount()
})

test('iOS and web leave the navigation bar alone', async () => {
  for (const os of ['ios', 'web'] as const) {
    jest.replaceProperty(Platform, 'OS', os)
    const view = await render(<Probe />)
    await act(async () => { changes.forEach(listener => listener('active')) })
    await view.unmount()
  }
  expect(hide).not.toHaveBeenCalled()
  expect(changes).toHaveLength(0)
})

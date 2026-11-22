import React from 'react'
import { AccessibilityInfo } from 'react-native'
import { act, render, screen, userEvent } from '@testing-library/react-native'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { nativeSessionDataSchema } from '@scorelogic/contracts'
import { AppRoot } from '../../src/ui/navigation/RootStack'
import { SessionClient } from '../../src/core/session'
import { PuzzleController } from '../../src/core/controller'
import { LifecycleCoordinator, MobileRuntime } from '../../src/core/runtime'
import { examplePuzzle } from '../../src/design/fixtures'
import type { Puzzle } from '../../src/core/types'
import type { Services } from '../../src/ui/services'
import { clone, envelope, identity, json, origin, progress, random, store, vault } from '../helpers'

beforeEach(() => {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false)
  jest.spyOn(AccessibilityInfo, 'addEventListener').mockReturnValue({ remove: jest.fn() })
})
afterEach(() => { jest.restoreAllMocks() })

// m1 is Northbank vs Rovers; m0 and m3 are given.
async function game(notes?: Record<string, { home: string; away: string; match: string }>) {
  const current = examplePuzzle() as Puzzle, canonical = progress(current), database = store(), saved = vault(), rng = random()
  if (notes) canonical.currentState!.notes = clone(notes)
  await saved.set('session', identity())
  const client = new SessionClient(origin, saved, rng, nativeSessionDataSchema, async (url, request) => {
    if (url.endsWith('/commands')) {
      const body = JSON.parse(String(request?.body)); canonical.revision++
      return json(envelope({ commandId: body.commandId, revision: canonical.revision, result: { progress: canonical } }))
    }
    return json(envelope({ puzzle: current, progress: canonical }))
  })
  const controller = new PuzzleController(client, database, rng), runtime = new MobileRuntime(client, database, controller)
  await runtime.start()
  const services: Services = { controller, runtime, client, lifecycle: new LifecycleCoordinator(controller), config: { apiOrigin: origin, webOrigin: origin, scheme: 'scorelogic-dev' } }
  const view = await render(<SafeAreaProvider><AppRoot services={services} /></SafeAreaProvider>)
  await userEvent.press(screen.getByRole('button', { name: "Today's puzzle" }))
  await screen.findByTestId('game-screen')
  return { services, close: async () => { await act(async () => { await controller.onBackground() }); await view.unmount(); controller.dispose() } }
}
const homeCell = (suffix: string) => screen.getAllByRole('button', { name: `Northbank home score against Rovers, ${suffix}` })[0]
const snap = (h: { services: Services }) => h.services.controller.getSnapshot().draft!.snapshot
const key = (name: string) => screen.getByRole('button', { name })

test('with Notes on, keypad toggles candidates and does not write a score', async () => {
  const h = await game()
  await userEvent.press(homeCell('empty, entered'))
  await userEvent.press(key('Notes'))
  expect(key('Notes').props.accessibilityState.selected).toBe(true)
  await userEvent.press(key('2')); await userEvent.press(key('3'))
  expect(snap(h).notes.m1.home).toBe('2,3')
  expect(snap(h).inputs.m1.home).toBeNull()
  // The cell stays active (no auto-advance) and a second press removes the candidate.
  await userEvent.press(key('2'))
  expect(snap(h).notes.m1.home).toBe('3')
  await userEvent.press(key('10 or more')); await userEvent.press(key('12'))
  expect(snap(h).notes.m1.home).toBe('3,12')
  expect(screen.getByRole('button', { name: 'Northbank home score against Rovers, empty, entered, notes 3, 12' })).toBeTruthy()
  await h.close()
})

test('cell label ends with "notes 2, 3"', async () => {
  const h = await game({ m1: { home: '3,2', away: '', match: '' } })
  expect(homeCell('empty, entered, notes 2, 3')).toBeTruthy()
  await h.close()
})

test('an entered value hides candidates; clearing the value shows them again', async () => {
  const h = await game({ m1: { home: '2,3', away: '', match: '' } })
  await userEvent.press(homeCell('empty, entered, notes 2, 3'))
  await userEvent.press(key('4'))
  expect(snap(h).inputs.m1.home).toBe(4)
  expect(snap(h).notes.m1.home).toBe('2,3')
  expect(homeCell('4, entered')).toBeTruthy()
  await userEvent.press(homeCell('4, entered'))
  await userEvent.press(key('Clear score'))
  expect(homeCell('empty, entered, notes 2, 3')).toBeTruthy()
  await h.close()
})

test('Erase clears the value and the candidates; the backspace key only clears the value', async () => {
  const h = await game({ m1: { home: '2,3', away: '', match: '' } })
  await userEvent.press(homeCell('empty, entered, notes 2, 3'))
  await userEvent.press(key('Erase'))
  expect(snap(h).notes.m1.home).toBe('')
  await h.close()
})

test('a legacy free-text side note shows a note mark and only "Clear note" removes it', async () => {
  const h = await game({ m1: { home: 'maybe 2', away: '', match: 'keep' } })
  expect(homeCell('empty, entered, has a note')).toBeTruthy()
  await userEvent.press(homeCell('empty, entered, has a note'))
  expect(screen.queryByRole('button', { name: 'Clear note' })).toBeNull()
  await userEvent.press(key('Notes'))
  await userEvent.press(key('2'))
  await userEvent.press(key('Erase'))
  expect(snap(h).notes.m1.home).toBe('maybe 2')
  await userEvent.press(key('Clear note'))
  expect(snap(h).notes.m1).toEqual({ home: '', away: '', match: 'keep' })
  expect(homeCell('empty, entered')).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Clear note' })).toBeNull()
  await h.close()
})

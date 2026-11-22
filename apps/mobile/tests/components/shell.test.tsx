import React from 'react'
import * as Linking from 'expo-linking'
import { act, render, screen, userEvent } from '@testing-library/react-native'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { nativeSessionDataSchema } from '@scorelogic/contracts'
import { AppRoot } from '../../src/ui/navigation/RootStack'
import { FullScreenState } from '../../src/ui/screens/states/FullScreenState'
import { OfflineStrip } from '../../src/ui/screens/states/OfflineStrip'
import { ApiError } from '../../src/core/http'
import { StorageError } from '../../src/core/sqlite'
import { SessionClient } from '../../src/core/session'
import { PuzzleController } from '../../src/core/controller'
import { LifecycleCoordinator, MobileRuntime } from '../../src/core/runtime'
import { envelope, identity, json, origin, random, store, vault, puzzle, progress } from '../helpers'
import type { Services } from '../../src/ui/services'

async function services(): Promise<Services> {
  const saved = vault(), database = store(), rng = random()
  await saved.set('session', identity())
  const client = new SessionClient(origin, saved, rng, nativeSessionDataSchema, async url => {
    if (url.endsWith('/puzzles/campaign')) return json(envelope({ puzzles: [], progress: [] }))
    return json(envelope({ user: { userId: 'guest-one', isAnonymous: true }, stats: null }))
  })
  const controller = new PuzzleController(client, database, rng)
  const runtime = new MobileRuntime(client, database, controller)
  return { controller, client, runtime, lifecycle: new LifecycleCoordinator(controller), config: { apiOrigin: origin, webOrigin: origin, scheme: 'scorelogic-dev' } }
}
const shell = (app: Services) => <SafeAreaProvider><AppRoot services={app} /></SafeAreaProvider>

test('hydration gate hides navigation until identity and owner storage are ready', async () => {
  const app = await services()
  const view = await render(shell(app))
  expect(screen.getByLabelText('Restoring your session and saved data')).toBeVisible()
  expect(screen.queryByRole('button', { name: 'Stats' })).toBeNull()
  await view.unmount()
  app.controller.dispose()
})
test('there is no tab bar; Stats and Account open from Home header buttons', async () => {
  const app = await services()
  await app.runtime.start()
  const user = userEvent.setup()
  const first = await render(shell(app))
  expect(screen.queryByLabelText(/tab, \d of \d/)).toBeNull()
  await user.press(screen.getByRole('button', { name: 'Stats' }))
  expect(await screen.findByTestId('placeholder-Stats')).toBeVisible()
  await first.unmount()
  const second = await render(shell(app))
  await user.press(screen.getByRole('button', { name: 'Account' }))
  expect(await screen.findByTestId('placeholder-Account')).toBeVisible()
  await second.unmount()
  app.controller.dispose()
})
test('offline, maintenance and storage failures show a visible recovery action', async () => {
  const retry = jest.fn()
  const view = await render(<FullScreenState icon="offline" title="The service is temporarily unavailable" body="Draft preserved" actions={[{ title: 'Try again', onPress: retry, variant: 'primary' }]} />)
  expect(screen.getByText('The service is temporarily unavailable')).toBeVisible()
  await userEvent.press(screen.getByRole('button', { name: 'Try again' }))
  expect(retry).toHaveBeenCalledTimes(1)
  await view.rerender(<OfflineStrip kind="offline" />)
  expect(screen.getByText('Offline. Your moves are saved and sync when you are back.')).toBeVisible()
  await view.rerender(<OfflineStrip kind="maintenance" />)
  expect(screen.getByText('The service is temporarily unavailable. Your draft is safe.')).toBeVisible()
  await view.unmount()

  const app = await services()
  await app.runtime.start()
  app.runtime.report(new StorageError('INVALID_LOCAL_DATA', 'disk full'))
  const root = await render(shell(app))
  expect(screen.getByText('Your saved data needs attention')).toBeVisible()
  expect(screen.getByRole('button', { name: 'Try again' })).toBeVisible()
  await root.unmount(); app.controller.dispose()
})
test('session recovery hides all prior-owner gameplay and exposes explicit recovery choices', async () => {
  const app = await services()
  await app.runtime.start()
  app.runtime.report(new ApiError(401, 'UNAUTHORIZED', 'Expired'))
  const view = await render(shell(app))
  expect(screen.getByText('Restore your session')).toBeVisible()
  expect(screen.getByRole('button', { name: 'Retry session recovery' })).toBeVisible()
  expect(screen.getByRole('button', { name: 'Start a new guest' })).toBeVisible()
  expect(screen.queryByRole('button', { name: 'Stats' })).toBeNull()
  await view.unmount(); app.controller.dispose()
})
test('a warm link supersedes a delayed cold link and opens only after owner hydration', async () => {
  let emit!: (event: { url: string }) => void, resolveCold!: (url: string) => void
  const listen = jest.spyOn(Linking, 'addEventListener').mockImplementation((_type, listener) => { emit = listener; return { remove: jest.fn() } })
  const initial = jest.spyOn(Linking, 'getInitialURL').mockImplementation(() => new Promise(resolve => { resolveCold = resolve }))
  const app = await services(), reads: string[] = []
  app.client.transport = async url => { reads.push(url); const current = puzzle(url.endsWith('ckscorepuzzledaily000000002') ? 'ckscorepuzzledaily000000002' : 'ckscorepuzzledaily000000003'); return json(envelope({ puzzle: current, progress: progress(current) })) }
  const view = await render(shell(app))
  try {
    await act(async () => { emit({ url: `${origin}/puzzles/ckscorepuzzledaily000000002` }) })
    expect(reads.some(url => url.endsWith('/ckscorepuzzledaily000000002'))).toBe(false)
    await act(async () => { await app.runtime.start() })
    expect(await screen.findByTestId('placeholder-Game')).toBeVisible()
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
    expect(app.controller.getSnapshot().data!.data.puzzle.id).toBe('ckscorepuzzledaily000000002')
    await act(async () => { resolveCold(`${origin}/puzzles/ckscorepuzzledaily000000003`) })
    expect(app.controller.getSnapshot().data!.data.puzzle.id).toBe('ckscorepuzzledaily000000002')
    expect(reads.some(url => url.endsWith('/ckscorepuzzledaily000000003'))).toBe(false)
  } finally { listen.mockRestore(); initial.mockRestore(); await view.unmount(); app.controller.dispose() }
})
test('a warm link arriving during sign-in waits for the account token before opening', async () => {
  let emit!: (event: { url: string }) => void, release!: () => void
  const listen = jest.spyOn(Linking, 'addEventListener').mockImplementation((_type, listener) => { emit = listener; return { remove: jest.fn() } })
  const app = await services(), requests: Array<{ url: string; authorization: string }> = []
  app.client.transport = async (url, options) => {
    requests.push({ url, authorization: String((options?.headers as Record<string, string>)?.Authorization) })
    if (url.endsWith('/auth/login')) {
      await new Promise<void>(resolve => { release = resolve })
      const account = identity('account-one'); account.user.isAnonymous = false; account.user.email = 'player@example.invalid'; account.session.accessToken = 'account-access-token'.repeat(4)
      return json(envelope(account))
    }
    const current = puzzle('ckscorepuzzledaily000000004')
    return json(envelope({ puzzle: current, progress: progress(current) }))
  }
  await app.runtime.start()
  const view = await render(shell(app))
  try {
    let pending!: Promise<void>
    await act(async () => { pending = app.runtime.authenticate('login', 'player@example.invalid', 'test-password'); await new Promise(resolve => setTimeout(resolve, 0)) })
    await act(async () => { emit({ url: `${origin}/puzzles/ckscorepuzzledaily000000004` }) })
    expect(requests.some(request => request.url.endsWith('/ckscorepuzzledaily000000004'))).toBe(false)
    await act(async () => { release(); await pending })
    expect(await screen.findByTestId('placeholder-Game')).toBeVisible()
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
    expect(requests.find(request => request.url.endsWith('/ckscorepuzzledaily000000004'))!.authorization).toContain('account-access-token')
    expect(app.controller.getSnapshot().identity!.id).toBe('account-one')
  } finally { listen.mockRestore(); await view.unmount(); app.controller.dispose() }
})

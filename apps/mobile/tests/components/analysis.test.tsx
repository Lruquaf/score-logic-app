import React from 'react'
import { AccessibilityInfo, StyleSheet } from 'react-native'
import { act, render, screen, userEvent, waitFor, within } from '@testing-library/react-native'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { nativeSessionDataSchema } from '@scorelogic/contracts'
import { AppRoot } from '../../src/ui/navigation/RootStack'
import { SessionClient } from '../../src/core/session'
import { PuzzleController } from '../../src/core/controller'
import { LifecycleCoordinator, MobileRuntime } from '../../src/core/runtime'
import { exampleAnalysis, examplePuzzle } from '../../src/design/fixtures'
import { color } from '../../src/ui/theme/tokens'
import { tableStyles } from '../../src/ui/screens/game/FinalTable'
import type { Puzzle } from '../../src/core/types'
import type { Services } from '../../src/ui/services'
import { clone, envelope, identity, json, origin, progress, random, store, vault } from '../helpers'

beforeEach(() => {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false)
  jest.spyOn(AccessibilityInfo, 'addEventListener').mockReturnValue({ remove: jest.fn() })
})
afterEach(() => { jest.restoreAllMocks() })

/**
 * Beginner level 9 (Assisted) example board: m0 Northbank 2-1 Athletic and m3 Athletic 3-0 Rovers are given;
 * m1 is Northbank vs Rovers. The fake server answers Analyze from the public table (exampleAnalysis).
 */
async function game() {
  const current = { ...examplePuzzle('ckscorepuzzlecamp000000009'), mode: 'campaign', dailyDate: null, campaignPack: 'BEGINNER', campaignLevel: 9, campaignOrder: 9 } as Puzzle
  const canonical = progress(current), database = store(), saved = vault(), rng = random()
  const server = { analyses: 0, commands: [] as string[], status: 'SAT' as 'SAT' | 'UNSAT' | 'UNKNOWN', issues: [] as string[], reply: 200, gate: null as Promise<void> | null }
  await saved.set('session', identity())
  await saved.set('auth-return', { target: current.id }) // resume straight into the level, as after sign-in
  const client = new SessionClient(origin, saved, rng, nativeSessionDataSchema, async (url, request) => {
    if (url.endsWith('/analyze')) {
      server.analyses++
      const gate = server.gate; server.gate = null
      if (gate) await gate
      if (server.reply !== 200) { const status = server.reply; server.reply = 200; return json({ error: { code: 'RATE_LIMITED', message: 'Too many requests.' } }, status) }
      return json(envelope(exampleAnalysis(current, JSON.parse(String(request?.body)).inputs, server.status, server.issues)))
    }
    if (url.endsWith('/commands')) {
      const body = JSON.parse(String(request?.body)); server.commands.push(body.type); canonical.revision++
      if (body.type === 'progress') canonical.currentState = clone(body.payload.progress)
      return json(envelope({ commandId: body.commandId, revision: canonical.revision, result: { progress: clone(canonical) } }))
    }
    return json(envelope({ puzzle: current, progress: canonical }))
  })
  const controller = new PuzzleController(client, database, rng), runtime = new MobileRuntime(client, database, controller)
  controller.analysisTiming = { debounce: 10, gap: 10, ratePause: 60_000 }
  await runtime.start()
  const services: Services = { controller, runtime, client, lifecycle: new LifecycleCoordinator(controller), config: { apiOrigin: origin, webOrigin: origin, scheme: 'scorelogic-dev' } }
  const view = await render(<SafeAreaProvider><AppRoot services={services} /></SafeAreaProvider>)
  await screen.findByTestId('game-screen')
  await waitFor(() => expect(controller.getSnapshot().loading).toBe(false))
  return { services, server, current, close: async () => { await act(async () => { await controller.onBackground() }); await view.unmount(); controller.dispose() } }
}
const analyze = async () => {
  await userEvent.press(screen.getByRole('button', { name: 'More' }))
  await userEvent.press(await screen.findByRole('button', { name: 'Analyze board' }))
  await screen.findByTestId('analysis-table')
}
const settled = (h: { services: Services }) => waitFor(() => { const s = h.services.controller.getSnapshot(); expect(s.analysis).not.toBeNull(); expect(s.analyzing).toBe(false) })
const style = (testID: string) => StyleSheet.flatten(screen.getByTestId(testID).props.style)
const SAT = 'At least one complete solution remains.'
const UNSAT = 'No completion can keep all of these entries unchanged.'

test('More → Analyze turns the Final Table into the analysis table in place', async () => {
  const h = await game()
  try {
    const block = screen.getByTestId('scoreboard-block')
    expect(within(block).getByTestId('final-table')).toBeOnTheScreen()
    await analyze()
    expect(within(screen.getByTestId('scoreboard-block')).getByTestId('analysis-table')).toBeOnTheScreen()
    expect(screen.queryByTestId('final-table')).toBeNull()
    expect(screen.queryByTestId('analysis-panel')).toBeNull()
    await waitFor(() => expect(screen.queryByTestId('more-sheet')).toBeNull())
    expect(h.services.controller.getSnapshot().autoAnalysis).toBe(true)
    await settled(h)
    expect(h.server.analyses).toBe(1)
  } finally { await h.close() }
})

test('each metric shows the target large and remaining top-right; struck values have a red diagonal', async () => {
  const h = await game()
  try {
    await analyze(); await settled(h)
    // Northbank vs Rovers 5-0: Northbank (target GF 3) goes over by 4; Athletic's single win (given 3-0) is done.
    await act(async () => { h.services.controller.setScore('m1', 'home', '5'); h.services.controller.setScore('m1', 'away', '0') })
    await waitFor(() => expect(screen.getByTestId('remaining-t0-goalsFor')).toHaveTextContent('−4'))
    expect(screen.getByTestId('target-t0-goalsFor')).toHaveTextContent('3')
    // The target is the large, bold figure; a struck target stays readable (mid grey), on the Final Table's line height.
    expect(style('target-t0-goalsFor')).toMatchObject({ fontSize: 14, fontFamily: 'FigtreeBold', color: color.muted, lineHeight: tableStyles.tabular.lineHeight })
    expect(style('target-t3-points')).toMatchObject({ fontSize: 14, fontFamily: 'FigtreeExtraBold', color: color.forest, lineHeight: tableStyles.tabular.lineHeight })
    expect(style('remaining-t0-goalsFor').fontSize).toBeLessThan(style('target-t0-goalsFor').fontSize)
    expect(style('remaining-t0-goalsFor').color).toBe(color.danger)
    expect(style('strike-t0-goalsFor')).toMatchObject({ position: 'absolute', height: 1.5, backgroundColor: color.danger })
    expect(style('strike-t0-goalsFor').transform).toEqual([{ rotate: '-28deg' }])
    expect(screen.getByTestId('remaining-t1-won')).toHaveTextContent('0')
    expect(style('remaining-t1-won').color).toBe(color.field)
    expect(screen.getByTestId('remaining-t0-played')).toHaveTextContent('1')
    expect(style('remaining-t0-played').color).toBe(color.muted)
    // United has no complete fixture: targets only, no strike and no remaining value.
    expect(screen.getByTestId('target-t3-points')).toHaveTextContent('7')
    expect(screen.queryByTestId('strike-t3-points')).toBeNull()
    expect(screen.queryByTestId('remaining-t3-points')).toBeNull()
    expect(screen.getByLabelText(/^Position 3\. Northbank\. .*Goals for: target 3, changed, remaining -4\./)).toBeOnTheScreen()
    expect(screen.getByLabelText(/^Position 1\. United\. Played: target 3, remaining 3\./)).toBeOnTheScreen()
  } finally { await h.close() }
})

test('there is no "Board changed" text and no blur while refreshing; the status line shows a spinner', async () => {
  const h = await game()
  try {
    await analyze(); await settled(h)
    let release!: () => void
    h.server.gate = new Promise(resolve => { release = resolve })
    await act(async () => { h.services.controller.setScore('m1', 'home', '1') })
    expect(await screen.findByTestId('analysis-spinner')).toBeOnTheScreen()
    expect(screen.queryByText(/board changed/i)).toBeNull()
    expect(screen.queryByTestId('analysis-veil')).toBeNull()
    expect(style('analysis-table')?.opacity ?? 1).toBe(1)
    expect(screen.getByTestId('target-t3-points')).toHaveTextContent('7')
    await act(async () => { release() })
    await waitFor(() => expect(screen.queryByTestId('analysis-spinner')).toBeNull())
  } finally { await h.close() }
})

test('SAT/UNSAT and issues are hidden until "Check board"; editing a score hides the verdict again', async () => {
  const h = await game()
  try {
    h.server.status = 'UNSAT'; h.server.issues = ['Northbank already has too many goals.']
    await analyze(); await settled(h)
    expect(screen.queryByText(UNSAT)).toBeNull()
    expect(screen.queryByText('Northbank already has too many goals.')).toBeNull()
    expect(screen.queryByText(SAT)).toBeNull()
    await userEvent.press(screen.getByRole('button', { name: 'Check board' }))
    expect(await screen.findByText(UNSAT)).toBeOnTheScreen()
    expect(screen.getByText('Northbank already has too many goals.')).toBeOnTheScreen()
    expect(h.server.commands.filter(type => type === 'submit')).toHaveLength(0)
    await act(async () => { h.services.controller.setScore('m1', 'home', '2') })
    expect(screen.queryByText(UNSAT)).toBeNull()
    expect(screen.queryByText('Northbank already has too many goals.')).toBeNull()
    // The numbers keep refreshing; the verdict stays hidden.
    await waitFor(() => expect(h.server.analyses).toBe(2))
    await settled(h)
    expect(screen.queryByText(UNSAT)).toBeNull()
  } finally { await h.close() }
})

test('Analyze presents UNKNOWN honestly', async () => {
  const h = await game()
  try {
    h.server.status = 'UNKNOWN'
    const before = clone(h.services.controller.getSnapshot().draft!.snapshot.inputs)
    await analyze()
    // Pressed before any result exists: Check board waits for the matching result.
    await userEvent.press(screen.getByRole('button', { name: 'Check board' }))
    expect(await screen.findByText('The analysis is inconclusive. Your entries have not been marked wrong.')).toBeOnTheScreen()
    expect(screen.getByText('Assisted analysis')).toBeOnTheScreen()
    expect(h.services.controller.getSnapshot().draft!.snapshot.inputs).toEqual(before)
    expect(h.server.commands.filter(type => type === 'hint' || type === 'submit')).toHaveLength(0)
  } finally { await h.close() }
})

test('offline status reads "Offline · analysis paused"; rate pause reads "Analysis paused for a moment"', async () => {
  const h = await game()
  try {
    h.server.reply = 429
    await analyze()
    expect(await screen.findByText('Analysis paused for a moment')).toBeOnTheScreen()
    let state = h.services.controller.getSnapshot()
    expect(state.failure).toBeNull(); expect(state.error).toBeNull()
    expect(screen.getByTestId('game-screen')).toBeOnTheScreen()
    expect(screen.getByTestId('analysis-table')).toBeOnTheScreen()
    await act(async () => { h.services.controller.setOnline(false) })
    expect(await screen.findByText('Offline · analysis paused')).toBeOnTheScreen()
    state = h.services.controller.getSnapshot()
    expect(state.failure).toBeNull()
    expect(screen.getByTestId('analysis-table')).toBeOnTheScreen()
  } finally { await h.close() }
})

test('"Done" closes analysis mode and the normal Final Table returns unchanged', async () => {
  const h = await game()
  try {
    const labels = () => within(screen.getByTestId('final-table')).getAllByLabelText(/^Position \d/).map(node => node.props.accessibilityLabel)
    const before = labels()
    await analyze(); await settled(h)
    await userEvent.press(screen.getByRole('button', { name: 'Done' }))
    expect(screen.queryByTestId('analysis-table')).toBeNull()
    expect(labels()).toEqual(before)
    expect(h.services.controller.getSnapshot().autoAnalysis).toBe(false)
    await act(async () => { h.services.controller.setScore('m1', 'home', '3') })
    await new Promise(resolve => setTimeout(resolve, 50))
    expect(h.server.analyses).toBe(1)
  } finally { await h.close() }
})

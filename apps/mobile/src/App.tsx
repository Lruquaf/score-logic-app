import React, { useEffect, useState } from 'react'
import { Platform, StatusBar } from 'react-native'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { useFonts } from 'expo-font'
import { CONTRACTS_VERSION, nativeSessionDataSchema } from '@scorelogic/contracts'
import app from '../package.json'
import { clientIdentity, withClientHeader } from './core/http'
import { initDiagnostics } from './diagnostics'
import { CrashBoundary } from './ui/CrashBoundary'
import { mobileConfig } from './config'
import { environmentNamespace, openDraftStore, randomSource, secureVault } from './storage'
import { SessionClient } from './core/session'
import { PuzzleController } from './core/controller'
import { LifecycleCoordinator, MobileRuntime, failureKind } from './core/runtime'
import { AppRoot } from './ui/navigation/RootStack'
import { FullScreenState } from './ui/screens/states/FullScreenState'
import { fontMap } from './ui/theme/fonts'
import type { Services } from './ui/services'

// One bootstrap per JS process also prevents StrictMode/fast remounts from racing
// two installation-secret creations or opening duplicate database connections.
let bootPromise: Promise<Services> | null = null
function openServices(): Promise<Services> {
  if (bootPromise) return bootPromise
  bootPromise = (async () => {
    const config = mobileConfig()
    initDiagnostics()
    const namespace = environmentNamespace(config.apiOrigin)
    const store = await openDraftStore(namespace)
    const identity = clientIdentity(Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : 'web', app.version, CONTRACTS_VERSION)
    const client = new SessionClient(config.apiOrigin, secureVault(namespace), randomSource, nativeSessionDataSchema, withClientHeader((input, init) => fetch(input, init), identity))
    const controller = new PuzzleController(client, store, randomSource)
    const runtime = new MobileRuntime(client, store, controller)
    const lifecycle = new LifecycleCoordinator(controller)
    await runtime.start()
    return { controller, client, runtime, lifecycle, config: { ...config, firstRunTutorial: true } }
  })().catch(error => { bootPromise = null; throw error })
  return bootPromise
}
export default function App() {
  const [services, setServices] = useState<Services | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [attempt, setAttempt] = useState(0)
  // A font error is not fatal: text falls back to the system face and the app stays usable.
  const [fontsReady, fontError] = useFonts(fontMap)
  useEffect(() => {
    let active = true
    void openServices().then(value => { if (active) setServices(value) }).catch(reason => { if (active) setError(reason) })
    return () => { active = false }
  }, [attempt])
  const ready = fontsReady || fontError !== null
  const retry = () => { setError(null); setAttempt(value => value + 1) }
  return <SafeAreaProvider><StatusBar barStyle="dark-content" />
    {services && ready
      ? <CrashBoundary><AppRoot services={services} /></CrashBoundary>
      : error
        ? <FullScreenState icon="offline" title={titleFor(error)} body={error instanceof Error ? error.message : 'Reconnect and try again. Your saved data is preserved.'} actions={[{ title: 'Try again', variant: 'primary', onPress: retry }]} />
        : <FullScreenState icon="timer" title="Opening ScoreLogic" pendingLabel="Restoring your session and saved data" actions={[]} />}
  </SafeAreaProvider>
}
const failureTitles = { offline: 'You are offline', session: 'Restore your session', maintenance: 'The service is temporarily unavailable', storage: 'Your saved data needs attention', request: 'Could not continue', upgrade: 'Update ScoreLogic to continue' } as const
function titleFor(error: unknown) { return failureTitles[failureKind(error)] }

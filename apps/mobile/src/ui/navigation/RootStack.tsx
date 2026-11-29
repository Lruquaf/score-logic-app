import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { AppState, BackHandler, StyleSheet, View } from 'react-native'
import * as Linking from 'expo-linking'
import { useNetworkState } from 'expo-network'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { CommonActions, NavigationContainer, createNavigationContainerRef, useFocusEffect } from '@react-navigation/native'
import { createNativeStackNavigator, type NativeStackScreenProps } from '@react-navigation/native-stack'
import type { PuzzlePublic } from '@scorelogic/contracts'
import type { NavigationIntent } from '../../core/player.ts'
import { IncomingLinks } from '../../core/links.ts'
import type { Services } from '../services.ts'
import { ToastProvider, Txt } from '../kit/index.ts'
import { useReducedMotion } from '../motion/useReducedMotion.ts'
import { color, space } from '../theme/tokens.ts'
import { StatsScreen } from '../screens/stats/StatsScreen.tsx'
import { AccountScreen } from '../screens/account/AccountScreen.tsx'
import { UsernameScreen } from '../screens/account/UsernameScreen.tsx'
import { AuthScreen } from '../screens/account/AuthScreen.tsx'
import { DeleteScreen } from '../screens/account/DeleteScreen.tsx'
import { InfoScreen } from '../screens/account/InfoScreen.tsx'
import { HowToRoute } from '../screens/howto/HowToRoute.tsx'
import { tutorialSeen } from '../../core/tutorial.ts'
import { HomeScreen } from '../screens/home/HomeScreen.tsx'
import { PackScreen } from '../screens/pack/PackScreen.tsx'
import { TopInsetConsumed } from '../topInset.tsx'
import { useHiddenNavigationBar } from '../systemBars.ts'
import { failureKind } from '../../core/runtime.ts'
import { terminal } from '../../core/puzzle.ts'
import { FullScreenState } from '../screens/states/FullScreenState.tsx'
import { GameSkeleton } from '../screens/states/LoadingSkeletons.tsx'
import { GameScreen } from '../screens/game/GameScreen.tsx'
import { SolvedScreen } from '../screens/solved/SolvedScreen.tsx'
import { OfflineStrip } from '../screens/states/OfflineStrip.tsx'
import { SessionGate } from '../screens/states/SessionGate.tsx'
import { routeForIntent } from './intent.ts'

export type CampaignPack = NonNullable<PuzzlePublic['campaignPack']>
export type RootParams = {
  Home: undefined; Pack: { pack: CampaignPack }; Game: { target: string; replay?: true }; Solved: { puzzleId: string }; Stats: undefined
  Account: undefined; Login: undefined; Register: undefined; Username: { mode: 'choose' | 'change' }; Delete: undefined; Help: { card?: number } | undefined; Privacy: undefined; Support: undefined
}
const Stack = createNativeStackNavigator<RootParams>()

/** Navigations (route key + puzzle) that already asked for their replay, so a remount or a later finish never starts another. */
const replayed = new Set<string>()

/**
 * Loads the target through the lifecycle coordinator and shows the board only once it belongs to this route.
 * `replay` (a solved level opened from its pack): once the loaded attempt has ended, start one new attempt
 * and keep the skeleton up until it arrives, so the old result never shows.
 */
function Board({ services, target, replay, routeKey, onSolved, onBack, onNext, onHome }: { services: Services; target: string; replay?: boolean; routeKey: string; onSolved: (puzzleId: string) => void; onBack: () => void; onNext: (target: string) => void; onHome: () => void }) {
  useFocusEffect(useCallback(() => services.lifecycle.focus(target), [services.lifecycle, target]))
  const { controller } = services
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot)
  const samePuzzle = controller.target === target && (target === 'daily' ? state.data?.data.puzzle.mode === 'daily' : state.data?.data.puzzle.id === target)
  const key = `${routeKey}:${target}`
  const wantsReplay = Boolean(replay) && samePuzzle && Boolean(state.draft) && terminal(state.data?.data.progress ?? null) && !state.offline && !state.conflict
  useEffect(() => {
    // Read the live state: the focus effect may have started a reload in this same commit.
    const live = controller.getSnapshot()
    if (!wantsReplay || replayed.has(key) || live.loading || live.pending || controller.hasOperation()) return
    replayed.add(key)
    const run = controller.replay()
    // A guard refused it before it started (nothing pending): allow a later state change to try again.
    if (controller.getSnapshot().pendingType !== 'attempt') replayed.delete(key)
    void run.catch(() => undefined)
  }, [controller, wantsReplay, key, state])
  // The skeleton covers only the wait for this navigation's replay: before it is requested and while its attempt is
  // unconfirmed. After that a finished replay (solved or revealed) shows the board, which hands over to Solved or
  // shows the revealed panel; a failed request also falls back to the board with its error and retry.
  const replaying = wantsReplay && (!replayed.has(key) || (state.pending && state.pendingType === 'attempt' && !state.error))
  if (samePuzzle && state.draft && !replaying) return <GameScreen services={services} target={target} onSolved={onSolved} onBack={onBack} onNext={onNext} onHome={onHome} />
  const failed = Boolean(state.error) && !state.loading && services.controller.target === target
  if (!failed) return <GameSkeleton title={target === 'daily' ? 'Daily puzzle' : 'Puzzle'} onBack={onBack} />
  const kind = failureKind(state.failure)
  return <FullScreenState icon={kind === 'storage' ? 'lock' : 'offline'} title={kind === 'offline' ? titles.offline : kind === 'request' ? 'Could not open this puzzle' : titles[kind]} body={state.error} actions={[{ title: 'Try again', variant: 'primary', onPress: () => { void services.controller.load(target) } }, { title: 'Back', variant: 'light', onPress: onBack }]} />
}

/** Solved normally opens right after Check, with the board in the controller. From Home (a solved daily) it loads the puzzle first. */
function SolvedRoute({ services, puzzleId, onNext, onRestart, onHome }: { services: Services; puzzleId: string; onNext: (target: string) => void; onRestart: (puzzleId: string) => void; onHome: () => void }) {
  const state = useSyncExternalStore(services.controller.subscribe, services.controller.getSnapshot)
  const present = state.data?.data.puzzle.id === puzzleId
  const requested = useRef(false)
  useEffect(() => {
    if (present || requested.current) return
    requested.current = true
    void services.controller.load(puzzleId)
  }, [services, puzzleId, present])
  if (!present && (state.loading || !requested.current)) return <FullScreenState icon="timer" title="Opening your result" pendingLabel="Loading your result" actions={[]} />
  return <SolvedScreen services={services} puzzleId={puzzleId} onNext={onNext} onRestart={onRestart} onHome={onHome} />
}

export function AppRoot({ services }: { services: Services }) {
  const reducedMotion = useReducedMotion()
  useHiddenNavigationBar()
  const state = useSyncExternalStore(services.runtime.subscribe, services.runtime.getSnapshot)
  const game = useSyncExternalStore(services.controller.subscribe, services.controller.getSnapshot)
  const [navigation] = useState(() => createNavigationContainerRef<RootParams>())
  const [incomingLinks] = useState(() => new IncomingLinks(services.config.webOrigin, services.config.scheme))
  const lastIntent = useRef<NavigationIntent>({ tab: 'Home' })
  // First-run How to play: offered at most once per launch, only after the launch link (if any) is known.
  const tutorialOffered = useRef(false)
  const [navigationReady, setNavigationReady] = useState(0), [linksSettled, setLinksSettled] = useState(false)
  // The username prompt waits for the tutorial's decision and re-checks whenever the root stack depth changes.
  const [tutorialDecided, setTutorialDecided] = useState(false), [rootDepth, setRootDepth] = useState(0)
  const network = useNetworkState()
  useEffect(() => { const sub = BackHandler.addEventListener('hardwareBackPress', () => services.runtime.getSnapshot().transition); return () => sub.remove() }, [services])
  useEffect(() => {
    const online = !services.config.design?.offline && network.isConnected !== false && network.isInternetReachable !== false
    services.runtime.setOnline(online)
    void services.lifecycle.connectivity(online)
  }, [services, network.isConnected, network.isInternetReachable])
  useEffect(() => {
    const memory = AppState.addEventListener('memoryWarning', () => { void services.controller.onMemoryWarning().catch(error => services.runtime.report(error)) })
    const listener = AppState.addEventListener('change', next => { void services.lifecycle.activity(next === 'active').catch(error => services.runtime.report(error)) })
    const poll = setInterval(() => { void services.lifecycle.refresh() }, 60_000)
    return () => { listener.remove(); memory.remove(); clearInterval(poll); services.lifecycle.focus(null) }
  }, [services])
  useEffect(() => { if (game.failure) services.runtime.report(game.failure); else if (game.data && !game.offline && !game.error) services.runtime.clearTransient() }, [services, game.failure, game.data, game.offline, game.error])
  const dispatchLink = useCallback(() => {
    const current = services.runtime.getSnapshot()
    const target = incomingLinks.take(current.phase === 'ready' && !current.transition && navigation.isReady())
    if (target) navigation.navigate('Game', { target })
  }, [services, incomingLinks, navigation])
  useEffect(() => {
    const initialTicket = incomingLinks.initialTicket()
    const listener = Linking.addEventListener('url', ({ url }) => { if (incomingLinks.receive(url)) dispatchLink() })
    let active = true
    void Linking.getInitialURL().then(url => { if (active && incomingLinks.receiveInitial(url, initialTicket)) dispatchLink() }).catch(() => undefined).finally(() => { if (active) setLinksSettled(true) })
    return () => { active = false; listener.remove() }
  }, [incomingLinks, dispatchLink])
  useEffect(() => { dispatchLink() }, [state.phase, state.transition, state.ownerEpoch, dispatchLink])
  const owner = state.identity?.id
  useEffect(() => {
    if (!services.config.firstRunTutorial || tutorialOffered.current || !linksSettled || !owner || state.phase !== 'ready' || state.transition) return
    let live = true
    void tutorialSeen(services.runtime.store, owner).then(seen => {
      const now = services.runtime.getSnapshot()
      if (!live || tutorialOffered.current || !navigation.isReady() || now.phase !== 'ready' || now.transition || now.identity?.id !== owner) return
      // Decide once: a launch that opened a link, a resumed route or a session gate's return never gets the tutorial.
      tutorialOffered.current = true
      const root = navigation.getRootState()
      if (!seen && root?.routes.length === 1 && root.routes[0].name === 'Home') navigation.navigate('Help')
      setTutorialDecided(true)
    })
    return () => { live = false }
  }, [services, navigation, owner, state.phase, state.transition, linksSettled, navigationReady])
  // Accounts without a username are offered the choice once per launch, only from a plain Home: after the launch link
  // (if any) has been handled and after the first-run tutorial has been decided (and closed, if it opened).
  // "Not now" closes it; the app stays fully usable either way.
  const needsUsername = state.phase === 'ready' && !state.transition && state.identity?.isAnonymous === false && (state.identity.username ?? null) === null
  const tutorialSettled = !services.config.firstRunTutorial || tutorialDecided
  useEffect(() => {
    if (!needsUsername || !linksSettled || !tutorialSettled || !navigationReady || !navigation.isReady()) return
    const root = navigation.getRootState()
    if (root?.routes.length !== 1 || root.routes[0].name !== 'Home') return
    if (services.runtime.takeUsernamePrompt()) navigation.navigate('Username', { mode: 'choose' })
  }, [services, navigation, needsUsername, linksSettled, tutorialSettled, navigationReady, rootDepth, owner])
  function resetTo(intent: NavigationIntent) {
    const route = routeForIntent(intent)
    navigation.reset({ index: route.name === 'Home' ? 0 : 1, routes: route.name === 'Home' ? [{ name: 'Home' }] : [{ name: 'Home' }, route] })
  }
  /** Opens the next level in place of the last `drop` routes (the finished Game, and Solved when it is on top), so Back never walks through finished boards. */
  const openNext = (drop: number, replay = false) => (target: string) => {
    navigation.dispatch(state => CommonActions.reset({ index: state.routes.length - drop, routes: [...state.routes.slice(0, -drop).map(({ name, params }) => ({ name, params })), { name: 'Game', params: replay ? { target, replay: true } : { target } }] }))
  }
  const goHome = () => { navigation.reset({ index: 0, routes: [{ name: 'Home' }] }) }
  function resumeIntent() {
    const intent = services.runtime.consumeResume()
    const target = incomingLinks.take(services.runtime.getSnapshot().phase === 'ready' && !services.runtime.getSnapshot().transition)
    if (target) { resetTo({ target }); return }
    if (intent) resetTo(intent)
  }
  /** Continue as guest: back to where the player came from, with no auth request. */
  function continueGuest() { resetTo(lastIntent.current) }
  const back = (stack: { canGoBack(): boolean; goBack(): void; replace(name: 'Home'): void }) => () => { if (stack.canGoBack()) stack.goBack(); else stack.replace('Home') }
  function rememberRoute() {
    setRootDepth(navigation.getRootState()?.routes.length ?? 0)
    const route = navigation.getCurrentRoute()
    if (route?.name === 'Game' && route.params && 'target' in route.params && typeof route.params.target === 'string') lastIntent.current = { target: route.params.target }
    else if (route?.name === 'Home' || route?.name === 'Stats') lastIntent.current = { tab: route.name }
    services.runtime.rememberIntent(lastIntent.current)
  }
  const restart = () => { void services.runtime.start() }
  if (state.phase === 'hydrating') return <Providers><FullScreenState icon="timer" title="Opening ScoreLogic" pendingLabel="Restoring your session and saved data" actions={[]} /></Providers>
  if (state.phase === 'deleted') return <Providers><FullScreenState icon="delete" title="Your data has been deleted" body="This player’s active service data and local saved data have been removed. Starting again creates a separate guest." actions={[{ title: 'Start a new guest', variant: 'primary', disabled: state.transition, onPress: () => { void services.runtime.startNewGuest().catch(reason => services.runtime.report(reason)) } }]}>{state.message ? <Txt variant="body" color={color.danger} accessibilityRole="alert" style={styles.centered}>{state.message}</Txt> : null}</FullScreenState></Providers>
  if (state.phase === 'blocked') return <Providers>{state.issue === 'session' ? <SessionGate runtime={services.runtime} state={state} /> : <BlockedState issue={state.issue} message={state.message} retry={restart} />}</Providers>
  return (
    <Providers>
      {!state.online && <OfflineStrip kind="offline" />}
      {state.issue === 'maintenance' && <OfflineStrip kind="maintenance" inset={state.online} />}
      <TopInsetConsumed.Provider value={!state.online || state.issue === 'maintenance'}>
      <View style={styles.flex} pointerEvents={state.transition ? 'none' : 'auto'}>
        <NavigationContainer key={state.ownerEpoch} ref={navigation} onReady={() => { resumeIntent(); const pack = services.config.design?.pack; if (pack) navigation.navigate('Pack', { pack }); const route = services.config.design?.route; if (route === 'Help') navigation.navigate('Help', { card: services.config.design?.card }); else if (route) navigation.navigate(route); setNavigationReady(value => value + 1) }} onStateChange={rememberRoute}>
          <Stack.Navigator screenOptions={{ headerShown: false, animation: reducedMotion ? 'fade' : 'default', gestureEnabled: !state.transition, contentStyle: { backgroundColor: color.paper } }}>
            <Stack.Screen name="Home">{({ navigation: stack }: NativeStackScreenProps<RootParams, 'Home'>) => <HomeScreen services={services} onStats={() => stack.navigate('Stats')} onAccount={() => stack.navigate('Account')} onGame={target => stack.navigate('Game', { target })} onPack={pack => stack.navigate('Pack', { pack })} onSolved={puzzleId => stack.navigate('Solved', { puzzleId })} />}</Stack.Screen>
            <Stack.Screen name="Pack">{({ route, navigation: stack }: NativeStackScreenProps<RootParams, 'Pack'>) => <PackScreen services={services} pack={route.params.pack} onBack={() => { if (stack.canGoBack()) stack.goBack(); else stack.replace('Home') }} onGame={(target, replay) => stack.navigate('Game', replay ? { target, replay: true } : { target })} />}</Stack.Screen>
            <Stack.Screen name="Game">{({ route, navigation: stack }: NativeStackScreenProps<RootParams, 'Game'>) => <Board services={services} target={route.params.target} replay={route.params.replay} routeKey={route.key} onSolved={puzzleId => stack.navigate('Solved', { puzzleId })} onBack={() => { if (stack.canGoBack()) stack.goBack(); else stack.replace('Home') }} onNext={openNext(1)} onHome={goHome} />}</Stack.Screen>
            <Stack.Screen name="Solved">{({ route }: NativeStackScreenProps<RootParams, 'Solved'>) => <SolvedRoute services={services} puzzleId={route.params.puzzleId} onNext={openNext(2)} onRestart={openNext(2, true)} onHome={goHome} />}</Stack.Screen>
            <Stack.Screen name="Stats">{({ navigation: stack }: NativeStackScreenProps<RootParams, 'Stats'>) => <StatsScreen services={services} onBack={back(stack)} onGame={target => stack.navigate('Game', { target })} />}</Stack.Screen>
            <Stack.Screen name="Account">{({ navigation: stack }: NativeStackScreenProps<RootParams, 'Account'>) => <AccountScreen services={services} onBack={back(stack)} onLogin={() => stack.navigate('Login')} onRegister={() => stack.navigate('Register')} onDelete={() => stack.navigate('Delete')} onInfo={kind => stack.navigate(kind === 'help' ? 'Help' : kind === 'privacy' ? 'Privacy' : 'Support')} onUsername={mode => stack.navigate('Username', { mode })} />}</Stack.Screen>
            <Stack.Screen name="Username">{({ route, navigation: stack }: NativeStackScreenProps<RootParams, 'Username'>) => <UsernameScreen services={services} mode={route.params.mode} onDone={back(stack)} />}</Stack.Screen>
            <Stack.Screen name="Login">{({ navigation: stack }: NativeStackScreenProps<RootParams, 'Login'>) => <AuthScreen services={services} kind="login" onBack={back(stack)} onSwitch={() => stack.replace('Register')} onGuest={continueGuest} onPrivacy={() => stack.navigate('Privacy')} />}</Stack.Screen>
            <Stack.Screen name="Register">{({ navigation: stack }: NativeStackScreenProps<RootParams, 'Register'>) => <AuthScreen services={services} kind="register" onBack={back(stack)} onSwitch={() => stack.replace('Login')} onGuest={continueGuest} onPrivacy={() => stack.navigate('Privacy')} />}</Stack.Screen>
            <Stack.Screen name="Delete">{({ navigation: stack }: NativeStackScreenProps<RootParams, 'Delete'>) => <DeleteScreen services={services} onBack={back(stack)} />}</Stack.Screen>
            <Stack.Screen name="Help" options={{ presentation: 'fullScreenModal', animation: reducedMotion ? 'fade' : 'slide_from_bottom' }}>{({ route, navigation: stack }: NativeStackScreenProps<RootParams, 'Help'>) => <HowToRoute services={services} card={route.params?.card} onClose={back(stack)} onPractice={practice => { if (practice.kind === 'pack') stack.replace('Pack', { pack: 'BEGINNER' }); else stack.replace('Game', practice.replay ? { target: practice.target, replay: true } : { target: practice.target }) }} />}</Stack.Screen>
            <Stack.Screen name="Privacy">{({ navigation: stack }: NativeStackScreenProps<RootParams, 'Privacy'>) => <InfoScreen kind="privacy" services={services} onBack={back(stack)} />}</Stack.Screen>
            <Stack.Screen name="Support">{({ navigation: stack }: NativeStackScreenProps<RootParams, 'Support'>) => <InfoScreen kind="support" services={services} onBack={back(stack)} />}</Stack.Screen>
          </Stack.Navigator>
        </NavigationContainer>
      </View>
      </TopInsetConsumed.Provider>
      {state.transition && <View accessibilityRole="alert" style={styles.transition}><Txt variant="body" weight={600} color={color.card}>Confirming your account action…</Txt></View>}
    </Providers>
  )
}

const titles = { offline: 'You are offline', session: 'Restore your session', maintenance: 'The service is temporarily unavailable', storage: 'Your saved data needs attention', request: 'Could not continue', upgrade: 'Update ScoreLogic to continue' } as const
function BlockedState({ issue, message, retry }: { issue: keyof typeof titles | null; message: string | null; retry: () => void }) {
  return <FullScreenState icon={issue === 'storage' ? 'lock' : 'offline'} title={titles[issue ?? 'request']} body={message ?? 'Reconnect and try again. Your saved data is preserved.'} actions={[{ title: 'Try again', variant: 'primary', onPress: retry }]} />
}

function Providers({ children }: { children: React.ReactNode }) {
  return <GestureHandlerRootView style={styles.flex}><ToastProvider>{children}</ToastProvider></GestureHandlerRootView>
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  centered: { textAlign: 'center' },
  transition: { backgroundColor: color.forestDeeper, padding: space(3), alignItems: 'center' },
})

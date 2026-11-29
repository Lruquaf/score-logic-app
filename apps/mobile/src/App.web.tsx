import React, { useEffect, useState } from 'react'
import { AccessibilityInfo } from 'react-native'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { useFonts } from 'expo-font'
import { AppRoot } from './ui/navigation/RootStack'
import { Placeholder } from './ui/screens/Placeholder'
import { FullScreenState } from './ui/screens/states/FullScreenState'
import { UpdateRequired } from './ui/screens/states/UpdateRequired'
import { fontMap } from './ui/theme/fonts'
import { createStudioServices, gameScreens, studioScreens, studioStates, type StudioScreen, type StudioState } from './design/fixtures'
import type { Services } from './ui/services'
import './design/studio.css'

const devices = [{ label: 'Kompakt Android', width: 360, height: 780 }, { label: 'Standart telefon', width: 390, height: 844 }, { label: 'Büyük telefon', width: 430, height: 932 }, { label: 'Tablet', width: 768, height: 1024 }]
const params = new URLSearchParams(window.location.search)
const screenParam = (studioScreens as readonly string[]).includes(params.get('screen') ?? '') ? params.get('screen') as StudioScreen : 'Home'
const stateParam = (studioStates as readonly string[]).includes(params.get('state') ?? '') ? params.get('state') as StudioState : 'ready'
const reduceParam = params.get('reduce') === '1'
// How to play: `card=4` opens the solving demo, `card=5` the Analyze card (1-6).
const cardParam = Math.min(6, Math.max(1, Number(params.get('card')) || 1))
const deviceParam = Math.max(0, devices.findIndex(d => String(d.width) === params.get('device')))

// Studio-only override: the canvas iframe forces the OS reduce-motion query so useReducedMotion needs no studio knowledge.
if (params.get('canvas') === '1' && reduceParam) AccessibilityInfo.isReduceMotionEnabled = async () => true

/** Screens with a real shell route (or states that replace the whole shell) go through AppRoot; the rest show their placeholder. */
const throughShell = (screen: StudioScreen, state: StudioState) => screen.startsWith('Home') || screen === 'Pack' || gameScreens.has(screen) || screen.startsWith('Stats') || screen.startsWith('Account') || ['Login', 'Register', 'Delete', 'How to play'].includes(screen) || state === 'session-gate' || state === 'offline' || state === 'conflict'

function Canvas() {
  const [services, setServices] = useState<Services | null>(null), [error, setError] = useState<string | null>(null)
  const [fontsLoaded, fontError] = useFonts(fontMap)
  useEffect(() => {
    let active = true, current: Services | undefined
    void createStudioServices(stateParam, screenParam, cardParam).then(value => { current = value; if (active) setServices(value); else value.controller.dispose() }).catch(reason => { if (active) setError(String(reason)) })
    return () => { active = false; current?.controller.dispose() }
  }, [])
  if (error || fontError) return <div role="alert">Studio could not load: {error ?? fontError?.message}</div>
  const metrics = { frame: { x: 0, y: 0, width: window.innerWidth, height: window.innerHeight }, insets: { top: 0, bottom: 0, left: 0, right: 0 } }
  if (!services || !fontsLoaded) return <SafeAreaProvider initialMetrics={metrics}><FullScreenState icon="timer" title="Preparing the design canvas" pendingLabel="Preparing the design canvas" actions={[]} /></SafeAreaProvider>
  return <SafeAreaProvider initialMetrics={metrics}>
    {stateParam === 'update-required'
      ? <UpdateRequired storeUrl="https://design.scorelogic.invalid/store" />
      : throughShell(screenParam, stateParam) ? <AppRoot services={services} /> : <Placeholder title={screenParam} />}
  </SafeAreaProvider>
}
function Studio() {
  const [screen, setScreen] = useState<StudioScreen>(screenParam), [state, setState] = useState<StudioState>(stateParam), [device, setDevice] = useState(deviceParam), [reduce, setReduce] = useState(reduceParam), [card, setCard] = useState(cardParam), [revision, setRevision] = useState(0)
  const size = devices[device]
  const src = `/?canvas=1&screen=${encodeURIComponent(screen)}&state=${state}&device=${size.width}&reduce=${reduce ? 1 : 0}&card=${card}&reset=${revision}`
  useEffect(() => { const p = new URLSearchParams({ screen, state, device: String(size.width), reduce: reduce ? '1' : '0', ...(screen === 'How to play' ? { card: String(card) } : {}) }); history.replaceState(null, '', `/?${p}`) }, [screen, state, size.width, reduce, card])
  return <div className="studio"><header className="studio-header"><a className="studio-brand" href="/">scorelogic<span>DESIGN STUDIO</span></a><span className="studio-live"><i /> Local · Fast Refresh</span></header>
    <div className="studio-layout"><aside className="studio-sidebar"><div className="studio-label">ÇALIŞMA ALANI / 02</div><h1>Ekran önizlemesi</h1><p className="studio-description">Gerçek React Native bileşenleri. Yerel örnek veriler. Yayındaki hesaba veya veritabanına bağlantı yok.</p>
      <label className="studio-field">Ekran<select aria-label="Ekran" value={screen} onChange={event => setScreen(event.target.value as StudioScreen)}>{studioScreens.map(value => <option key={value}>{value}</option>)}</select></label>
      <label className="studio-field">Durum<select aria-label="Örnek durum" value={state} onChange={event => setState(event.target.value as StudioState)}>{studioStates.map(value => <option key={value}>{value}</option>)}</select></label>
      <label className="studio-field">Ekran boyutu<select aria-label="Ekran boyutu" value={device} onChange={event => setDevice(Number(event.target.value))}>{devices.map((d, i) => <option key={d.label} value={i}>{d.label} · {d.width} × {d.height}</option>)}</select></label>
      {screen === 'How to play' ? <label className="studio-field">Kart<select aria-label="How to play kartı" value={card} onChange={event => setCard(Number(event.target.value))}>{[1, 2, 3, 4, 5, 6].map(value => <option key={value} value={value}>{value === 4 ? '4 · Çözüm demosu' : value === 5 ? '5 · Analyze' : value}</option>)}</select></label> : null}
      <label className="studio-check"><input type="checkbox" checked={reduce} onChange={event => setReduce(event.target.checked)} /> Reduce motion</label><button type="button" className="studio-reset" onClick={() => setRevision(v => v + 1)}>Örneği sıfırla ↻</button>
      <p className="studio-footnote">Henüz yapılmamış ekranlar başlık yer tutucusu gösterir. Native klavye, VoiceOver/TalkBack ve gerçek OS metin ölçeği cihazda ayrıca test edilir.</p>
    </aside><main className="studio-stage"><div className="studio-stage-heading"><span>{screen} / {size.width} × {size.height}</span><span>Örnek sahne · Railway bağlantısı yok</span></div><div className="studio-artboards"><section className="studio-artboard"><div className="studio-artboard-label"><span>YENİ ARAYÜZ</span><span>{state}</span></div><iframe title="Yeni tasarım önizlemesi" src={src} style={{ width: size.width, height: size.height }} /></section></div><p className="studio-stage-caption">Genişliği değiştirdiğinde iframe’in gerçek viewport’u değişir. Kod değişiklikleri Fast Refresh ile bu ekranlara gelir.</p></main></div>
  </div>
}
export default function WebApp() { return params.get('canvas') === '1' ? <Canvas /> : <Studio /> }

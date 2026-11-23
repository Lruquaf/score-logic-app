import React, { useEffect, useRef, useState } from 'react'
import { AccessibilityInfo, AppState, Platform, Pressable, StyleSheet, View } from 'react-native'
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import { Icon, IconButton, Txt, gradientBg } from '../../kit/index.ts'
import { color, space } from '../../theme/tokens.ts'
import { boxesAt, demoFixtures, demoSteps, demoTable, type DemoBox, type DemoStep, type DemoTeam } from './demoScript.ts'
import { DemoCell, DemoFixture, columns, rowLabel } from './Illustrations.tsx'
import { usePop, useToggle } from './motion.ts'

/** Autoplay: each step stays 3 s; "Solved!" holds a little longer before the demo starts again. */
export const STEP_MS = 3000
export const SOLVED_HOLD_MS = 2000
const last = demoSteps.length - 1

const rowOn = (step: DemoStep, team: DemoTeam) => step.focus.kind === 'row' && step.focus.team === team
const goalsOn = (step: DemoStep, team: DemoTeam) => step.focus.kind === 'goals' && step.focus.teams.includes(team)

/** Childless highlight behind a row or a GF cell; only its opacity animates. */
function Glow({ on, reduced, tone }: { on: boolean; reduced: boolean; tone: 'row' | 'cell' }) {
  const progress = useToggle(on, reduced)
  const style = useAnimatedStyle(() => ({ opacity: progress.get() }))
  return <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, tone === 'row' ? styles.rowGlow : styles.cellGlow, style]} />
}

/** GF value: light digit on the board, dark digit on the lime highlight; the two cross-fade. */
function Goals({ value, on, reduced }: { value: number; on: boolean; reduced: boolean }) {
  const progress = useToggle(on, reduced)
  const dark = useAnimatedStyle(() => ({ opacity: progress.get() }))
  const light = useAnimatedStyle(() => ({ opacity: 1 - progress.get() }))
  return (
    <View testID={on ? 'demo-goals-on' : undefined} style={styles.goals}>
      <Glow on={on} reduced={reduced} tone="cell" />
      <Animated.View style={light}><Txt variant="body" weight={600} color={color.boardInk} maxFontSizeMultiplier={1.6} style={styles.digitGF}>{value}</Txt></Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, styles.center, dark]}><Txt variant="body" weight={800} color={color.ink} maxFontSizeMultiplier={1.6} style={styles.digitGF}>{value}</Txt></Animated.View>
    </View>
  )
}

/** The mark or digit inside an empty box, popping in whenever it changes (keyed by content). */
function Fill({ box, reduced }: { box: Exclude<DemoBox, { kind: 'empty' }>; reduced: boolean }) {
  const style = usePop(reduced)
  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.fill, box.kind === 'mark' ? styles.mark : styles.digit, style]}>
      <Txt variant={box.kind === 'mark' ? 'cardTitle' : 'cell'} weight={800} color={box.kind === 'mark' ? color.markInk : color.ink} maxFontSizeMultiplier={1.3} style={box.kind === 'mark' ? styles.markText : styles.digitText}>{box.kind === 'mark' ? box.mark : box.value}</Txt>
    </Animated.View>
  )
}

function Slot({ box, reduced }: { box: DemoBox; reduced: boolean }) {
  return <View><DemoCell />{box.kind === 'empty' ? null : <Fill key={box.kind === 'mark' ? box.mark : `n${box.value}`} box={box} reduced={reduced} />}</View>
}

const spoken = (box: DemoBox) => (box.kind === 'empty' ? 'empty' : box.kind === 'score' ? String(box.value) : box.mark === '=' ? 'draw' : box.mark === 'W' ? 'win' : 'loss')

function StepLink({ label, icon, side, disabled, onPress }: { label: string; icon: 'back' | 'chevron'; side: 'left' | 'right'; disabled: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} hitSlop={4} style={[styles.link, side === 'right' && styles.linkRight, disabled && styles.off]}>
      {side === 'left' ? <Icon name={icon} size={16} color={color.field} /> : null}
      <Txt variant="body" weight={800} color={color.field} style={styles.linkText}>{label}</Txt>
      {side === 'right' ? <Icon name={icon} size={16} color={color.field} /> : null}
    </Pressable>
  )
}

/**
 * Card 4 (mockup 09): the mini puzzle solves itself in seven steps. Autoplay runs only while the card is the visible
 * page of a focused route, the app is in the foreground, no screen reader runs, the player has not paused or stepped
 * by hand, and motion is allowed.
 * Under reduced motion there is no autoplay and no pop: the player steps through a static view.
 */
export function SolvingDemo({ active, reduced }: { active: boolean; reduced: boolean }) {
  const [step, setStep] = useState(0), [paused, setPaused] = useState(false)
  const [foreground, setForeground] = useState(AppState.currentState !== 'background' && AppState.currentState !== 'inactive')
  const manual = useRef(false)
  // A screen reader user steps by hand: autoplay would move the content under their focus.
  const [screenReader, setScreenReader] = useState(false)
  const playing = active && foreground && !paused && !reduced && !screenReader
  useEffect(() => { const sub = AppState.addEventListener('change', next => setForeground(next === 'active')); return () => sub.remove() }, [])
  useEffect(() => {
    let alive = true, changed = false
    const sub = AccessibilityInfo.addEventListener('screenReaderChanged', value => { changed = true; setScreenReader(value) })
    void AccessibilityInfo.isScreenReaderEnabled().then(value => { if (alive && !changed) setScreenReader(value) }).catch(() => undefined)
    return () => { alive = false; sub.remove() }
  }, [])

  useEffect(() => {
    if (!playing) return
    const timer = setTimeout(() => { manual.current = false; setStep(current => (current === last ? 0 : current + 1)) }, step === last ? STEP_MS + SOLVED_HOLD_MS : STEP_MS)
    return () => clearTimeout(timer)
  }, [playing, step])

  // Progress across the whole demo; it fills over each step while playing and sits at the step's end otherwise.
  const bar = useSharedValue((step + 1) / demoSteps.length)
  useEffect(() => {
    const end = (step + 1) / demoSteps.length
    cancelAnimation(bar)
    if (!playing) { bar.set(end); return }
    bar.set(step / demoSteps.length)
    bar.set(withTiming(end, { duration: STEP_MS, easing: Easing.linear }))
  }, [playing, step, bar])
  const fill = useAnimatedStyle(() => ({ transform: [{ scaleX: bar.get() }] }))

  // A step the player chose is read out on iOS (Android uses the polite live region); autoplay never interrupts.
  useEffect(() => {
    if (manual.current && Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(demoSteps[step].caption)
  }, [step])

  const goTo = (next: number) => { manual.current = true; setPaused(true); setStep(next) }
  const replay = () => { manual.current = reduced; setPaused(false); setStep(0) }
  const current = demoSteps[step], boxes = boxesAt(step)
  const caption = usePop(reduced, false)

  return (
    <View testID="solving-demo" style={styles.demo}>
      <View style={[styles.table, gradientBg('board')]}>
        <View style={styles.tr} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          <Txt variant="label" weight={800} color={color.boardLabel} style={styles.team} maxFontSizeMultiplier={1.6}>Team</Txt>
          {columns.map(key => <Txt key={key} variant="label" weight={800} color={color.boardLabel} style={styles.num} maxFontSizeMultiplier={1.6}>{key}</Txt>)}
        </View>
        {demoTable.map(row => (
          <View key={row.team} testID={rowOn(current, row.team) ? 'demo-row-on' : undefined} accessible accessibilityLabel={`${rowLabel(row)}${rowOn(current, row.team) || goalsOn(current, row.team) ? ', highlighted' : ''}`} style={styles.tr}>
            <Glow on={rowOn(current, row.team)} reduced={reduced} tone="row" />
            <Txt variant="body" weight={800} color={color.boardInk} style={styles.team} maxFontSizeMultiplier={1.6}>{row.team}</Txt>
            {columns.map(key => key === 'GF'
              ? <View key={key} style={styles.numBox}><Goals value={row.GF} on={goalsOn(current, row.team)} reduced={reduced} /></View>
              : <Txt key={key} variant="body" weight={600} color={color.boardInk} style={styles.num} maxFontSizeMultiplier={1.6}>{row[key]}</Txt>)}
          </View>
        ))}
      </View>

      <View style={styles.fixtures}>
        {demoFixtures.map(fixture => {
          const pair = fixture.given ? null : boxes[fixture.id]
          const label = fixture.given ? `${fixture.home} ${fixture.given[0]}, ${fixture.away} ${fixture.given[1]}, given` : `${fixture.home} ${spoken(pair![0])}, ${fixture.away} ${spoken(pair![1])}`
          return (
            <View key={fixture.id} accessible accessibilityLabel={label}>
              <DemoFixture home={fixture.home} away={fixture.away}
                left={fixture.given ? <DemoCell value={fixture.given[0]} /> : <Slot box={pair![0]} reduced={reduced} />}
                right={fixture.given ? <DemoCell value={fixture.given[1]} /> : <Slot box={pair![1]} reduced={reduced} />} />
            </View>
          )
        })}
      </View>

      <View testID="demo-say" style={styles.say} accessibilityLiveRegion={playing ? 'none' : 'polite'}>
        <Animated.View key={step} style={caption}>
          <Txt testID="demo-caption" variant="body" weight={600} accessibilityLabel={`Step ${step + 1} of ${demoSteps.length}. ${current.caption}`} style={styles.sayText}>{current.caption}</Txt>
        </Animated.View>
      </View>
      <View style={styles.track} accessibilityRole="progressbar" accessibilityLabel="Demo progress" accessibilityValue={{ min: 1, max: demoSteps.length, now: step + 1, text: `Step ${step + 1} of ${demoSteps.length}` }}>
        <Animated.View style={[styles.bar, fill]} />
      </View>
      <View style={styles.controls}>
        <StepLink label="Previous step" icon="back" side="left" disabled={step === 0} onPress={() => goTo(step - 1)} />
        <View style={styles.middle}>
          {reduced || screenReader ? null : <IconButton icon={paused ? 'play' : 'pause'} label={paused ? 'Play demo' : 'Pause demo'} onPress={() => { manual.current = false; setPaused(value => !value) }} />}
          <IconButton icon="restart" label="Replay demo" onPress={replay} />
        </View>
        <StepLink label="Next step" icon="chevron" side="right" disabled={step === last} onPress={() => goTo(step + 1)} />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  demo: { gap: space(2) },
  table: { borderRadius: 16, paddingVertical: space(2), paddingHorizontal: space(2.5) },
  tr: { flexDirection: 'row', alignItems: 'center', minHeight: 26, paddingHorizontal: space(1) },
  rowGlow: { backgroundColor: 'rgba(209,235,155,0.28)', borderRadius: 6 },
  cellGlow: { backgroundColor: color.lime, borderRadius: 6 },
  team: { flex: 1.4 },
  num: { flex: 1, textAlign: 'center', fontVariant: ['tabular-nums'] },
  numBox: { flex: 1, alignItems: 'center' },
  goals: { minWidth: 28, minHeight: 22, alignItems: 'center', justifyContent: 'center' },
  center: { alignItems: 'center', justifyContent: 'center' },
  // No flex here: in this auto-height column, native Yoga grows a flex child to the scroll view's open height.
  digitGF: { textAlign: 'center', fontVariant: ['tabular-nums'] },
  fixtures: { backgroundColor: color.card, borderRadius: 16, paddingVertical: space(1.5), paddingHorizontal: space(2.5), gap: space(1), boxShadow: '0 4px 14px rgba(23,75,54,0.08)' },
  fill: { borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  mark: { backgroundColor: color.markSoft },
  digit: { backgroundColor: color.card, borderWidth: 1.5, borderColor: color.field },
  markText: { fontSize: 13 },
  digitText: { fontSize: 18 },
  say: { minHeight: 58, borderRadius: 14, backgroundColor: color.activeSoft, borderWidth: 1.5, borderColor: color.mintEdge, paddingVertical: space(2), paddingHorizontal: space(3), justifyContent: 'center' },
  sayText: { fontSize: 14, lineHeight: 19 },
  track: { height: 4, borderRadius: 4, backgroundColor: color.mint, overflow: 'hidden' },
  bar: { height: 4, width: '100%', backgroundColor: color.field, transformOrigin: 'left' },
  controls: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', rowGap: space(1) },
  middle: { flexDirection: 'row', gap: space(2) },
  link: { minHeight: 44, minWidth: 44, flexDirection: 'row', alignItems: 'center', gap: space(1), paddingHorizontal: space(1) },
  linkRight: { justifyContent: 'flex-end' },
  linkText: { flexShrink: 1 },
  off: { opacity: 0.4 },
})

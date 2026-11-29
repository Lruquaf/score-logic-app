import React from 'react'
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import Svg, { Circle } from 'react-native-svg'
import { color, gradient, radius, shadow, space } from '../theme/tokens.ts'
import { Txt } from './Text.tsx'

export function Card({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>
}

/** Vertical gradient surface; the solid second colour shows wherever backgroundImage is not rendered. */
export function gradientBg(tone: 'board' | 'continue'): ViewStyle {
  const colors = gradient[tone]
  return { backgroundColor: colors[1], experimental_backgroundImage: `linear-gradient(${colors[0]}, ${colors[1]})` } as ViewStyle
}

/** Dark (board) or green (continue) scoreboard strip with label/value pairs. */
export function ScoreboardStrip({ items, tone }: { items: { label: string; value: string }[]; tone: 'board' | 'continue' }) {
  return (
    <View style={[styles.strip, gradientBg(tone)]}>
      {items.map(item => (
        <View key={item.label} style={styles.stat} accessible accessibilityLabel={`${item.label} ${item.value}`}>
          <Txt variant="label" color={color.boardLabel} importantForAccessibility="no">{item.label}</Txt>
          <Txt variant="stat" color={color.card} importantForAccessibility="no">{item.value}</Txt>
        </View>
      ))}
    </View>
  )
}

/** `continue` draws a white fill on a deep green track for the Continue card's gradient. */
export function ProgressBar({ value, tone = 'mint', testID }: { value: number; tone?: 'mint' | 'continue'; testID?: string }) {
  const pct = Math.round(Math.min(1, Math.max(0, value)) * 100)
  return (
    <View testID={testID} style={[styles.track, tone === 'continue' && styles.continueTrack]} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: pct }}>
      <View style={[styles.fill, tone === 'continue' && styles.continueFill, { width: `${pct}%` }]} />
    </View>
  )
}

const RING = 56
const STROKE = 6

/** `description` overrides the spoken label when the drawn text is a symbol such as a dash. */
export function Ring({ value, label, description }: { value: number; label: string; description?: string }) {
  const v = Math.min(1, Math.max(0, value))
  const r = (RING - STROKE) / 2
  const c = 2 * Math.PI * r
  return (
    <View style={styles.ring} accessible accessibilityRole="progressbar" accessibilityLabel={description ?? label} accessibilityValue={{ min: 0, max: 100, now: Math.round(v * 100) }}>
      <Svg width={RING} height={RING} style={StyleSheet.absoluteFill} accessible={false}>
        <Circle cx={RING / 2} cy={RING / 2} r={r} stroke={color.mint} strokeWidth={STROKE} fill="none" />
        <Circle cx={RING / 2} cy={RING / 2} r={r} stroke={color.field} strokeWidth={STROKE} fill="none" strokeLinecap="round"
          strokeDasharray={`${c * v} ${c}`} transform={`rotate(-90 ${RING / 2} ${RING / 2})`} />
      </Svg>
      <Txt variant="cardTitle" importantForAccessibility="no" maxFontSizeMultiplier={1.3}>{label}</Txt>
    </View>
  )
}

const styles = StyleSheet.create({
  card: { backgroundColor: color.card, borderRadius: radius.card, padding: space(4), boxShadow: shadow.card },
  strip: { flexDirection: 'row', borderRadius: radius.card, paddingVertical: space(3), paddingHorizontal: space(4), gap: space(4), borderBottomWidth: 4, borderBottomColor: color.forestDeep },
  stat: { flex: 1, gap: 2 },
  track: { height: 8, borderRadius: 4, backgroundColor: color.mint, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4, backgroundColor: color.field },
  continueTrack: { height: 6, borderRadius: 3, backgroundColor: color.fieldDeep },
  continueFill: { height: 6, borderRadius: 3, backgroundColor: color.card },
  ring: { width: RING, height: RING, alignItems: 'center', justifyContent: 'center' },
})

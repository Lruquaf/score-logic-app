import React, { memo, useEffect, useRef } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import { Txt } from '../../kit/index.ts'
import { useReducedMotion } from '../../motion/useReducedMotion.ts'
import { color, motion, radius } from '../../theme/tokens.ts'

export type CellState = 'given' | 'entry' | 'active' | 'hint' | 'answer' | 'wrong'

const looks: Record<CellState, { bg: string; line: string; ink: string }> = {
  given: { bg: color.forest, line: color.forestDeeper, ink: color.lime },
  entry: { bg: color.card, line: color.cellLine, ink: color.ink },
  active: { bg: color.activeSoft, line: color.field, ink: color.ink },
  hint: { bg: color.hint, line: color.hintInk, ink: color.hintInk },
  // Placeholder look; the revealed-answer styling is finalised with the Solved/Reveal work.
  answer: { bg: color.mint, line: color.mintEdge, ink: color.ink },
  wrong: { bg: color.dangerSoft, line: color.danger, ink: color.ink },
}

/** One score box, 40x46. Only entry/active/wrong cells are pressable; the digit settles in with a 140 ms scale. */
export const ScoreCell = memo(function ScoreCell({ value, state, candidates, legacyNote, label, hint, onPress, disabled }: {
  value: number | null; state: CellState; candidates: number[] | null; legacyNote: boolean; label: string; hint?: string; onPress: () => void; disabled?: boolean
}) {
  const reduced = useReducedMotion()
  const look = looks[state]
  const editable = (state === 'entry' || state === 'active' || state === 'wrong') && !disabled
  const scale = useSharedValue(1), opacity = useSharedValue(1)
  const previous = useRef(value)
  useEffect(() => {
    if (previous.current === value) return
    previous.current = value
    if (value === null) return
    const timing = { duration: motion.digit, easing: Easing.bezier(...motion.easeOut) }
    opacity.set(0); opacity.set(withTiming(1, timing))
    if (!reduced) { scale.set(0.9); scale.set(withTiming(1, timing)) }
  }, [value, reduced, opacity, scale])
  const digit = useAnimatedStyle(() => ({ opacity: opacity.get(), transform: [{ scale: scale.get() }] }))
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ disabled: !editable, selected: state === 'active' }}
      disabled={!editable}
      onPress={onPress}
      hitSlop={{ left: 4, right: 4, top: 1, bottom: 1 }}
      style={[styles.cell, { backgroundColor: look.bg, borderColor: look.line }, state === 'active' && styles.ring]}
    >
      {value !== null
        ? <Animated.View style={digit}><Txt variant="cell" color={look.ink} maxFontSizeMultiplier={1.3} importantForAccessibility="no">{value}</Txt></Animated.View>
        : candidates && candidates.length > 0
          ? <View style={styles.candidates} importantForAccessibility="no-hide-descendants">{candidates.map(n => <Txt key={n} variant="label" color={color.field} maxFontSizeMultiplier={1.3} style={styles.candidate}>{n}</Txt>)}</View>
          : <Txt variant="cell" color={color.faintSoft} maxFontSizeMultiplier={1.3} importantForAccessibility="no">–</Txt>}
      {state === 'hint' && <Txt variant="label" color={color.hintInk} maxFontSizeMultiplier={1.3} style={styles.corner}>Hint</Txt>}
      {state === 'wrong' && <Txt variant="label" color={color.danger} maxFontSizeMultiplier={1.3} style={styles.corner}>!</Txt>}
      {legacyNote && value === null && <View style={styles.noteDot} />}
    </Pressable>
  )
})

const styles = StyleSheet.create({
  cell: { width: 40, height: 46, borderRadius: radius.cell, borderWidth: 1.5, borderBottomWidth: 4, alignItems: 'center', justifyContent: 'center' },
  ring: { boxShadow: '0 0 0 4px rgba(48,116,73,0.15)' },
  candidates: { flexDirection: 'row', flexWrap: 'wrap', width: 34, justifyContent: 'center' },
  candidate: { width: 11, textAlign: 'center', fontSize: 9, letterSpacing: 0 },
  corner: { position: 'absolute', top: 1, right: 3, fontSize: 7, letterSpacing: 0.2 },
  noteDot: { position: 'absolute', bottom: 3, width: 4, height: 4, borderRadius: 2, backgroundColor: color.field },
})

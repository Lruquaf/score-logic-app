import React, { memo, useEffect, useRef } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import Animated, { Easing, useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated'
import { candidateMarks } from '../../../core/notes.ts'
import { Txt } from '../../kit/index.ts'
import { useReducedMotion } from '../../motion/useReducedMotion.ts'
import { color, motion, radius } from '../../theme/tokens.ts'

export type CellState = 'given' | 'entry' | 'active' | 'hint' | 'answer' | 'wrong'

export const cellLooks: Record<CellState, { bg: string; line: string; ink: string }> = {
  given: { bg: color.forest, line: color.forestDeeper, ink: color.lime },
  entry: { bg: color.card, line: color.cellLine, ink: color.ink },
  active: { bg: color.activeSoft, line: color.field, ink: color.ink },
  hint: { bg: color.hint, line: color.hintInk, ink: color.hintInk },
  // Revealed answer (spec 8.5): white, field-coloured digit, small "Answer" label in the corner.
  answer: { bg: color.card, line: color.cellLine, ink: color.field },
  wrong: { bg: color.dangerSoft, line: color.danger, ink: color.ink },
}

/** Spec §9: a hinted cell pulses once over 250 ms, a cell marked by Check over 200 ms; reduced motion keeps only the colour change. */
const pulseMs: Partial<Record<CellState, number>> = { hint: 250, wrong: 200 }

/**
 * One score box, 40x46. Only entry/active/wrong cells are pressable; the digit settles in with a 140 ms scale.
 * `selected` lets a wrong cell stay marked while it is the active cell.
 */
export const ScoreCell = memo(function ScoreCell({ value, state, selected = state === 'active', candidates, legacyNote, label, hint, onPress, disabled }: {
  value: number | null; state: CellState; selected?: boolean; candidates: number[] | null; legacyNote: boolean; label: string; hint?: string; onPress: () => void; disabled?: boolean
}) {
  const reduced = useReducedMotion()
  const look = cellLooks[state]
  const marks = value === null && candidates ? candidateMarks(candidates) : []
  const editable = (state === 'entry' || state === 'active' || state === 'wrong') && !disabled
  const scale = useSharedValue(1), opacity = useSharedValue(1)
  const previous = useRef(value), previousState = useRef(state)
  useEffect(() => {
    if (previous.current === value) return
    previous.current = value
    if (value === null) return
    const timing = { duration: motion.digit, easing: Easing.bezier(...motion.easeOut) }
    opacity.set(0); opacity.set(withTiming(1, timing))
    if (!reduced) { scale.set(0.9); scale.set(withTiming(1, timing)) }
  }, [value, reduced, opacity, scale])
  useEffect(() => {
    if (previousState.current === state) return
    previousState.current = state
    const duration = pulseMs[state]
    if (!duration || reduced) return
    const easing = Easing.bezier(...motion.easeOut)
    scale.set(withSequence(withTiming(1.12, { duration: duration * 0.4, easing }), withTiming(1, { duration: duration * 0.6, easing })))
  }, [state, reduced, scale])
  const digit = useAnimatedStyle(() => ({ opacity: opacity.get(), transform: [{ scale: scale.get() }] }))
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ disabled: !editable, selected }}
      disabled={!editable}
      onPress={onPress}
      hitSlop={{ left: 4, right: 4, top: 1, bottom: 1 }}
      style={[styles.cell, { backgroundColor: marks.length && state !== 'wrong' ? color.activeSoft : look.bg, borderColor: look.line }, selected && styles.ring]}
    >
      {value !== null
        ? <Animated.View style={digit}><Txt variant="cell" color={look.ink} maxFontSizeMultiplier={1.3} importantForAccessibility="no">{value}</Txt></Animated.View>
        : marks.length > 0
          ? <View style={styles.candidates} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>{marks.map(mark => <Txt key={mark} variant="label" weight={700} color={color.field} maxFontSizeMultiplier={1.3} style={[styles.candidate, mark === '10+' && styles.more]}>{mark}</Txt>)}</View>
          : <Txt variant="cell" color={color.faintSoft} maxFontSizeMultiplier={1.3} importantForAccessibility="no">–</Txt>}
      {state === 'hint' && <Txt variant="label" color={color.hintInk} maxFontSizeMultiplier={1.3} style={styles.corner}>Hint</Txt>}
      {state === 'answer' && <Txt variant="label" color={color.field} maxFontSizeMultiplier={1.3} style={styles.corner}>Answer</Txt>}
      {state === 'wrong' && (
        <View testID="wrong-badge" style={styles.badge} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          <Txt variant="label" color={color.card} maxFontSizeMultiplier={1} style={styles.badgeMark}>!</Txt>
        </View>
      )}
      {legacyNote && value === null && <View style={styles.noteDot} />}
    </Pressable>
  )
})

const styles = StyleSheet.create({
  cell: { width: 40, height: 46, borderRadius: radius.cell, borderWidth: 1.5, borderBottomWidth: 4, alignItems: 'center', justifyContent: 'center' },
  ring: { boxShadow: '0 0 0 4px rgba(48,116,73,0.15)' },
  // 3x3 grid inside the 37 pt inner width: three 11 pt columns (the "10+" mark is 15 pt), 9.5 pt digits (mockup 05 `.cand`).
  candidates: { flexDirection: 'row', flexWrap: 'wrap', width: 37, justifyContent: 'flex-start' },
  candidate: { width: 11, height: 12, textAlign: 'center', fontSize: 9.5, lineHeight: 12, letterSpacing: 0 },
  more: { width: 15, fontSize: 8.5, letterSpacing: -0.3 },
  corner: { position: 'absolute', top: 1, right: 3, fontSize: 7, letterSpacing: 0.2 },
  // Round danger badge in the top-right corner, clear of the centred digit and inside the 40x46 box (mockup 04).
  badge: { position: 'absolute', top: 2, right: 2, width: 15, height: 15, borderRadius: 7.5, backgroundColor: color.danger, alignItems: 'center', justifyContent: 'center' },
  badgeMark: { fontSize: 10, lineHeight: 12, letterSpacing: 0 },
  noteDot: { position: 'absolute', bottom: 3, width: 4, height: 4, borderRadius: 2, backgroundColor: color.field },
})

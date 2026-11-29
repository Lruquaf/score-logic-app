import React, { useEffect, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated'
import { useReducedMotionPreference } from '../../motion/useReducedMotion.ts'
import { color, motion } from '../../theme/tokens.ts'

const PIECES = 24
const TOTAL_MS = 1200
const MAX_DELAY = 140
const palette = [color.lime, color.field, color.card, '#CFE6C4']

/** Deterministic spread so the layout is stable; each piece has its own delay, spin and drop. */
const pieces = Array.from({ length: PIECES }, (_, i) => ({
  left: `${((i * 37) % 96) + 2}%` as `${number}%`,
  top: (i * 13) % 40,
  delay: (i % 8) * 20,
  fall: 70 + ((i * 29) % 70),
  spin: (i % 2 ? 1 : -1) * (180 + ((i * 53) % 220)),
  bg: palette[i % palette.length],
}))

function Piece({ spec }: { spec: typeof pieces[number] }) {
  const progress = useSharedValue(0)
  useEffect(() => {
    progress.set(withDelay(spec.delay, withTiming(1, { duration: TOTAL_MS - MAX_DELAY, easing: Easing.bezier(...motion.easeOut) })))
  }, [progress, spec.delay])
  const style = useAnimatedStyle(() => {
    const p = progress.get()
    return { opacity: (p < 0.7 ? Math.min(1, p * 8) : (1 - p) / 0.3) * 0.9, transform: [{ translateY: p * spec.fall }, { rotate: `${p * spec.spin}deg` }] }
  })
  return <Animated.View testID="confetti-piece" style={[styles.piece, { left: spec.left, top: spec.top, backgroundColor: spec.bg }, style]} />
}

/** One short burst on mount. Nothing renders under reduced motion, and the pieces unmount when done. */
export function Confetti() {
  const { reduced, resolved } = useReducedMotionPreference()
  const [done, setDone] = useState(false)
  const play = resolved && !reduced && !done
  useEffect(() => {
    if (!play) return
    const timer = setTimeout(() => setDone(true), TOTAL_MS)
    return () => clearTimeout(timer)
  }, [play])
  if (!play) return null
  return <View testID="confetti" pointerEvents="none" style={StyleSheet.absoluteFill} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>{pieces.map((spec, i) => <Piece key={i} spec={spec} />)}</View>
}

const styles = StyleSheet.create({ piece: { position: 'absolute', width: 7, height: 12, borderRadius: 2 } })

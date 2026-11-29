import React, { useEffect } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated'
import { Icon } from '../../kit/index.ts'
import { motion } from '../../theme/tokens.ts'

/** Gap between earned stars filling in on the solved screen (spec: about 120 ms each). */
export const STAR_STAGGER_MS = 120
const easing = Easing.bezier(...motion.easeOut)

/**
 * Three star slots, the first `stars` filled. Server-decided: the client never computes stars.
 * `animate` pops the earned stars in one after another (scale and opacity only); reduced motion shows them at once.
 */
export function StarRow({ stars, size, earned, empty, reduced = true, animate = false, testID }: {
  stars: number; size: number; earned: string; empty: string; reduced?: boolean; animate?: boolean; testID?: string
}) {
  return (
    <View testID={testID} accessible accessibilityRole="image" accessibilityLabel={`${stars} of 3 stars`} style={[styles.row, { gap: Math.max(1, size / 6) }]}>
      {[0, 1, 2].map(slot => <Slot key={slot} on={slot < stars} size={size} earned={earned} empty={empty} delay={animate && !reduced ? 200 + slot * STAR_STAGGER_MS : null} />)}
    </View>
  )
}

function Slot({ on, size, earned, empty, delay }: { on: boolean; size: number; earned: string; empty: string; delay: number | null }) {
  const progress = useSharedValue(delay === null || !on ? 1 : 0)
  useEffect(() => {
    if (delay === null || !on) { progress.set(1); return }
    progress.set(withDelay(delay, withTiming(1, { duration: 220, easing })))
  }, [delay, on, progress])
  const pop = useAnimatedStyle(() => ({ opacity: progress.get(), transform: [{ scale: 0.6 + 0.4 * progress.get() }] }))
  return (
    <View style={{ width: size, height: size }}>
      <Icon name="star" size={size} color={empty} />
      {on ? <Animated.View style={[StyleSheet.absoluteFill, pop]}><Icon name="star" size={size} color={earned} filled /></Animated.View> : null}
    </View>
  )
}

const styles = StyleSheet.create({ row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' } })

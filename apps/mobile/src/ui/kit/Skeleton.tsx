import React, { useEffect } from 'react'
import { type DimensionValue } from 'react-native'
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated'
import { useReducedMotion } from '../motion/useReducedMotion.ts'
import { color } from '../theme/tokens.ts'

/** Placeholder block with a 1.2 s linear shimmer (opacity only); static under reduced motion. */
export function Skeleton({ width, height, radius, testID }: { width: DimensionValue; height: number; radius: number; testID?: string }) {
  const reduced = useReducedMotion()
  const pulse = useSharedValue(0)
  useEffect(() => {
    if (reduced) { pulse.set(0); return }
    pulse.set(withRepeat(withTiming(1, { duration: 1200, easing: Easing.linear }), -1, true))
  }, [reduced, pulse])
  const style = useAnimatedStyle(() => ({ opacity: 1 - pulse.get() * 0.5 }))
  return <Animated.View testID={testID} accessible={false} importantForAccessibility="no" style={[{ width, height, borderRadius: radius, backgroundColor: color.mintEdgeSoft }, style]} />
}

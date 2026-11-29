import React, { useEffect } from 'react'
import { StyleSheet } from 'react-native'
import Animated, { Easing, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated'
import { Icon } from '../../kit/index.ts'
import { useReducedMotionPreference } from '../../motion/useReducedMotion.ts'
import { color, motion } from '../../theme/tokens.ts'

/** Confirmation tick on a lime disc with two soft halos. The disc springs in (default spring); reduced motion shows it at once. */
export function TickRing() {
  const { reduced, resolved } = useReducedMotionPreference()
  const scale = useSharedValue(0.5), opacity = useSharedValue(0)
  useEffect(() => {
    if (!resolved) return
    if (reduced) { scale.set(1); opacity.set(1); return }
    opacity.set(withTiming(1, { duration: 120, easing: Easing.bezier(...motion.easeOut) }))
    scale.set(withSpring(1))
  }, [resolved, reduced, scale, opacity])
  const style = useAnimatedStyle(() => ({ opacity: opacity.get(), transform: [{ scale: scale.get() }] }))
  return (
    <Animated.View testID="solved-tick" style={[styles.ring, style]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <Icon name="check" size={32} color={color.boardBottom} />
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  ring: {
    width: 64, height: 64, borderRadius: 32, alignSelf: 'center', alignItems: 'center', justifyContent: 'center', backgroundColor: color.lime,
    boxShadow: '0 0 0 8px rgba(209,235,155,0.15), 0 0 0 16px rgba(209,235,155,0.07)',
  },
})

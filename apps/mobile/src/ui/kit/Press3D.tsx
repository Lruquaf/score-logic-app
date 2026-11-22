import React from 'react'
import { Pressable, StyleSheet, type StyleProp, type View, type ViewStyle } from 'react-native'
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import { useReducedMotion } from '../motion/useReducedMotion.ts'
import { focusRingStyle, useFocusRing } from './focusRing.ts'
import { color, motion, radius } from '../theme/tokens.ts'

export type PressVariant = 'primary' | 'light' | 'mint' | 'dark' | 'lime' | 'danger'

export const variantColors: Record<PressVariant, { bg: string; edge: string; ink: string }> = {
  primary: { bg: color.forest, edge: color.forestDeep, ink: color.card },
  light: { bg: color.card, edge: color.mintEdge, ink: color.ink },
  mint: { bg: color.mint, edge: color.mintEdge, ink: color.ink },
  dark: { bg: color.forestDeeper, edge: color.forestDeep, ink: color.card },
  lime: { bg: color.lime, edge: color.forestDeep, ink: color.forestDeep },
  danger: { bg: color.danger, edge: color.forestDeep, ink: color.card },
}

export type Press3DProps = {
  onPress: () => void
  variant: PressVariant
  selected?: boolean
  disabled?: boolean
  accessibilityLabel: string
  accessibilityHint?: string
  testID?: string
  style?: StyleProp<ViewStyle>
  children: React.ReactNode
  /** Host view of the pressable, e.g. so a Sheet can return focus to its opener. */
  ref?: React.Ref<React.ComponentRef<typeof View>>
}

/** Pressable surface with a 4 px darker bottom edge and a 0.97 press scale (none under reduced motion). */
export function Press3D({ onPress, variant, selected, disabled, accessibilityLabel, accessibilityHint, testID, style, children, ref }: Press3DProps) {
  const reduced = useReducedMotion()
  const scale = useSharedValue(1)
  const ring = useFocusRing(disabled)
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }))
  const to = (value: number) => { if (!reduced) scale.set(withTiming(value, { duration: motion.press, easing: Easing.bezier(...motion.easeOut) })) }
  const palette = selected ? { bg: color.field, edge: color.fieldDeep, ink: color.card } : variantColors[variant]
  return (
    <Pressable
      ref={ref}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!disabled, selected: selected ?? undefined }}
      disabled={disabled}
      onPress={onPress}
      onPressIn={() => to(0.97)}
      onPressOut={() => to(1)}
      focusable={!disabled}
      tabIndex={disabled ? -1 : 0}
      onFocus={ring.onFocus}
      onBlur={ring.onBlur}
      style={[styles.hit, ring.visible && focusRingStyle(ownRadius(style))]}
    >
      <Animated.View style={[styles.surface, { backgroundColor: palette.bg, borderBottomColor: palette.edge }, disabled && styles.disabled, animated, style]}>
        {children}
      </Animated.View>
    </Pressable>
  )
}

const ownRadius = (style: StyleProp<ViewStyle>) => { const value = StyleSheet.flatten(style)?.borderRadius; return typeof value === 'number' ? value : radius.button }

const styles = StyleSheet.create({
  hit: { minHeight: 48, justifyContent: 'center' },
  surface: {
    minHeight: 48, borderRadius: radius.button, borderBottomWidth: 4,
    alignItems: 'center', justifyContent: 'center', flexDirection: 'row',
  },
  disabled: { opacity: 0.5 },
})

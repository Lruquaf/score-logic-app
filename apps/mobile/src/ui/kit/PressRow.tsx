import React from 'react'
import { Pressable, type StyleProp, type ViewStyle } from 'react-native'
import { radius } from '../theme/tokens.ts'
import { focusRingStyle, useFocusRing } from './focusRing.ts'

/** A flat list row that acts as a button: labelled, with the same visible focus ring as Press3D. */
export function PressRow({ label, hint, onPress, style, testID, children }: { label: string; hint?: string; onPress: () => void; style?: StyleProp<ViewStyle>; testID?: string; children: React.ReactNode }) {
  const ring = useFocusRing()
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      onPress={onPress}
      onFocus={ring.onFocus}
      onBlur={ring.onBlur}
      style={[style, ring.visible && focusRingStyle(radius.key)]}
    >
      {children}
    </Pressable>
  )
}

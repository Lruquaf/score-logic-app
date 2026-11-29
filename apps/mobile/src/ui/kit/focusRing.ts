import { useState } from 'react'
import { Platform, type BlurEvent, type FocusEvent } from 'react-native'
import { color } from '../theme/tokens.ts'

/** On web the ring is for keyboard focus only (`:focus-visible`); pointer clicks leave it off. Native always shows it. */
function keyboardFocus(event: FocusEvent) {
  if (Platform.OS !== 'web') return true
  const target = (event as { target?: { matches?: (selector: string) => boolean } }).target
  try { return target?.matches ? target.matches(':focus-visible') : true } catch { return true }
}

/** Focus ring state shared by every pressable surface. A control that becomes disabled loses its ring for good. */
export function useFocusRing(disabled?: boolean) {
  const [focused, setFocused] = useState(false)
  if (disabled && focused) setFocused(false)
  return {
    visible: focused && !disabled,
    onFocus: (event: FocusEvent) => setFocused(keyboardFocus(event)),
    onBlur: (_event?: BlurEvent) => setFocused(false),
  }
}

export const focusRingStyle = (borderRadius: number) => ({ outlineWidth: 3, outlineColor: color.field, outlineOffset: 2, borderRadius }) as const

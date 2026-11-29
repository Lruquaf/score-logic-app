import { createContext, useContext } from 'react'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

/** True while a status strip above the stack (offline, maintenance) already sits under the status bar. */
export const TopInsetConsumed = createContext(false)

/** The status-bar inset a screen must add to its own top padding; 0 once the strip above has consumed it. */
export function useTopInset() {
  const insets = useSafeAreaInsets()
  return useContext(TopInsetConsumed) ? 0 : insets.top
}

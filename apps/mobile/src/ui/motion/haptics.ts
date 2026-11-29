import { Platform } from 'react-native'
import * as Haptics from 'expo-haptics'

export type HapticKind = 'select' | 'light' | 'medium' | 'error' | 'success'

/** Spec §9 mapping. At most one call per user action; no-op on web. */
export function haptic(kind: HapticKind): void {
  if (Platform.OS === 'web') return
  const run = (): Promise<void> => {
    switch (kind) {
      case 'select': return Haptics.selectionAsync()
      case 'light': return Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
      case 'medium': return Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
      case 'error': return Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)
      case 'success': return Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
    }
  }
  try { void Promise.resolve(run()).catch(() => undefined) } catch { /* haptics are best effort */ }
}

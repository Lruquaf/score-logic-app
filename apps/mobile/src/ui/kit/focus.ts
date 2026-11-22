import { AccessibilityInfo, findNodeHandle, Platform } from 'react-native'

/** Screen reader focus on native; DOM focus on web, where findNodeHandle is unsupported and throws. */
export function focusNode(node: unknown) {
  if (!node) return
  const dom = () => {
    const element = node as { getAttribute?(name: string): string | null; setAttribute?(name: string, value: string): void; focus?(): void }
    if (element.getAttribute?.('tabindex') == null) element.setAttribute?.('tabindex', '-1')
    element.focus?.()
  }
  if (Platform.OS === 'web') { dom(); return }
  try {
    const handle = findNodeHandle(node as Parameters<typeof findNodeHandle>[0])
    if (handle != null) AccessibilityInfo.setAccessibilityFocus(handle)
  } catch { dom() }
}

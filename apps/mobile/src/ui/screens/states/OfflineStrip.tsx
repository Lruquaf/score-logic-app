import React from 'react'
import { StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Txt } from '../../kit/index.ts'
import { color, space } from '../../theme/tokens.ts'

const copy = {
  offline: 'Offline. Your moves are saved and sync when you are back.',
  maintenance: 'The service is temporarily unavailable. Your draft is safe.',
} as const

/** Thin dark strip above the stack (spec 8.9). */
export function OfflineStrip({ kind, inset = true }: { kind: 'offline' | 'maintenance'; /** Only the topmost strip clears the status bar. */ inset?: boolean }) {
  const insets = useSafeAreaInsets()
  return (
    <View testID="status-strip" accessibilityRole="alert" accessibilityLiveRegion="polite" style={[styles.strip, { paddingTop: (inset ? insets.top : 0) + space(2) }]}>
      <Txt variant="body" weight={600} color={color.card} style={styles.text}>{copy[kind]}</Txt>
    </View>
  )
}

const styles = StyleSheet.create({
  strip: { backgroundColor: color.forestDeeper, paddingBottom: space(2), paddingHorizontal: space(4) },
  text: { textAlign: 'center' },
})

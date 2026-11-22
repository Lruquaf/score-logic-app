import React from 'react'
import { StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Button, Txt } from '../../kit/index.ts'
import { color, space } from '../../theme/tokens.ts'

/** Replaces the dock once the answer is revealed: the board stays visible and read-only, and the attempt does not count as solved. */
export function RevealedPanel({ onNext, onHome }: { onNext?: () => void; onHome: () => void }) {
  const insets = useSafeAreaInsets()
  return (
    <View testID="revealed-panel" style={[styles.panel, { paddingBottom: Math.max(insets.bottom, space(3)) }]}>
      <Txt variant="cardTitle" accessibilityRole="alert" accessibilityLiveRegion="polite">Answer revealed · not counted as solved</Txt>
      <View style={styles.actions}>
        {onNext ? <Button title="Next level" variant="primary" onPress={onNext} /> : null}
        <Button title="Back home" variant="light" onPress={onHome} />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  panel: { backgroundColor: color.card, borderTopWidth: 1, borderTopColor: color.mintEdgeSoft, padding: space(3), gap: space(3), boxShadow: '0 -6px 16px rgba(23,75,54,0.06)' },
  actions: { gap: space(2) },
})

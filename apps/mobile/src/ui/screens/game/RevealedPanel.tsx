import React from 'react'
import { StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Button, Txt } from '../../kit/index.ts'
import { color, space } from '../../theme/tokens.ts'

/**
 * Replaces the dock once the answer is revealed: the board stays visible and read-only, and the attempt does not count as solved.
 * The only way forward is Restart (a new attempt on the same board); the header's back button still leaves.
 */
export function RevealedPanel({ restarting, blocked, onRestart }: { restarting: boolean; blocked: string | null; onRestart: () => void }) {
  const insets = useSafeAreaInsets()
  return (
    <View testID="revealed-panel" style={[styles.panel, { paddingBottom: Math.max(insets.bottom, space(3)) }]}>
      <Txt variant="cardTitle" accessibilityRole="alert" accessibilityLiveRegion="polite">Answer revealed · not counted as solved</Txt>
      {blocked ? <Txt variant="body" color={color.muted}>{blocked}</Txt> : null}
      <Button title="Restart" icon="restart" variant="primary" busy={restarting} disabled={blocked !== null} onPress={onRestart} />
    </View>
  )
}

const styles = StyleSheet.create({
  panel: { backgroundColor: color.card, borderTopWidth: 1, borderTopColor: color.mintEdgeSoft, padding: space(3), gap: space(3), boxShadow: '0 -6px 16px rgba(23,75,54,0.06)' },
})

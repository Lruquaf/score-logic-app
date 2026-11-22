import React from 'react'
import { StyleSheet, View } from 'react-native'
import { Card, Press3D, Txt } from '../../kit/index.ts'
import { color, radius, space } from '../../theme/tokens.ts'

/** A section that could not load: a short message and Retry. The rest of the screen keeps working (spec 8.9). */
export function SectionError({ message, hint, onRetry }: { message: string; hint?: string; onRetry: () => void }) {
  return (
    <Card style={styles.card}>
      <View style={styles.mark} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden><Txt variant="cardTitle" weight={800} color={color.danger}>!</Txt></View>
      <View style={styles.text} accessibilityRole="alert" accessible accessibilityLabel={hint ? `${message} ${hint}` : message}>
        <Txt variant="body" weight={700} importantForAccessibility="no">{message}</Txt>
        {hint ? <Txt variant="body" color={color.muted} importantForAccessibility="no">{hint}</Txt> : null}
      </View>
      <Press3D variant="primary" onPress={onRetry} accessibilityLabel="Retry" style={styles.retry}>
        <Txt variant="body" weight={800} color={color.card}>Retry</Txt>
      </Press3D>
    </Card>
  )
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: space(3), padding: space(3.5) },
  mark: { width: 36, height: 36, borderRadius: 12, backgroundColor: color.dangerSoft, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, gap: 2 },
  retry: { paddingHorizontal: space(3), borderRadius: radius.key },
})

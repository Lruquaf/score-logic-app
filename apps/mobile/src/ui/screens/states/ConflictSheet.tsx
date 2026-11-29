import React from 'react'
import { StyleSheet, View } from 'react-native'
import { Button, Sheet, Txt } from '../../kit/index.ts'
import { color, space } from '../../theme/tokens.ts'

/**
 * Spec §8.9: a 409 STALE_PROGRESS (or a dirty draft that no longer matches the server) asks the player which
 * board to keep. Editing stays locked in the controller until `resolveConflict` runs.
 */
export function ConflictSheet({ visible, error, busy, onKeepLocal, onUseServer, onClose }: {
  visible: boolean; error: string | null; busy: boolean; onKeepLocal: () => void; onUseServer: () => void; onClose: () => void
}) {
  return (
    <Sheet testID="conflict-sheet" visible={visible} title="This puzzle changed on another device." onClose={onClose}>
      <Txt variant="body" color={color.muted} style={styles.gap}>Choose which board to keep. Given scores, hints and finished results stay protected either way.</Txt>
      {error ? <Txt variant="body" color={color.danger} accessibilityRole="alert" style={styles.gap}>{error}</Txt> : null}
      <View style={styles.actions}>
        <Button title="Keep this device's board" variant="primary" disabled={busy} onPress={onKeepLocal} />
        <Button title="Use the saved board" variant="light" disabled={busy} onPress={onUseServer} />
      </View>
    </Sheet>
  )
}

const styles = StyleSheet.create({
  gap: { marginBottom: space(3) },
  actions: { gap: space(2) },
})

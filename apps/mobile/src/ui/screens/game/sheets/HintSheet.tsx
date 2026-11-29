import React from 'react'
import { StyleSheet, View } from 'react-native'
import { Button, Sheet, Txt } from '../../../kit/index.ts'
import type { GameState } from '../../../../core/controller.ts'
import { color, radius, space } from '../../../theme/tokens.ts'

/**
 * Spec §8.4: one line on what a hint does, no remaining count (there is no limit). Opening and closing are free;
 * only "Use 1 hint" sends the command. A lost reply stays here and the same button retries that command.
 */
export function HintSheet({ visible, state, hintsUsed, onUse, onClose, returnFocus }: {
  visible: boolean; state: GameState; hintsUsed: number; onUse: () => void; onClose: () => void
  returnFocus?: React.RefObject<React.ComponentRef<typeof View> | null>
}) {
  const otherPending = state.pending && state.pendingType !== 'hint'
  const title = state.busy === 'hint' ? 'Confirming your hint…' : state.pending ? otherPending ? 'Confirm saved progress first' : 'Retry the same hint' : 'Use 1 hint'
  const disabled = state.loading || Boolean(state.busy) || Boolean(state.conflict) || (state.offline && !state.pending)
  return (
    <Sheet testID="hint-sheet" visible={visible} title="Use a hint?" onClose={onClose} returnFocus={returnFocus}>
      <View style={styles.body}>
        <Txt variant="body" color={color.muted}>Opens or fixes one score box.</Txt>
        <Txt variant="body" color={color.muted}>Closing this costs nothing.</Txt>
      </View>
      <View style={styles.used} accessible accessibilityLabel={`Hints used ${hintsUsed}, ${hintsUsed + 1} after this one`}>
        <Txt variant="body" importantForAccessibility="no">Hints used</Txt>
        <Txt variant="body" weight={800} style={styles.tabular} importantForAccessibility="no">{hintsUsed} → {hintsUsed + 1}</Txt>
      </View>
      <Txt variant="body" color={color.muted} style={styles.note}>A solve with hints is not counted as perfect.</Txt>
      {state.error ? <Txt variant="body" color={color.danger} accessibilityRole="alert" style={styles.note}>{state.error}</Txt> : null}
      <View style={styles.actions}>
        <Button title={title} variant="primary" busy={state.busy === 'hint'} disabled={disabled} onPress={onUse} />
        <Button title="Not now" variant="light" onPress={onClose} />
      </View>
    </Sheet>
  )
}

const styles = StyleSheet.create({
  body: { gap: space(1), marginBottom: space(3) },
  used: { flexDirection: 'row', justifyContent: 'space-between', backgroundColor: color.mint, borderRadius: radius.key, paddingVertical: space(2.5), paddingHorizontal: space(3), marginBottom: space(2) },
  tabular: { fontVariant: ['tabular-nums'] },
  note: { marginBottom: space(3) },
  actions: { gap: space(2) },
})

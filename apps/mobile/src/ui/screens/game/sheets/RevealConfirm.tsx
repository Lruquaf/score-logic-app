import React from 'react'
import { ActivityIndicator, StyleSheet, View } from 'react-native'
import { Button, Press3D, Sheet, Txt } from '../../../kit/index.ts'
import type { GameState } from '../../../../core/controller.ts'
import { color, space } from '../../../theme/tokens.ts'

type ConfirmProps = { visible: boolean; state: GameState; reason: string | null; onConfirm: () => void; onClose: () => void; returnFocus?: React.RefObject<React.ComponentRef<typeof View> | null> }

/** Second step after More → Reveal answer. Says plainly that it is not a solve and unlocks nothing. */
export function RevealConfirm(props: ConfirmProps) {
  return <ConfirmSheet {...props} testID="reveal-sheet" command="reveal" title="Reveal the answer?" action="Reveal answer" danger
    body="This attempt will not count as solved and will not unlock the next level." />
}

/** Second step after More → Start new attempt. */
export function NewAttemptConfirm(props: ConfirmProps) {
  return <ConfirmSheet {...props} testID="replay-sheet" command="attempt" title="Start a new attempt?" action="Start new attempt"
    body="Your solve history, first and best result, and unlocked levels stay. Scores and notes start fresh." />
}

/**
 * While its command is unconfirmed the sheet stays open, explains that, and its button retries the same command.
 * Closing never sends anything.
 */
function ConfirmSheet({ visible, state, reason, onConfirm, onClose, returnFocus, testID, command, title, action, body, danger }: ConfirmProps & {
  testID: string; command: 'reveal' | 'attempt'; title: string; action: string; body: string; danger?: boolean
}) {
  const busy = state.busy === command
  const retrying = state.pending && !busy
  const label = retrying ? 'Retry confirmation' : action
  const disabled = busy || (!state.pending && reason !== null) || state.loading
  return (
    <Sheet testID={testID} visible={visible} title={title} onClose={onClose} returnFocus={returnFocus}>
      <Txt variant="body" color={color.muted} style={styles.gap}>{body}</Txt>
      {state.error ? <Txt variant="body" color={color.danger} accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.gap}>{state.error}</Txt> : null}
      {state.pending ? <Txt variant="body" style={styles.gap}>Your original operation is unconfirmed. Retry confirmation checks the same action.</Txt> : null}
      {!state.pending && reason ? <Txt variant="body" color={color.muted} style={styles.gap}>{reason}</Txt> : null}
      <View style={styles.actions}>
        {danger && !retrying
          ? <Press3D variant="light" disabled={disabled} onPress={onConfirm} accessibilityLabel={label} style={styles.danger}>
              {busy ? <ActivityIndicator color={color.danger} size="small" /> : null}
              <Txt variant="cardTitle" color={color.danger}>{label}</Txt>
            </Press3D>
          : <Button title={label} variant="primary" busy={busy} disabled={disabled} onPress={onConfirm} />}
        <Button title="Cancel" variant="light" onPress={onClose} />
      </View>
    </Sheet>
  )
}

const styles = StyleSheet.create({
  gap: { marginBottom: space(3) },
  actions: { gap: space(2) },
  danger: { borderWidth: 1.5, borderColor: color.danger, borderBottomColor: color.danger, gap: space(2), paddingHorizontal: space(4) },
})

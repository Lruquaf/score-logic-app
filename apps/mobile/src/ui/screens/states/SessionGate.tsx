import React, { useState } from 'react'
import { Alert, StyleSheet, TextInput } from 'react-native'
import type { MobileRuntime, RuntimeState } from '../../../core/runtime.ts'
import { Txt } from '../../kit/index.ts'
import { color, font, radius, space } from '../../theme/tokens.ts'
import { FullScreenState } from './FullScreenState.tsx'

export function SessionGate({ runtime, state }: { runtime: MobileRuntime; state: RuntimeState }) {
  const [email, setEmail] = useState(state.identity?.email ?? '')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function run(work: () => Promise<unknown>) { setBusy(true); setError(null); try { await work() } catch (reason) { setError(reason instanceof Error ? reason.message : 'Please try again.') } finally { setBusy(false); setPassword('') } }
  const account = state.identity?.isAnonymous === false
  return (
    <FullScreenState
      icon="lock"
      title="Restore your session"
      body="Your saved scores, notes and unconfirmed operations stay on this device. They will never be sent as another player."
      actions={[
        { title: 'Retry session recovery', variant: 'primary', disabled: busy, onPress: () => { void run(() => runtime.retrySession()) } },
        ...(account ? [{ title: 'Sign in again', variant: 'mint' as const, disabled: busy || !email || !password, onPress: () => { void run(() => runtime.authenticate('login', email, password)) } }] : []),
        { title: 'Start a new guest', variant: 'light', disabled: busy, onPress: () => Alert.alert('Start a new guest?', 'This creates a separate player. Your previous local drafts remain stored for their original owner. Guest progress cannot be recovered without its credential.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Start new guest', onPress: () => { void run(() => runtime.startNewGuest()) } }]) },
      ]}
    >
      {state.message ? <Txt variant="body" color={color.muted} style={styles.center}>{state.message}</Txt> : null}
      {error ? <Txt variant="body" color={color.danger} accessibilityRole="alert" style={styles.center}>{error}</Txt> : null}
      {account ? <>
        <TextInput accessibilityLabel="Account email" autoCapitalize="none" keyboardType="email-address" autoComplete="email" value={email} onChangeText={setEmail} style={styles.input} />
        <TextInput accessibilityLabel="Account password" secureTextEntry autoComplete="current-password" value={password} onChangeText={setPassword} style={styles.input} />
      </> : null}
    </FullScreenState>
  )
}

const styles = StyleSheet.create({
  center: { textAlign: 'center' },
  input: { width: '100%', minHeight: 48, borderRadius: radius.button, borderWidth: 1, borderColor: color.mintEdge, backgroundColor: color.card, paddingHorizontal: space(4), color: color.ink, fontFamily: font.family(500), fontSize: 15 },
})

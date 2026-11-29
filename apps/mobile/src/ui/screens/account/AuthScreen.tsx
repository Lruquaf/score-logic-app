import React, { useEffect, useRef, useState } from 'react'
import { AccessibilityInfo, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native'
import { nativeLoginRequestSchema, nativeRegisterRequestSchema } from '@scorelogic/contracts'
import { Button, Txt } from '../../kit/index.ts'
import type { Services } from '../../services.ts'
import { color, space } from '../../theme/tokens.ts'
import { ScreenHeader } from '../ScreenHeader.tsx'
import { Field } from './Field.tsx'
import { usernameHint, usernameTone, useUsernameCheck } from './useUsernameCheck.ts'
import { usernameErrorMessage } from './UsernameScreen.tsx'
import { ApiError } from '../../../core/http.ts'

/** Sign in / Create account. After success the runtime restores the remembered intent, so this screen only reports errors. */
export function AuthScreen({ services, kind, onBack, onSwitch, onGuest, onPrivacy }: { services: Services; kind: 'login' | 'register'; onBack: () => void; onSwitch: () => void; onGuest: () => void; onPrivacy: () => void }) {
  const [email, setEmail] = useState(''), [username, setUsername] = useState(''), [usernameError, setUsernameError] = useState<string | null>(null), [password, setPassword] = useState(''), [confirm, setConfirm] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null)
  const usernameStatus = useUsernameCheck(services, kind === 'register' ? username : '')
  const passwordInput = useRef<React.ComponentRef<typeof TextInput> | null>(null), confirmInput = useRef<React.ComponentRef<typeof TextInput> | null>(null), submitting = useRef(false)
  useEffect(() => { if (error) AccessibilityInfo.announceForAccessibility(error) }, [error])
  async function submit() {
    if (submitting.current) return
    const input = { commandId: '00000000-0000-4000-8000-000000000001', email: email.trim().toLowerCase(), password }
    if (!(kind === 'login' ? nativeLoginRequestSchema : nativeRegisterRequestSchema).safeParse(input).success) { setError(kind === 'register' ? 'Enter a valid email and a password of 8–128 characters.' : 'Enter your email and password.'); return }
    if (kind === 'register' && (usernameStatus === 'invalid' || usernameStatus === 'idle')) { setUsernameError('Choose a username: 3–20 letters, numbers or _.'); return }
    if (kind === 'register' && (usernameStatus === 'taken' || usernameStatus === 'reserved')) { setUsernameError(usernameHint[usernameStatus]); return }
    if (kind === 'register' && password !== confirm) { setError('The passwords do not match.'); return }
    submitting.current = true; setBusy(true); setError(null); setUsernameError(null)
    try { await services.runtime.authenticate(kind, input.email, password, kind === 'register' ? username.trim() : undefined) }
    catch (reason) {
      // A username refusal belongs under the username field; everything else stays the form-level message.
      if (reason instanceof ApiError && (reason.code === 'USERNAME_TAKEN' || (reason.details as { reason?: string } | undefined)?.reason)) setUsernameError(usernameErrorMessage(reason))
      else setError(reason instanceof Error ? reason.message : 'Could not sign in. Please try again.')
    }
    finally { submitting.current = false; setBusy(false); setPassword(''); setConfirm('') }
  }
  const title = kind === 'login' ? 'Sign in' : 'Create account'
  // The one form-level message sits under the last field the player filled in.
  const last = kind === 'register' ? 'confirm' : 'password'
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.screen}>
      <ScreenHeader title={title} onBack={onBack} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        <Txt variant="body" color={color.muted}>Your guest progress is synced and merged into your account before you return to your puzzle.</Txt>
        <Field label="Email" value={email} editable={!busy} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} autoComplete="email" keyboardType="email-address" returnKeyType="next" onSubmitEditing={() => passwordInput.current?.focus()} />
        {kind === 'register' ? <Field label="Username" value={username} editable={!busy} onChangeText={value => { setUsername(value); setUsernameError(null) }} autoCapitalize="none" autoCorrect={false} autoComplete="username-new" maxLength={20} returnKeyType="next"
          onSubmitEditing={() => passwordInput.current?.focus()} error={usernameError} hint={usernameHint[usernameStatus]} hintTone={usernameTone(usernameStatus)} /> : null}
        <Field label="Password" ref={passwordInput} value={password} editable={!busy} onChangeText={setPassword} secureTextEntry autoComplete={kind === 'login' ? 'current-password' : 'new-password'} returnKeyType={kind === 'register' ? 'next' : 'go'} error={last === 'password' ? error : null} onSubmitEditing={() => { if (kind === 'register') confirmInput.current?.focus(); else void submit() }} />
        {kind === 'register' ? <Field label="Confirm password" ref={confirmInput} value={confirm} editable={!busy} onChangeText={setConfirm} secureTextEntry autoComplete="new-password" returnKeyType="go" error={error} onSubmitEditing={() => { void submit() }} /> : null}
        <View style={styles.actions}>
          <Button title={busy ? 'Confirming your account…' : title} variant="primary" disabled={busy} onPress={() => { void submit() }} />
          <Button title={kind === 'login' ? 'Create an account instead' : 'Sign in instead'} variant="light" disabled={busy} onPress={onSwitch} />
          <Button title="Continue as guest" variant="light" disabled={busy} onPress={onGuest} />
          <Button title="Privacy and data" variant="mint" onPress={onPrivacy} />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.paper },
  content: { paddingHorizontal: space(4), paddingBottom: space(8), gap: space(4), width: '100%', maxWidth: 560, alignSelf: 'center' },
  actions: { gap: space(2), marginTop: space(2) },
})

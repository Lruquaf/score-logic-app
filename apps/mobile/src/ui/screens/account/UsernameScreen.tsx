import React, { useState, useSyncExternalStore } from 'react'
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native'
import { Button, Txt } from '../../kit/index.ts'
import { ApiError } from '../../../core/http.ts'
import type { Services } from '../../services.ts'
import { color, space } from '../../theme/tokens.ts'
import { ScreenHeader } from '../ScreenHeader.tsx'
import { Field } from './Field.tsx'
import { usernameHint, usernameTone, useUsernameCheck } from './useUsernameCheck.ts'

const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/** "6 Dec 2026" in the device's time zone. */
const dayMonthYear = (iso: string) => { const date = new Date(iso); return `${date.getDate()} ${months[date.getMonth()]} ${date.getFullYear()}` }

/** Server refusal copy, shared with the sign-up form. */
export function usernameErrorMessage(error: unknown) {
  if (error instanceof ApiError && error.code === 'USERNAME_TAKEN') return 'This username is taken.'
  if (error instanceof ApiError && error.code === 'USERNAME_CHANGE_TOO_SOON') {
    const retryAt = (error.details as { retryAt?: unknown } | undefined)?.retryAt
    return typeof retryAt === 'string' && !Number.isNaN(Date.parse(retryAt)) ? `You can change your username again on ${dayMonthYear(retryAt)}.` : 'You can change your username once every 7 days.'
  }
  const reason = error instanceof ApiError ? (error.details as { reason?: string } | undefined)?.reason : undefined
  if (reason === 'RESERVED') return 'This username is not allowed.'
  if (reason === 'INVALID') return 'Use 3–20 letters, numbers or _.'
  return error instanceof Error ? error.message : 'Could not save your username. Please try again.'
}

/**
 * Choose (accounts without one, offered once per launch) or change the account's username. Others will see it in
 * future features; the email stays private and is used only to sign in. "Not now" never blocks the app.
 */
export function UsernameScreen({ services, mode, onDone }: { services: Services; mode: 'choose' | 'change'; onDone: () => void }) {
  const state = useSyncExternalStore(services.runtime.subscribe, services.runtime.getSnapshot)
  const current = state.identity?.username ?? null
  const [name, setName] = useState(mode === 'change' ? current ?? '' : ''), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null)
  const status = useUsernameCheck(services, name, current)
  async function save() {
    if (busy) return
    if (status === 'invalid' || status === 'idle') { setError('Choose a username: 3–20 letters, numbers or _.'); return }
    if (status === 'taken' || status === 'reserved') { setError(usernameHint[status]); return }
    setBusy(true); setError(null)
    try { await services.runtime.setUsername(name.trim()); onDone() }
    catch (reason) { setError(usernameErrorMessage(reason)) }
    finally { setBusy(false) }
  }
  const title = mode === 'choose' ? 'Choose your username' : 'Change username'
  return (
    <KeyboardAvoidingView testID="username-screen" behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.screen}>
      <ScreenHeader title={title} onBack={onDone} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        <Txt variant="body" color={color.muted}>Other players will see this name. Your email stays private and is only used to sign in.</Txt>
        <Field label="Username" value={name} editable={!busy} onChangeText={value => { setName(value); setError(null) }} autoCapitalize="none" autoCorrect={false} autoComplete="username" maxLength={20}
          returnKeyType="done" onSubmitEditing={() => { void save() }} error={error} hint={usernameHint[status]} hintTone={usernameTone(status)} />
        <View style={styles.actions}>
          <Button title="Save" variant="primary" busy={busy} onPress={() => { void save() }} />
          {mode === 'choose' ? <Button title="Not now" variant="light" disabled={busy} onPress={onDone} /> : null}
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

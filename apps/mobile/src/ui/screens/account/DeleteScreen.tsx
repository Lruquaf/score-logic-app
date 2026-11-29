import React, { useState, useSyncExternalStore } from 'react'
import { ScrollView, StyleSheet } from 'react-native'
import { Button, Txt } from '../../kit/index.ts'
import type { Services } from '../../services.ts'
import { color, space } from '../../theme/tokens.ts'
import { ScreenHeader } from '../ScreenHeader.tsx'
import { Field } from './Field.tsx'

export function DeleteScreen({ services, onBack }: { services: Services; onBack: () => void }) {
  const identity = useSyncExternalStore(services.runtime.subscribe, services.runtime.getSnapshot).identity
  const [confirmation, setConfirmation] = useState(''), [password, setPassword] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null)
  async function remove() {
    if (confirmation !== 'DELETE') return
    setBusy(true); setError(null)
    try { await services.runtime.deleteAccount(password || undefined) }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not confirm deletion.') }
    finally { setBusy(false); setPassword('') }
  }
  const guest = !identity || identity.isAnonymous
  const needsPassword = !guest
  return (
    <>
      <ScreenHeader title={guest ? 'Delete guest data' : 'Delete account and data'} onBack={onBack} />
      <ScrollView testID="delete-screen" automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" style={styles.screen} contentContainerStyle={styles.content}>
        <Txt variant="body">This removes this player’s profile, attempts, progress, completions, notes and sessions from the active service and clears this player’s saved data on this device. Shared puzzle content and invitations in other apps remain.</Txt>
        <Txt variant="body" color={color.muted}>Backups and minimized operational records follow separate retention policies. This does not promise immediate removal from every backup.</Txt>
        <Txt variant="body" weight={700} color={color.danger}>This cannot be undone. Type DELETE to confirm.</Txt>
        <Field label="Type DELETE to confirm" value={confirmation} editable={!busy} onChangeText={setConfirmation} autoCapitalize="characters" autoCorrect={false} error={needsPassword ? null : error} />
        {needsPassword ? <Field label="Current password for deletion" value={password} editable={!busy} onChangeText={setPassword} secureTextEntry autoComplete="current-password" error={error} /> : null}
        <Button title={busy ? 'Confirming deletion…' : 'Permanently delete my data'} variant="danger" disabled={busy || confirmation !== 'DELETE' || needsPassword && !password} onPress={() => { void remove() }} />
      </ScrollView>
    </>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.paper },
  content: { paddingHorizontal: space(4), paddingBottom: space(8), gap: space(4), width: '100%', maxWidth: 560, alignSelf: 'center' },
})

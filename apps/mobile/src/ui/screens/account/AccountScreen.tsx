import React, { useEffect, useState, useSyncExternalStore } from 'react'
import { Alert, Platform, ScrollView, StyleSheet, View } from 'react-native'
import app from '../../../../package.json'
import { Button, Card, Icon, PressRow, Txt, gradientBg, type IconName } from '../../kit/index.ts'
import type { Services } from '../../services.ts'
import { color, radius, space } from '../../theme/tokens.ts'
import { ScreenHeader } from '../ScreenHeader.tsx'
import type { InfoKind } from './InfoScreen.tsx'

const rows: { kind: InfoKind | 'help'; label: string; icon: IconName }[] = [
  { kind: 'help', label: 'How to play', icon: 'help' },
  { kind: 'privacy', label: 'Privacy', icon: 'privacy' },
  { kind: 'support', label: 'Support', icon: 'support' },
]

/** Account (spec 8.8): who is playing, sign in or out, help and info, and the separate deletion zone. */
export function AccountScreen({ services, onBack, onLogin, onRegister, onDelete, onInfo, onUsername }: { services: Services; onBack: () => void; onLogin: () => void; onRegister: () => void; onDelete: () => void; onInfo: (kind: InfoKind | 'help') => void; onUsername: (mode: 'choose' | 'change') => void }) {
  const state = useSyncExternalStore(services.runtime.subscribe, services.runtime.getSnapshot)
  const [saved, setSaved] = useState<string | null>(null), [error, setError] = useState<string | null>(null)
  const guest = !state.identity || state.identity.isAnonymous
  useEffect(() => {
    let active = true
    if (state.identity) void services.runtime.store.archivedDrafts(state.identity.id).then(drafts => { if (active) setSaved(drafts.length ? JSON.stringify(drafts.map(draft => ({ puzzle: draft.puzzleId, attempt: draft.attemptId, inputs: draft.snapshot.inputs, notes: draft.snapshot.notes })), null, 2) : null) }).catch(reason => { if (active) setError(reason instanceof Error ? reason.message : 'Could not read saved drafts.') })
    return () => { active = false }
  }, [services, state.identity])
  const confirmSignOut = () => Alert.alert('Sign out?', 'Your account history stays on the server. Saved guest play starts separately after sign-out.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Sign out', onPress: () => { void services.runtime.logout().catch(reason => setError(reason instanceof Error ? reason.message : 'Could not sign out.')) } }])
  // The username is the account's public face; the email is never shown here (it is only used to sign in).
  const username = guest ? null : state.identity?.username ?? null
  const name = guest ? 'Playing as guest' : username ? `@${username}` : 'Signed in'

  return (
    <View testID="account-screen" style={styles.screen}>
      <ScreenHeader title="Account" onBack={onBack} />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={[styles.who, gradientBg('continue')]}>
          <View style={styles.avatar}><Txt variant="title" color={color.card} importantForAccessibility="no">{guest ? 'G' : (username ?? state.identity?.email ?? '?').charAt(0).toUpperCase()}</Txt></View>
          <View style={styles.flex}>
            <Txt variant="cardTitle" color={color.card} numberOfLines={1}>{name}</Txt>
            <Txt variant="body" color="#E6F5DF">{guest ? 'Progress is saved on this phone' : 'Your progress is saved to your account'}</Txt>
          </View>
        </View>
        {error ? <Txt variant="body" color={color.danger} accessibilityRole="alert">{error}</Txt> : null}
        {guest ? (
          <>
            <View style={styles.actions}>
              <Button title="Create account" variant="primary" onPress={onRegister} />
              <Button title="Sign in" variant="light" onPress={onLogin} />
            </View>
            <Txt variant="body" color={color.muted} style={styles.note}>Your guest progress moves into your account when you sign up.</Txt>
          </>
        ) : (
          <>
            <Card style={styles.list}>
              <PressRow label={username ? 'Change username' : 'Choose a username'} onPress={() => onUsername(username ? 'change' : 'choose')} style={styles.listRow}>
                <View style={styles.icon}><Icon name="account" size={17} color={color.forest} /></View>
                <Txt variant="cardTitle" weight={600} style={styles.flex}>{username ? 'Change username' : 'Choose a username'}</Txt>
                <Icon name="chevron" size={16} color={color.faintSoft} />
              </PressRow>
            </Card>
            <Button title="Sign out" variant="light" icon="signOut" disabled={state.transition} onPress={confirmSignOut} />
          </>
        )}
        <Txt variant="label" color={color.muted} style={styles.label}>Help & info</Txt>
        <Card style={styles.list}>
          {rows.map(row => (
            <PressRow key={row.kind} label={row.label} onPress={() => onInfo(row.kind)} style={[styles.listRow, styles.divider]}>
              <View style={styles.icon}><Icon name={row.icon} size={17} color={color.forest} /></View>
              <Txt variant="cardTitle" weight={600} style={styles.flex}>{row.label}</Txt>
              <Icon name="chevron" size={16} color={color.faintSoft} />
            </PressRow>
          ))}
          <View accessible accessibilityLabel={`Version ${app.version}`} style={styles.listRow}>
            <View style={styles.icon}><Icon name="star" size={17} color={color.forest} /></View>
            <Txt variant="cardTitle" weight={600} style={styles.flex} importantForAccessibility="no">Version</Txt>
            <Txt variant="body" weight={700} color={color.faint} importantForAccessibility="no">{app.version}</Txt>
          </View>
        </Card>
        <Txt selectable variant="body" color={color.muted} style={styles.small}>
          {`Service: ${new URL(services.config.apiOrigin).hostname}\nBuild: ${services.config.buildId ?? 'identifier unavailable'} · ${Platform.OS} ${Platform.Version}\nCrash reporting: ${services.config.crashReporting ? 'On' : 'Off'}`}
        </Txt>
        {saved ? <><Txt variant="label" color={color.muted} style={styles.label}>Preserved drafts</Txt><Txt selectable variant="body">{saved}</Txt></> : null}
        <View testID="delete-account-zone" style={styles.danger}>
          <Txt variant="body" color={color.muted}>Removes this player’s data from the service and this device.</Txt>
          <Button title={guest ? 'Delete guest data' : 'Delete account'} variant="danger" icon="delete" onPress={onDelete} />
        </View>
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.paper },
  content: { paddingHorizontal: space(3), paddingBottom: space(8), gap: space(3), width: '100%', maxWidth: 560, alignSelf: 'center' },
  flex: { flex: 1 },
  who: { borderRadius: 20, padding: space(3.5), flexDirection: 'row', gap: space(3), alignItems: 'center' },
  avatar: { width: 48, height: 48, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' },
  actions: { gap: space(2) },
  note: { paddingHorizontal: space(1.5) },
  label: { paddingHorizontal: space(1), marginTop: space(1) },
  list: { padding: 0, overflow: 'hidden' },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: space(3), paddingHorizontal: space(3.5), paddingVertical: space(3), minHeight: 56 },
  divider: { borderBottomWidth: 1, borderBottomColor: color.cardLine },
  icon: { width: 32, height: 32, borderRadius: 10, backgroundColor: color.mint, alignItems: 'center', justifyContent: 'center' },
  small: { fontSize: 11, paddingHorizontal: space(1) },
  danger: { borderWidth: 2, borderColor: color.danger, borderRadius: radius.card, padding: space(3), gap: space(2), marginTop: space(2), backgroundColor: color.dangerSoft },
})

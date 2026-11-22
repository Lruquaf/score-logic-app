import React, { useState } from 'react'
import { Platform, ScrollView, StyleSheet } from 'react-native'
import * as Linking from 'expo-linking'
import app from '../../../../package.json'
import { Button, Txt } from '../../kit/index.ts'
import type { Services } from '../../services.ts'
import { color, space } from '../../theme/tokens.ts'
import { ScreenHeader } from '../ScreenHeader.tsx'

export type InfoKind = 'help' | 'privacy' | 'support'

const titles: Record<InfoKind, string> = { help: 'Read the table. Reconstruct the scores.', privacy: 'Privacy and data', support: 'Help and support' }

function P({ children, soft }: { children: React.ReactNode; soft?: boolean }) {
  return <Txt variant="body" color={soft ? color.muted : undefined} selectable={soft} style={styles.text}>{children}</Txt>
}

/** Plain text pages for How to play, Privacy and Support (spec 8.8). Copy is unchanged from the previous client. */
export function InfoScreen({ kind, services, onBack }: { kind: InfoKind; services?: Services; onBack: () => void }) {
  const [contactError, setContactError] = useState<string | null>(null)
  return (
    <>
      <ScreenHeader title={titles[kind]} onBack={onBack} />
      <ScrollView testID={`info-${kind}`} style={styles.screen} contentContainerStyle={styles.content}>
        {kind === 'help' ? <>
          <P>P, W, D and L mean played, won, drawn and lost. GF and GA are goals for and against. A win earns three points; a draw earns one.</P>
          <P>Example: a 2–1 win adds 1 played, 1 win, 2 GF, 1 GA and 3 points to the winner. The other team adds 1 loss, 1 GF and 2 GA. A 0–0 draw adds 1 draw and 1 point to each team.</P>
          <P>Four teams play six fixtures. Enter whole scores from zero to nineteen. A blank is different from zero. Given and hinted scores stay fixed. Use the pencil to jot candidate scores as Notes; they are separate working space and never count as entries.</P>
          <P>Check sends your current board. Packs disclose different levels of feedback. Hint reveals or corrects one score; opening its sheet is free. Analyze in Beginner levels 1–15 refreshes live while it is on and does not consume a hint; Check board says whether the board can still be completed.</P>
          <P>Reveal ends that attempt as assisted. Solve campaign levels in order within each pack. Replay keeps your official result, best attempt and unlocked levels.</P>
          <P soft>Wait for local saving to finish before closing the app. Official time includes time in the background; a new daily follows the server’s Istanbul date.</P>
        </> : kind === 'privacy' ? <>
          <P>The service stores your guest or account profile, game progress, attempts, hints and saved notes. Accounts also store email and a password hash. Session credentials are held in the device credential vault. Local gameplay data is owner-scoped SQLite; it is not assumed encrypted.</P>
          <P>Gameplay requests reach ScoreLogic’s configured service. Optional server diagnostics may process minimized request/error metadata. When enabled for this build, crash reporting sends technical crash, stack and app/device details to Sentry. Gameplay notes, credentials and screenshots are not intentionally included. This native client does not request camera, microphone, contacts or location access, or send your notes in invitations.</P>
          <P>Signing out or uninstalling does not delete server history. Use Account → Delete account and data (or Delete guest data). A lost deletion response is confirmed with a recovery proof before local success is shown.</P>
          <P soft>Minimized security records and encrypted backups may remain under operational retention. Completed deletions must be reapplied after restore. Guest reinstall is not a recovery guarantee.</P>
        </> : <>
          <P>If a puzzle will not load, check your connection and use Try again. In offline mode only boards already saved for this player are available.</P>
          <P>For an unconfirmed action, use Retry confirmation. It checks the same command; do not request another hint to fix a lost response. For a changed board, choose which saved draft to keep.</P>
          <P>Restore an expired account from the original credentials. A new guest cannot recover or delete an old account. If local storage is unreadable, keep its data and update the app before retrying.</P>
          {services?.config.supportUrl ? <Button title="Contact support" variant="light" onPress={() => { void Linking.openURL(services.config.supportUrl!).catch(() => setContactError('Could not open support. Check your connection and try again.')) }} /> : null}
          {contactError ? <Txt variant="body" color={color.danger} accessibilityRole="alert">{contactError}</Txt> : null}
          <P soft>Troubleshooting information: ScoreLogic {app.version} · {Platform.OS} {Platform.Version}. Never include passwords, session tokens or private notes in a support report.</P>
        </>}
      </ScrollView>
    </>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.paper },
  content: { paddingHorizontal: space(4), paddingBottom: space(8), gap: space(3), width: '100%', maxWidth: 560, alignSelf: 'center' },
  text: { lineHeight: 20 },
})

import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { findNodeHandle, Platform, ScrollView, Share, StyleSheet, View } from 'react-native'
import * as Clipboard from 'expo-clipboard'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Button, IconButton, Txt, haptic } from '../../kit/index.ts'
import { formatDuration, shareInvitation } from '../../../core/puzzle.ts'
import type { Draft, Progress, Puzzle } from '../../../core/types.ts'
import type { Services } from '../../services.ts'
import { color, gradient, radius, space } from '../../theme/tokens.ts'
import { FullScreenState } from '../states/FullScreenState.tsx'
import { gameTitle } from '../game/GameScreen.tsx'
import { AttemptSummary, isNewBest, isPerfect } from './AttemptSummary.tsx'
import { Confetti } from './Confetti.tsx'
import { WithNextLevel } from './NextLevel.tsx'
import { TickRing } from './TickRing.tsx'
import { StarRow } from './StarRow.tsx'
import { useReducedMotion } from '../../motion/useReducedMotion.ts'
import { useTopInset } from '../../topInset.tsx'

type Props = { services: Services; puzzleId: string; onNext: (target: string) => void; onRestart: (puzzleId: string) => void; onHome: () => void }

/** The one celebration (spec 8.5). Reads the board the player just solved from the controller; anything else offers the way home. */
export function SolvedScreen(props: Props) {
  const { services, puzzleId, onHome } = props
  const state = useSyncExternalStore(services.controller.subscribe, services.controller.getSnapshot)
  const puzzle = state.data?.data.puzzle, progress = state.data?.data.progress ?? null, draft = state.draft
  if (!puzzle || puzzle.id !== puzzleId || !draft || draft.puzzleId !== puzzle.id || progress?.currentAttempt?.status !== 'SOLVED') {
    return <FullScreenState icon="help" title="This result is not available" body="Open the puzzle again to see how you did." actions={[{ title: 'Back home', variant: 'primary', onPress: onHome }]} />
  }
  return <Result {...props} puzzle={puzzle} progress={progress} draft={draft} />
}

function Result({ services, onNext, onRestart, onHome, puzzle, progress, draft }: Props & { puzzle: Puzzle; progress: Progress; draft: Draft }) {
  const insets = useSafeAreaInsets(), topInset = useTopInset()
  const attempt = progress.currentAttempt!
  const reduced = useReducedMotion()
  // Stars are the server's (contract 1.4); an older server sends none and the row is left out.
  const stars = typeof attempt.stars === 'number' ? attempt.stars : null
  const best = progress.bestStars ?? null
  // One success haptic when the screen first shows, alongside the tick (spec 9).
  useEffect(() => { haptic('success') }, [])

  const [invitation, setInvitation] = useState<string | null>(null)
  const [shareError, setShareError] = useState<string | null>(null)
  const [copyStatus, setCopyStatus] = useState<string | null>(null)
  const [sharing, setSharing] = useState(false)
  const shareBusy = useRef(false)
  const shareAnchor = useRef<React.ComponentRef<typeof View> | null>(null)
  const message = () => shareInvitation(puzzle, progress, draft.snapshot, services.config.webOrigin)

  async function share() {
    if (shareBusy.current) return
    const text = message()
    shareBusy.current = true; setSharing(true); setInvitation(text); setShareError(null); setCopyStatus(null)
    try {
      await Share.share({ message: text, title: 'ScoreLogic challenge' }, { subject: 'Can you beat my ScoreLogic time?', dialogTitle: 'Challenge a friend', ...(Platform.OS === 'ios' ? { anchor: findNodeHandle(shareAnchor.current) ?? undefined } : {}) })
    } catch { setShareError('Could not open sharing. Select and copy the invitation below, or try again.') }
    finally { shareBusy.current = false; setSharing(false) }
  }
  async function copy() {
    setShareError(null)
    try {
      const text = message()
      const copied = await Clipboard.setStringAsync(text)
      if (!copied) throw new Error('Clipboard write was not confirmed.')
      setInvitation(text); setCopyStatus('Invitation copied. Paste it to challenge a friend.')
    } catch { setCopyStatus('Could not copy. Use Share or select the invitation text.') }
  }

  const bg = { backgroundColor: gradient.board[1], experimental_backgroundImage: `linear-gradient(${gradient.board[0]}, ${gradient.board[1]})` } as object
  return (
    <ScrollView testID="solved-screen" style={styles.screen} contentContainerStyle={[styles.content, { paddingTop: topInset + space(4), paddingBottom: Math.max(insets.bottom, space(4)) }]}>
      <View style={styles.column}>
        <View style={styles.bar}><IconButton icon="close" label="Close and go home" onPress={onHome} /></View>
        <View style={[styles.win, bg]}>
          <Confetti />
          <TickRing />
          <Txt variant="title" accessibilityRole="header" accessibilityLiveRegion="polite" color={color.card} maxFontSizeMultiplier={1.3} style={styles.heading}>Solved!</Txt>
          <Txt variant="body" color={color.boardLabel} style={styles.center}>{gameTitle(puzzle)}</Txt>
          {stars !== null ? <View testID="solved-stars" style={styles.starRow}><StarRow stars={stars} size={28} earned={color.lime} empty="rgba(209,235,155,0.35)" reduced={reduced} animate /></View> : null}
          {stars !== null && best !== null && best > stars ? <Txt variant="body" color={color.boardLabel} style={styles.center}>{`Best: ${best} stars`}</Txt> : null}
          <View style={styles.stats}>
            <Stat label="Time" value={formatDuration(attempt.elapsedTimeSec)} />
            <View style={styles.rule} />
            <Stat label="Hints" value={String(attempt.hintsUsed)} />
          </View>
          {isPerfect(progress) || isNewBest(progress)
            ? <View style={styles.badges}>
                {isPerfect(progress) ? <Badge text="PERFECT" /> : null}
                {isNewBest(progress) ? <Badge text="NEW BEST" /> : null}
              </View>
            : null}
        </View>
        <AttemptSummary progress={progress} />
        <WithNextLevel services={services} puzzle={puzzle}>
          {next => (
            <View style={styles.actions}>
              <View testID="solved-primary-actions" style={styles.pair}>
                <View style={styles.half}><Button title="Restart" icon="restart" variant={next ? 'light' : 'primary'} onPress={() => onRestart(puzzle.id)} /></View>
                {next ? <View style={styles.half}><Button title="Next level" variant="primary" onPress={() => onNext(next)} /></View> : null}
              </View>
              <View style={styles.pair}>
                <View ref={shareAnchor} collapsable={false} style={styles.half}>
                  <Button title={sharing ? 'Opening sharing…' : 'Share'} variant="light" disabled={sharing} onPress={() => { void share() }} />
                </View>
                <View style={styles.half}><Button title="Copy invitation" variant="light" onPress={() => { void copy() }} /></View>
              </View>
            </View>
          )}
        </WithNextLevel>
        {copyStatus ? <Txt variant="body" accessibilityRole="alert" color={color.muted}>{copyStatus}</Txt> : null}
        {shareError ? <Txt variant="body" accessibilityRole="alert" color={color.danger}>{shareError}</Txt> : null}
        {invitation ? <Txt variant="body" selectable accessibilityLabel="Your puzzle invitation">{invitation}</Txt> : null}
      </View>
    </ScrollView>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat} accessible accessibilityLabel={`${label} ${value}`}>
      <Txt variant="label" color={color.boardLabel} importantForAccessibility="no">{label}</Txt>
      <Txt variant="stat" color={color.lime} importantForAccessibility="no">{value}</Txt>
    </View>
  )
}

function Badge({ text }: { text: string }) {
  return <View style={styles.badge}><Txt variant="label" color={color.boardBottom} maxFontSizeMultiplier={1.3}>{text}</Txt></View>
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.paper },
  content: { paddingHorizontal: space(3) },
  column: { width: '100%', maxWidth: 560, alignSelf: 'center', gap: space(3) },
  win: { borderRadius: 24, overflow: 'hidden', alignItems: 'stretch', padding: space(4), paddingTop: space(5), gap: space(1), boxShadow: '0 12px 28px rgba(23,75,54,0.3)' },
  center: { textAlign: 'center' },
  heading: { textAlign: 'center', fontSize: 26, marginTop: space(2) },
  starRow: { marginTop: space(2) },
  stats: { flexDirection: 'row', marginTop: space(3), backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: radius.tile, paddingVertical: space(2) },
  stat: { flex: 1, alignItems: 'center' },
  rule: { width: 1, backgroundColor: 'rgba(209,235,155,0.15)' },
  badges: { flexDirection: 'row', justifyContent: 'center', gap: space(2), marginTop: space(2.5) },
  badge: { backgroundColor: color.lime, borderRadius: 999, paddingVertical: 4, paddingHorizontal: space(2.5) },
  actions: { gap: space(2) },
  pair: { flexDirection: 'row', gap: space(2) },
  half: { flex: 1 },
  bar: { flexDirection: 'row', justifyContent: 'flex-end', marginBottom: -space(1) },
})

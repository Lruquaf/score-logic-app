import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native'
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import { Button, IconButton, SheetScope, Txt, haptic, useToast } from '../../kit/index.ts'
import { useReducedMotionPreference } from '../../motion/useReducedMotion.ts'
import { PUZZLE_MODE_VALUES, analyzeModeFor, isKnown } from '@scorelogic/contracts'
import { boardKey, boardVerdict, checkedFeedback, twoPanelLayout } from '../../../core/game-view.ts'
import { editBlockingCommand, type GameState } from '../../../core/controller.ts'
import { puzzleLabel, terminal } from '../../../core/puzzle.ts'
import type { Draft, Envelope, Puzzle, PuzzleData } from '../../../core/types.ts'
import type { Services } from '../../services.ts'
import { color, motion, radius, space } from '../../theme/tokens.ts'
import { ConflictSheet } from '../states/ConflictSheet.tsx'
import { checkToast } from './checkCopy.ts'
import { AnalysisStatus } from './AnalysisStatus.tsx'
import { AnalysisTable } from './AnalysisTable.tsx'
import { Dock } from './Dock.tsx'
import { FixtureRow } from './FixtureRow.tsx'
import { RevealedPanel } from './RevealedPanel.tsx'
import { ScoreboardBlock } from './ScoreboardBlock.tsx'
import { HintSheet } from './sheets/HintSheet.tsx'
import { MoreSheet } from './sheets/MoreSheet.tsx'
import { NewAttemptConfirm, RevealConfirm } from './sheets/RevealConfirm.tsx'
import { useBoardSelection } from './useBoardSelection.ts'
import { usePendingSheet } from './usePendingSheet.ts'
import { useTopInset } from '../../topInset.tsx'

type Props = { services: Services; target: string; onSolved: (puzzleId: string) => void; onBack: () => void; onNext: (target: string) => void; onHome: () => void; onOpenPack?: () => void }

/** The opening stagger plays once per puzzle per app session (spec §9). */
const openedPuzzles = new Set<string>()
/** The stagger ends by 1 s (spec §9); after that the flag drops so a later preference change cannot replay it. */
const ENTRANCE_MS = 1000
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export function gameTitle(puzzle: Puzzle) {
  if (!isKnown(PUZZLE_MODE_VALUES, puzzle.mode)) return puzzleLabel(puzzle)
  if (puzzle.mode === 'daily' && puzzle.dailyDate) { const [, month, day] = puzzle.dailyDate.split('-').map(Number); return `Daily · ${day} ${months[month - 1]}` }
  const pack = puzzle.campaignPack ?? ''
  return `${pack.charAt(0)}${pack.slice(1).toLowerCase()} · Level ${puzzle.campaignLevel}`
}

/** Why official actions (Hint, Check, Reveal, Analyze, new attempt) are unavailable right now, or null. */
export function officialReason(state: GameState, draft: Draft) {
  if (state.conflict) return 'Choose which board to keep first'
  // A background progress save in flight does not block (an official command waits for it); a stuck one does.
  if (state.pending && !(state.pendingType === 'progress' && state.busy === 'progress' && !state.error)) return 'Waiting to confirm your last action'
  if (state.offline) return 'Connect to the internet to use this'
  if (state.loading || !draft.attemptId) return 'Starting your attempt…'
  return null
}

export function GameScreen(props: Props) {
  const state = useSyncExternalStore(props.services.controller.subscribe, props.services.controller.getSnapshot)
  const puzzle = state.data?.data.puzzle, draft = state.draft
  if (!puzzle || !draft || draft.puzzleId !== puzzle.id) return null
  return <GameBoard key={`${draft.owner}:${puzzle.id}`} {...props} puzzle={puzzle} draft={draft} />
}

function GameBoard({ services, onSolved, onBack, puzzle, draft }: Props & { puzzle: Puzzle; draft: Draft }) {
  const { controller, lifecycle } = services
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot)
  const toast = useToast()
  const { width, height, fontScale } = useWindowDimensions()
  const topInset = useTopInset()
  const { reduced, resolved } = useReducedMotionPreference()
  const progress = state.data?.data.progress ?? null
  const finished = terminal(progress)
  // A background progress save never blocks editing; official commands do (editBlockingCommand).
  const editBlocked = finished || Boolean(state.conflict) || state.loading || editBlockingCommand(state)
  const feedback = checkedFeedback(puzzle, draft, state.checked)
  const { active, select, write, clear, erase, notes, toggleNotes, legacyNote, clearNote } = useBoardSelection(controller, puzzle, draft)
  const snapshot = draft.snapshot
  const filled = puzzle.matches.filter(match => snapshot.inputs[match.id]?.home != null && snapshot.inputs[match.id]?.away != null).length
  const { sheet, open, close, run } = usePendingSheet(controller, state, puzzle.id, draft.attemptId)
  const hintRef = useRef<React.ComponentRef<typeof View>>(null), moreRef = useRef<React.ComponentRef<typeof View>>(null)

  // Entrance: stagger once per puzzle, only once the reduced-motion preference is known; any touch completes it;
  // reduced motion gets one 150 ms fade.
  const [entrance, setEntrance] = useState(() => !openedPuzzles.has(puzzle.id))
  useEffect(() => { openedPuzzles.add(puzzle.id) }, [puzzle.id])
  const fade = useSharedValue(entrance ? 0 : 1)
  useEffect(() => {
    if (!resolved) return
    if (entrance && reduced) { fade.set(0); fade.set(withTiming(1, { duration: 150, easing: Easing.bezier(...motion.easeOut) })) }
    else fade.set(1)
  }, [entrance, reduced, resolved, fade])
  useEffect(() => {
    if (!entrance || !resolved) return
    const timer = setTimeout(() => setEntrance(false), ENTRANCE_MS)
    return () => clearTimeout(timer)
  }, [entrance, resolved])
  const fadeStyle = useAnimatedStyle(() => ({ opacity: fade.get() }))
  const stagger = entrance && resolved && !reduced

  // Hand over to Solved only when the attempt turns SOLVED while this board is open.
  const status = progress?.currentAttempt?.status
  const lastStatus = useRef(status)
  useEffect(() => {
    if (lastStatus.current === 'ACTIVE' && status === 'SOLVED') onSolved(puzzle.id)
    lastStatus.current = status
  }, [status, puzzle.id, onSolved])

  // A command counts as confirmed when its pending flag clears together with a new server board
  // (a rejection clears it without one). This covers replies, retries and foreground reconciliation alike.
  const settling = useRef<{ type: GameState['pendingType']; data: Envelope<PuzzleData> | null } | null>(null)
  useEffect(() => {
    if (state.pending) { settling.current = { type: state.pendingType, data: state.data }; return }
    const was = settling.current
    settling.current = null
    if (!was || state.error || state.data === was.data) return
    if (was.type === 'hint') { haptic('light'); toast.show(state.notice || 'One score opened') }
    else if (was.type === 'reveal') { haptic('medium'); if (state.notice) toast.show(state.notice) }
    else if (was.type === 'submit' && state.checked && state.data?.data.progress?.currentAttempt?.status !== 'SOLVED') { haptic('error'); toast.show(checkToast(state.checked.feedback)) }
  }, [state.pending, state.pendingType, state.data, state.error, state.notice, state.checked, toast])

  // Conflict: its own sheet replaces any other; dismissing it leaves a way back.
  const [conflictHidden, setConflictHidden] = useState(false)
  const [resolving, setResolving] = useState(false)
  useEffect(() => { if (state.conflict) close(); else setConflictHidden(false) }, [state.conflict, close])
  const resolve = useCallback((choice: 'local' | 'server') => {
    setResolving(true)
    void controller.resolveConflict(choice).catch(() => undefined).finally(() => setResolving(false))
  }, [controller])

  const check = useCallback(() => { void controller.submit().catch(() => undefined) }, [controller])
  // Studio fixtures can ask for one sheet or one Check on first show; never set outside the design studio.
  const design = useRef(services.config.design)
  useEffect(() => {
    const wanted = design.current
    design.current = undefined
    if (wanted?.sheet) open(wanted.sheet)
    if (wanted?.check) check()
    if (wanted?.notes) toggleNotes()
    if (wanted?.analyze) controller.setAutoAnalysis(true)
  }, [open, check, toggleNotes, controller])

  const reason = officialReason(state, draft)
  const playReason = reason ?? (finished ? 'This attempt has ended' : null)

  // Analyze mode (spec §8.6): the Final Table turns into the analysis table in place. Numbers refresh live;
  // satisfiability shows only after "Check board", for that board, and hides on the next score change.
  const analyzeMode = analyzeModeFor(puzzle)
  const analysisOn = state.autoAnalysis && analyzeMode !== null && !finished
  useEffect(() => () => controller.setAutoAnalysis(false), [controller])
  useEffect(() => { if (finished && state.autoAnalysis) controller.setAutoAnalysis(false) }, [finished, state.autoAnalysis, controller])
  const currentKey = boardKey(puzzle, snapshot.inputs)
  const [checkedKey, setCheckedKey] = useState<string | null>(null)
  useEffect(() => { setCheckedKey(key => key === currentKey ? key : null) }, [currentKey])
  const verdict = analysisOn && checkedKey === currentKey ? boardVerdict(state.analysis, currentKey) : null
  const checkBoard = useCallback(() => {
    setCheckedKey(currentKey)
    if (state.analysis?.key !== currentKey) controller.requestAnalysis()
  }, [controller, currentKey, state.analysis])
  const toggleAnalysis = useCallback(() => { close(); setCheckedKey(null); controller.setAutoAnalysis(!controller.getSnapshot().autoAnalysis) }, [close, controller])
  const analysisView = analysisOn && analyzeMode ? <>
    <AnalysisStatus mode={analyzeMode} analyzing={state.analyzing} paused={state.analysisPaused} verdict={verdict}
      onCheck={checkBoard} onDone={() => { setCheckedKey(null); controller.setAutoAnalysis(false) }} />
    <AnalysisTable puzzle={puzzle} teams={state.analysis?.data.analysis.teams ?? null} />
  </> : undefined

  const twoPanels = twoPanelLayout(width, height, fontScale)
  const sticky = fontScale <= 1.3
  const block = <ScoreboardBlock puzzle={puzzle} feedback={feedback} filled={filled} hints={snapshot.hintsUsed} controller={controller} lifecycle={lifecycle} entrance={stagger} analysis={analysisView} />
  const fixtures = (
    <View>
      <View style={styles.section} accessibilityRole="header">
        <Txt variant="label" color={color.muted}>Fixtures</Txt>
        <Txt variant="label" color={color.muted}>{puzzle.matches.length} matches</Txt>
      </View>
      <View style={styles.card}>
        {puzzle.matches.map((match, index) => <FixtureRow key={match.id} puzzle={puzzle} match={match} snapshot={snapshot} feedback={feedback} index={index} entrance={stagger}
          activeSide={active?.matchId === match.id ? active.side : null} disabled={editBlocked} onSelect={select} />)}
      </View>
    </View>
  )
  // A confirmed Reveal ends the attempt without a solve: the board stays, read-only, under a panel instead of the dock.
  const revealed = finished && (progress?.currentAttempt ? progress.currentAttempt.status === 'REVEALED' : Boolean(progress?.answerRevealed))
  const dock = revealed
    ? <RevealedPanel restarting={state.pending && state.pendingType === 'attempt'} blocked={reason} onRestart={() => { void run('replay') }} />
    : <Dock inputEnabled={active !== null && !editBlocked} officialBlock={playReason} checking={state.busy === 'submit'} notes={notes} legacyNote={legacyNote} onToggleNotes={toggleNotes} onErase={erase} onClearNote={clearNote} onDigit={write} onClear={clear}
    onHint={() => open('hint')} onCheck={check} hintRef={hintRef} />
  const given = puzzle.initialRevealedMatches.length * 2
  // A lost reply outside any sheet (Check) is retried from here; sheets carry their own retry.
  const looseRetry = state.pending && Boolean(state.error) && sheet === null

  const overlay = <>
    <MoreSheet visible={sheet === 'more'} puzzle={puzzle} reasons={{ reveal: playReason, replay: reason, analyze: playReason }} analyzing={analysisOn} onAnalyze={toggleAnalysis}
      onReveal={() => open('reveal')} onReplay={() => open('replay')} onClose={close} returnFocus={moreRef} />
    <RevealConfirm visible={sheet === 'reveal'} state={state} reason={playReason} onConfirm={() => { void run('reveal') }} onClose={close} returnFocus={moreRef} />
    <NewAttemptConfirm visible={sheet === 'replay'} state={state} reason={reason} onConfirm={() => { void run('replay') }} onClose={close} returnFocus={moreRef} />
    <HintSheet visible={sheet === 'hint'} state={state} hintsUsed={snapshot.hintsUsed} onUse={() => { void run('hint') }} onClose={close} returnFocus={hintRef} />
    {/* Last, so its open report wins in SheetScope while another sheet is still leaving. */}
    <ConflictSheet visible={Boolean(state.conflict) && !conflictHidden} error={state.conflict ? state.error : null} busy={resolving}
      onKeepLocal={() => resolve('local')} onUseServer={() => resolve('server')} onClose={() => setConflictHidden(true)} />
  </>

  return (
    <SheetScope overlay={overlay}>
      <Animated.View testID="game-screen" style={[styles.screen, fadeStyle]} onTouchStart={entrance ? () => setEntrance(false) : undefined}>
        <View style={[styles.column, twoPanels && styles.wide]}>
          <View style={[styles.header, { paddingTop: topInset + space(2) }]}>
            <IconButton icon="back" label="Back" onPress={onBack} />
            <View style={styles.title}>
              <Txt variant="title" accessibilityRole="header" numberOfLines={2}>{gameTitle(puzzle)}</Txt>
              <Txt variant="body" color={color.muted}>{given} scores given</Txt>
            </View>
            <IconButton ref={moreRef} icon="more" label="More" onPress={() => open('more')} />
          </View>
          {state.error || (state.conflict && conflictHidden)
            ? <View style={styles.status}>
                {state.error ? <Txt variant="body" color={color.danger} accessibilityRole="alert">{state.error}</Txt> : null}
                {looseRetry ? <Button title="Retry confirmation" variant="light" busy={Boolean(state.busy)} onPress={() => { void controller.retryPending().catch(() => undefined) }} /> : null}
                {state.conflict && conflictHidden ? <Button title="Choose a board" variant="light" onPress={() => setConflictHidden(false)} /> : null}
              </View>
            : null}
          {twoPanels
            ? <View testID="game-two-panel" style={styles.panels}>
                <ScrollView style={styles.flex} contentContainerStyle={styles.content}>{block}</ScrollView>
                <View style={styles.flex}>
                  <ScrollView testID="game-scroll" style={styles.flex} contentContainerStyle={styles.content}>{fixtures}</ScrollView>
                  {dock}
                </View>
              </View>
            : <>
                <ScrollView testID="game-scroll" style={styles.flex} stickyHeaderIndices={sticky ? [0] : undefined} contentContainerStyle={styles.scroll}>
                  <View style={styles.pinned}>{block}</View>
                  <View style={styles.below}>{fixtures}</View>
                </ScrollView>
                {dock}
              </>}
        </View>
      </Animated.View>
    </SheetScope>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.paper },
  column: { flex: 1, width: '100%', maxWidth: 560, alignSelf: 'center' },
  wide: { maxWidth: 1200 },
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: space(3), paddingHorizontal: space(3), paddingBottom: space(2) },
  title: { flex: 1 },
  status: { paddingHorizontal: space(4), paddingBottom: space(2), gap: space(2) },
  panels: { flex: 1, flexDirection: 'row', gap: space(3) },
  content: { padding: space(3) },
  scroll: { paddingBottom: space(4) },
  pinned: { backgroundColor: color.paper, paddingHorizontal: space(3), paddingBottom: space(1) },
  below: { paddingHorizontal: space(3) },
  section: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: space(1.5), paddingTop: space(3), paddingBottom: space(1.5) },
  card: { backgroundColor: color.card, borderRadius: radius.card, overflow: 'hidden', boxShadow: '0 6px 18px rgba(23,75,54,0.08)' },
})

import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native'
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { IconButton, Txt } from '../../kit/index.ts'
import { useReducedMotion } from '../../motion/useReducedMotion.ts'
import { checkedFeedback, twoPanelLayout } from '../../../core/game-view.ts'
import { terminal } from '../../../core/puzzle.ts'
import type { Draft, Puzzle } from '../../../core/types.ts'
import type { Services } from '../../services.ts'
import { color, motion, radius, space } from '../../theme/tokens.ts'
import { Dock } from './Dock.tsx'
import { FixtureRow } from './FixtureRow.tsx'
import { ScoreboardBlock } from './ScoreboardBlock.tsx'
import { useBoardSelection } from './useBoardSelection.ts'

type Props = { services: Services; target: string; onSolved: (puzzleId: string) => void; onBack: () => void; onOpenPack?: () => void }

/** The opening stagger plays once per puzzle per app session (spec §9). */
const openedPuzzles = new Set<string>()
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export function gameTitle(puzzle: Puzzle) {
  if (puzzle.mode === 'daily' && puzzle.dailyDate) { const [, month, day] = puzzle.dailyDate.split('-').map(Number); return `Daily · ${day} ${months[month - 1]}` }
  const pack = puzzle.campaignPack ?? ''
  return `${pack.charAt(0)}${pack.slice(1).toLowerCase()} · Level ${puzzle.campaignLevel}`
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
  const { width, height, fontScale } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const reduced = useReducedMotion()
  const progress = state.data?.data.progress ?? null
  const finished = terminal(progress)
  const editBlocked = finished || Boolean(state.conflict) || state.loading || state.pending
  const feedback = checkedFeedback(puzzle, draft, state.checked)
  const { active, select, write, clear } = useBoardSelection(controller, puzzle, draft)
  const snapshot = draft.snapshot
  const filled = puzzle.matches.filter(match => snapshot.inputs[match.id]?.home != null && snapshot.inputs[match.id]?.away != null).length

  // Entrance: stagger once per puzzle; any touch completes it; reduced motion gets one 150 ms fade.
  const [entrance, setEntrance] = useState(() => !openedPuzzles.has(puzzle.id))
  useEffect(() => { openedPuzzles.add(puzzle.id) }, [puzzle.id])
  const fade = useSharedValue(entrance ? 0 : 1)
  useEffect(() => {
    if (entrance && reduced) { fade.set(0); fade.set(withTiming(1, { duration: 150, easing: Easing.bezier(...motion.easeOut) })) }
    else fade.set(1)
  }, [entrance, reduced, fade])
  const fadeStyle = useAnimatedStyle(() => ({ opacity: fade.get() }))
  const stagger = entrance && !reduced

  // Hand over to Solved only when the attempt turns SOLVED while this board is open.
  const status = progress?.currentAttempt?.status
  const lastStatus = useRef(status)
  useEffect(() => {
    if (lastStatus.current === 'ACTIVE' && status === 'SOLVED') onSolved(puzzle.id)
    lastStatus.current = status
  }, [status, puzzle.id, onSolved])

  const twoPanels = twoPanelLayout(width, height, fontScale)
  const sticky = fontScale <= 1.3
  const block = <ScoreboardBlock puzzle={puzzle} feedback={feedback} filled={filled} hints={snapshot.hintsUsed} controller={controller} lifecycle={lifecycle} entrance={stagger} />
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
  const dock = <Dock inputEnabled={active !== null && !editBlocked} onDigit={write} onClear={clear} />
  const given = puzzle.initialRevealedMatches.length * 2

  return (
    <Animated.View testID="game-screen" style={[styles.screen, fadeStyle]} onTouchStart={entrance ? () => setEntrance(false) : undefined}>
      <View style={[styles.column, twoPanels && styles.wide]}>
        <View style={[styles.header, { paddingTop: insets.top + space(2) }]}>
          <IconButton icon="back" label="Back" onPress={onBack} />
          <View style={styles.title}>
            <Txt variant="title" accessibilityRole="header" numberOfLines={2}>{gameTitle(puzzle)}</Txt>
            <Txt variant="body" color={color.muted}>{given} scores given</Txt>
          </View>
          {/* More sheet arrives with the game flows. */}
          <IconButton icon="more" label="More" disabled onPress={() => undefined} />
        </View>
        {state.error ? <Txt variant="body" color={color.danger} accessibilityRole="alert" style={styles.error}>{state.error}</Txt> : null}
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
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.paper },
  column: { flex: 1, width: '100%', maxWidth: 560, alignSelf: 'center' },
  wide: { maxWidth: 1200 },
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: space(3), paddingHorizontal: space(3), paddingBottom: space(2) },
  title: { flex: 1 },
  error: { paddingHorizontal: space(4), paddingBottom: space(2) },
  panels: { flex: 1, flexDirection: 'row', gap: space(3) },
  content: { padding: space(3) },
  scroll: { paddingBottom: space(4) },
  pinned: { backgroundColor: color.paper, paddingHorizontal: space(3), paddingBottom: space(1) },
  below: { paddingHorizontal: space(3) },
  section: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: space(1.5), paddingTop: space(3), paddingBottom: space(1.5) },
  card: { backgroundColor: color.card, borderRadius: radius.card, overflow: 'hidden', boxShadow: '0 6px 18px rgba(23,75,54,0.08)' },
})

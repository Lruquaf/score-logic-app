import React, { memo } from 'react'
import { StyleSheet, View, type ViewStyle } from 'react-native'
import Animated from 'react-native-reanimated'
import { Txt, useEntrance } from '../../kit/index.ts'
import type { PuzzleController } from '../../../core/controller.ts'
import type { LifecycleCoordinator } from '../../../core/runtime.ts'
import type { Feedback, Puzzle } from '../../../core/types.ts'
import { color, gradient, radius } from '../../theme/tokens.ts'
import { ElapsedClock } from './ElapsedClock.tsx'
import { FinalTable } from './FinalTable.tsx'

const board = { backgroundColor: gradient.board[1], experimental_backgroundImage: `linear-gradient(${gradient.board[0]}, ${gradient.board[1]})` } as ViewStyle

/** T3: one scoreboard object. TIME / FILLED / HINTS on the dark gradient, the Final Table directly below. */
export const ScoreboardBlock = memo(function ScoreboardBlock({ puzzle, feedback, filled, hints, controller, lifecycle, entrance, analysis }: {
  puzzle: Puzzle; feedback: Feedback | null; filled: number; hints: number; controller: PuzzleController; lifecycle: LifecycleCoordinator; entrance: boolean
  /** Analyze mode: replaces the Final Table in place (status line + analysis table). */
  analysis?: React.ReactNode
}) {
  const enter = useEntrance('block', 0, entrance)
  return (
    <Animated.View testID="scoreboard-block" style={[styles.block, enter]}>
      <View style={[styles.top, board]}>
        <View style={styles.stat}>
          <Txt variant="label" color={color.boardLabel} maxFontSizeMultiplier={1.3} importantForAccessibility="no" accessibilityElementsHidden>Time</Txt>
          <ElapsedClock controller={controller} lifecycle={lifecycle} />
        </View>
        <Stat label="Filled" value={`${filled}/${puzzle.matches.length}`} spoken={`Filled ${filled} of ${puzzle.matches.length} fixtures`} />
        <Stat label="Hints" value={String(hints)} spoken={`Hints used ${hints}`} />
      </View>
      {analysis ?? <FinalTable puzzle={puzzle} feedback={feedback} entrance={entrance} />}
    </Animated.View>
  )
})

function Stat({ label, value, spoken }: { label: string; value: string; spoken: string }) {
  return (
    <View style={[styles.stat, styles.split]} accessible accessibilityLabel={spoken}>
      <Txt variant="label" color={color.boardLabel} maxFontSizeMultiplier={1.3} importantForAccessibility="no">{label}</Txt>
      <Txt variant="stat" color={color.lime} maxFontSizeMultiplier={1.3} importantForAccessibility="no">{value}</Txt>
    </View>
  )
}

const styles = StyleSheet.create({
  block: { borderRadius: radius.card, overflow: 'hidden', boxShadow: '0 6px 18px rgba(23,75,54,0.16)' },
  top: { flexDirection: 'row', paddingTop: 8, paddingBottom: 6, paddingHorizontal: 6 },
  stat: { flex: 1, alignItems: 'center' },
  split: { borderLeftWidth: 1, borderLeftColor: 'rgba(209,235,155,0.15)' },
})

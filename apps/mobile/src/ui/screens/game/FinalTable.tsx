import React, { memo } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated from 'react-native-reanimated'
import { Txt, useEntrance } from '../../kit/index.ts'
import { teamMarked } from '../../../core/game-view.ts'
import type { Feedback, Puzzle } from '../../../core/types.ts'
import { color, space } from '../../theme/tokens.ts'

// GD is left out on purpose: GF and GA are what the solver needs, GD follows from them (spec §8.4).
export const columns = ['P', 'W', 'D', 'L', 'GF', 'GA', 'PTS'] as const

/** Final Table rows of the T3 block: dark header, white rows. Fixed reference; it never changes while scores are entered. */
export const FinalTable = memo(function FinalTable({ puzzle, feedback, entrance = false }: { puzzle: Puzzle; feedback: Feedback | null; entrance?: boolean }) {
  return (
    <View testID="final-table">
      <TableHead />
      {puzzle.standings.map((row, index) => <TableRow key={row.teamId} puzzle={puzzle} row={row} index={index} entrance={entrance}
        flagged={teamMarked(feedback, row.teamId)} />)}
    </View>
  )
})

/** Dark column header, shared with AnalysisTable. */
export function TableHead() {
  return (
    <View style={styles.head} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Txt variant="label" color={color.boardLabel} maxFontSizeMultiplier={1.3} style={styles.team}>Club</Txt>
      {columns.map(label => <Txt key={label} variant="label" color={color.boardLabel} maxFontSizeMultiplier={1.3} style={label === 'PTS' ? styles.pts : styles.num}>{label}</Txt>)}
    </View>
  )
}

function TableRow({ puzzle, row, index, entrance, flagged }: { puzzle: Puzzle; row: Puzzle['standings'][number]; index: number; entrance: boolean; flagged: boolean }) {
  const enter = useEntrance('table', index, entrance)
  const team = puzzle.teams.find(item => item.id === row.teamId)!
  const values = [row.played, row.won, row.drawn, row.lost, row.goalsFor, row.goalsAgainst, row.points]
  return (
    <Animated.View accessible style={[styles.row, flagged && styles.flagged, enter]}
      accessibilityLabel={`Position ${row.position}. ${team.nameEn}. Played ${row.played}, won ${row.won}, drawn ${row.drawn}, lost ${row.lost}, goals for ${row.goalsFor}, goals against ${row.goalsAgainst}, points ${row.points}.${flagged ? ' Check this team after your last submission.' : ''}`}>
      <View style={[styles.team, styles.club]}>
        <Txt variant="body" weight={800} color={color.field} maxFontSizeMultiplier={1.3}>{row.position}</Txt>
        <Txt variant="body" weight={700} maxFontSizeMultiplier={1.3}>{team.code}</Txt>
      </View>
      {values.map((value, i) => <Txt key={columns[i]} variant="body" weight={i === 6 ? 800 : 500} color={i === 6 ? color.forest : color.ink} maxFontSizeMultiplier={1.3}
        style={[i === 6 ? styles.pts : styles.num, styles.tabular]}>{value}</Txt>)}
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', backgroundColor: color.boardBottom, paddingHorizontal: space(3), paddingTop: 5, paddingBottom: 6, borderTopWidth: 1, borderTopColor: 'rgba(209,235,155,0.12)' },
  row: { flexDirection: 'row', alignItems: 'center', backgroundColor: color.card, paddingHorizontal: space(3), paddingVertical: 6, borderTopWidth: 1, borderTopColor: color.cardLine, borderLeftWidth: 3, borderLeftColor: color.card },
  flagged: { borderLeftColor: color.danger, backgroundColor: color.dangerSoft },
  team: { flex: 2 },
  club: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  num: { flex: 0.85, textAlign: 'center' },
  pts: { flex: 1, textAlign: 'center' },
  // Fixed line height fits the Analyze table's larger 14 pt target, so both tables have the same row height.
  tabular: { fontVariant: ['tabular-nums'], lineHeight: 19 },
})
/** Shared with AnalysisTable so switching tables causes no layout shift. */
export { styles as tableStyles }

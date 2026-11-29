import React, { memo } from 'react'
import { StyleSheet, View } from 'react-native'
import { Txt } from '../../kit/index.ts'
import { analysisCell, type AnalysisMetric, type AnalysisTeam } from '../../../core/game-view.ts'
import type { Puzzle } from '../../../core/types.ts'
import { color, radius } from '../../theme/tokens.ts'
import { TableHead, tableStyles } from './FinalTable.tsx'

const metrics: readonly AnalysisMetric[] = ['played', 'won', 'drawn', 'lost', 'goalsFor', 'goalsAgainst', 'points']
const spoken: Record<AnalysisMetric, string> = { played: 'Played', won: 'Won', drawn: 'Drawn', lost: 'Lost', goalsFor: 'Goals for', goalsAgainst: 'Goals against', points: 'Points' }
type Cell = ReturnType<typeof analysisCell>

/**
 * Analyze mode (spec §8.6): the Final Table in place, same columns and row heights. Each cell reads as progress,
 * "entered / target": what the complete scores entered so far add up to, next to the table's value. A reached target
 * turns green and an overshoot red. Before the first result arrives (`teams` null) it shows the targets only.
 */
export const AnalysisTable = memo(function AnalysisTable({ puzzle, teams }: { puzzle: Puzzle; teams: AnalysisTeam[] | null }) {
  return (
    <View testID="analysis-table">
      <TableHead />
      {puzzle.standings.map(row => <AnalysisRow key={row.teamId} puzzle={puzzle} row={row} team={teams?.find(item => item.teamId === row.teamId) ?? null} />)}
    </View>
  )
})

/** Screen-reader wording for one cell, e.g. "Goals for: 5 of 3, too many". */
export function spokenCell(metric: AnalysisMetric, target: number, cell: Cell | null) {
  if (!cell) return `${spoken[metric]}: target ${target}.`
  const entered = cell.target - cell.remaining
  return `${spoken[metric]}: ${entered} of ${target}${cell.tone === 'done' ? ', reached' : cell.tone === 'over' ? ', too many' : ''}.`
}

function AnalysisRow({ puzzle, row, team }: { puzzle: Puzzle; row: Puzzle['standings'][number]; team: AnalysisTeam | null }) {
  const name = puzzle.teams.find(item => item.id === row.teamId)!
  const cells = metrics.map(metric => team ? analysisCell(team, metric) : null)
  const label = `Position ${row.position}. ${name.nameEn}. ` + metrics.map((metric, i) => spokenCell(metric, cells[i]?.target ?? row[metric], cells[i])).join(' ')
  return (
    <View accessible accessibilityLabel={label} style={tableStyles.row}>
      <View style={[tableStyles.team, tableStyles.club]}>
        <Txt variant="body" weight={800} color={color.field} maxFontSizeMultiplier={1.3}>{row.position}</Txt>
        <Txt variant="body" weight={700} maxFontSizeMultiplier={1.3}>{name.code}</Txt>
      </View>
      {metrics.map((metric, i) => <AnalysisValue key={metric} id={`${row.teamId}-${metric}`} target={cells[i]?.target ?? row[metric]} cell={cells[i]} points={metric === 'points'} />)}
    </View>
  )
}

function AnalysisValue({ id, target, cell, points }: { id: string; target: number; cell: Cell | null; points: boolean }) {
  const tone = cell?.tone ?? 'none'
  const ink = tone === 'over' ? color.danger : tone === 'done' ? color.field : points ? color.forest : color.ink
  return (
    <View style={[styles.cell, points ? styles.ptsCell : styles.numCell]}>
      <View testID={`cell-${id}`} style={[styles.pill, tone === 'over' ? styles.overBg : tone === 'done' ? styles.doneBg : null]}>
        {cell ? <Txt testID={`entered-${id}`} variant="body" weight={800} color={ink} maxFontSizeMultiplier={1.3} style={[tableStyles.tabular, styles.entered]}>{cell.target - cell.remaining}</Txt> : null}
        <Txt testID={`target-${id}`} variant="body" weight={cell ? 600 : points ? 800 : 700} color={cell ? (tone === 'none' ? color.muted : ink) : ink} maxFontSizeMultiplier={1.3}
          style={[tableStyles.tabular, cell ? styles.of : styles.alone]}>{cell ? `/${target}` : target}</Txt>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  // Same flex as FinalTable's num/pts text columns, so the switch causes no layout shift.
  cell: { alignItems: 'center', justifyContent: 'center' },
  numCell: { flex: tableStyles.num.flex },
  ptsCell: { flex: tableStyles.pts.flex },
  pill: { flexDirection: 'row', alignItems: 'baseline', paddingHorizontal: 3, borderRadius: radius.cell / 2 },
  entered: { fontSize: 14 },
  of: { fontSize: 11 },
  alone: { fontSize: 14 },
  overBg: { backgroundColor: color.dangerSoft },
  doneBg: { backgroundColor: color.mint },
})

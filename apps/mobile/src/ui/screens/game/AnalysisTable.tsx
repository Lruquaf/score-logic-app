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
 * Analyze mode (spec §8.6): the Final Table in place, same columns and row heights. Each cell keeps the target in the
 * middle; a value the entered scores changed is struck with a red diagonal and shows what is left top-right.
 * Before the first result arrives (`teams` null) it shows the targets only.
 */
export const AnalysisTable = memo(function AnalysisTable({ puzzle, teams }: { puzzle: Puzzle; teams: AnalysisTeam[] | null }) {
  return (
    <View testID="analysis-table">
      <TableHead />
      {puzzle.standings.map(row => <AnalysisRow key={row.teamId} puzzle={puzzle} row={row} team={teams?.find(item => item.teamId === row.teamId) ?? null} />)}
    </View>
  )
})

function AnalysisRow({ puzzle, row, team }: { puzzle: Puzzle; row: Puzzle['standings'][number]; team: AnalysisTeam | null }) {
  const name = puzzle.teams.find(item => item.id === row.teamId)!
  const cells = metrics.map(metric => team ? analysisCell(team, metric) : null)
  const label = `Position ${row.position}. ${name.nameEn}. ` + metrics.map((metric, i) => {
    const cell = cells[i]
    return `${spoken[metric]}: target ${cell?.target ?? row[metric]}${cell ? `${cell.struck ? ', changed' : ''}, remaining ${cell.remaining}` : ''}.`
  }).join(' ')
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
  const struck = cell?.struck === true
  const tone = cell?.tone ?? 'none'
  return (
    <View style={[styles.cell, points ? styles.ptsCell : styles.numCell]}>
      <Txt testID={`target-${id}`} variant="body" weight={points ? 800 : 700} color={struck ? color.muted : points ? color.forest : color.ink} maxFontSizeMultiplier={1.3}
        style={[tableStyles.tabular, styles.target]}>{target}</Txt>
      {struck ? <View testID={`strike-${id}`} style={styles.strike} /> : null}
      {struck && cell ? (
        <Txt testID={`remaining-${id}`} variant="body" weight={800} maxFontSizeMultiplier={1.2}
          color={tone === 'over' ? color.danger : tone === 'done' ? color.field : color.muted}
          style={[styles.remaining, tone === 'over' ? styles.overBg : tone === 'done' ? styles.doneBg : styles.noneBg]}>
          {cell.remaining < 0 ? `−${-cell.remaining}` : String(cell.remaining)}
        </Txt>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  // Same flex as FinalTable's num/pts text columns, so the switch causes no layout shift.
  cell: { alignItems: 'center', justifyContent: 'center' },
  target: { fontSize: 14 },
  numCell: { flex: tableStyles.num.flex },
  ptsCell: { flex: tableStyles.pts.flex },
  strike: { position: 'absolute', left: '22%', right: '22%', top: '50%', height: 1.5, backgroundColor: color.danger, borderRadius: 1, transform: [{ rotate: '-28deg' }] },
  remaining: { position: 'absolute', top: -5, right: -2, fontSize: 10, lineHeight: 13, paddingHorizontal: 3, borderRadius: radius.cell / 2, overflow: 'hidden', fontVariant: ['tabular-nums'] },
  overBg: { backgroundColor: color.dangerSoft },
  doneBg: { backgroundColor: color.mint },
  noneBg: { backgroundColor: color.card },
})

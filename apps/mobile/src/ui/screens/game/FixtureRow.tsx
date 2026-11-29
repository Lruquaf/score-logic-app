import React, { memo } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated from 'react-native-reanimated'
import { Txt, useEntrance } from '../../kit/index.ts'
import { feedbackMarks, matchMarked } from '../../../core/game-view.ts'
import { parseCandidates } from '../../../core/notes.ts'
import { source } from '../../../core/puzzle.ts'
import type { Feedback, Puzzle, Side, Snapshot } from '../../../core/types.ts'
import { color, space } from '../../theme/tokens.ts'
import { ScoreCell, type CellState } from './ScoreCell.tsx'

const spoken: Record<CellState, string> = { given: 'given', entry: 'entered', active: 'entered', hint: 'hint', answer: 'answer', wrong: 'needs another look' }

/**
 * Spec §10 plus the opponent, so every cell is unique:
 * "{team} home score against {opponent}, {value | empty}, {given | entered | hint | needs another look}", candidates appended.
 */
export function cellLabel(team: string, side: Side, opponent: string, value: number | null, state: CellState, candidates: number[] | null = null, legacyNote = false) {
  const notes = value !== null ? '' : legacyNote ? ', has a note' : candidates?.length ? `, notes ${candidates.join(', ')}` : ''
  return `${team} ${side} score against ${opponent}, ${value === null ? 'empty' : value}, ${spoken[state]}${notes}`
}

export const FixtureRow = memo(function FixtureRow({ puzzle, match, snapshot, feedback, activeSide, disabled, index, entrance, onSelect }: {
  puzzle: Puzzle; match: Puzzle['matches'][number]; snapshot: Snapshot; feedback: Feedback | null; activeSide: Side | null
  disabled: boolean; index: number; entrance: boolean; onSelect: (matchId: string, side: Side) => void
}) {
  const enter = useEntrance('fixture', index, entrance)
  const home = puzzle.teams.find(team => team.id === match.homeTeamId)!, away = puzzle.teams.find(team => team.id === match.awayTeamId)!
  const flagged = matchMarked(feedback, match.id)
  const cell = (side: Side) => {
    const origin = source(puzzle, snapshot, match.id, side)
    const value = snapshot.inputs[match.id]?.[side] ?? null
    const active = activeSide === side
    // A Check mark outlives selection; only a new value (which drops the checked feedback) clears it.
    const state: CellState = origin !== 'entry' ? origin : feedbackMarks(feedback, match.id, side).cell ? 'wrong' : active ? 'active' : 'entry'
    const candidates = parseCandidates(snapshot.notes[match.id]?.[side] ?? ''), legacyNote = candidates === null
    const [team, opponent] = side === 'home' ? [home.nameEn, away.nameEn] : [away.nameEn, home.nameEn]
    return <ScoreCell value={value} state={state} selected={active && origin === 'entry'} candidates={candidates} legacyNote={legacyNote} disabled={disabled}
      label={cellLabel(team, side, opponent, value, state, candidates, legacyNote)} onPress={() => onSelect(match.id, side)} />
  }
  return (
    <Animated.View style={[styles.row, index > 0 && styles.divider, flagged && styles.flagged, enter]}>
      <Txt variant="body" weight={600} numberOfLines={2} style={styles.team}>{home.nameEn}</Txt>
      <View style={styles.score}>
        {cell('home')}
        <View style={styles.dash} />
        {cell('away')}
      </View>
      <Txt variant="body" weight={600} numberOfLines={2} style={[styles.team, styles.right]}>{away.nameEn}</Txt>
      {flagged && <Txt variant="label" color={color.danger} accessibilityLabel={`${home.nameEn} against ${away.nameEn} needs another look`} style={styles.mark}>!</Txt>}
    </Animated.View>
  )
})

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space(2), paddingVertical: space(2), paddingHorizontal: space(3), borderLeftWidth: 3, borderLeftColor: 'transparent' },
  divider: { borderTopWidth: 1, borderTopColor: color.cardLine },
  flagged: { borderLeftColor: color.danger, backgroundColor: color.dangerSoft },
  team: { flex: 1 },
  right: { textAlign: 'right' },
  score: { flexDirection: 'row', alignItems: 'center', gap: space(1) },
  dash: { width: 6, height: 2, backgroundColor: color.faintSoft },
  mark: { position: 'absolute', left: 4, top: 4 },
})

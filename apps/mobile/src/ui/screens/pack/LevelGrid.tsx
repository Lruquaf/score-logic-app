import React from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { Icon, Press3D, Txt } from '../../kit/index.ts'
import type { CatalogItem, LevelState } from '../../../core/game-view.ts'
import { color, radius, space } from '../../theme/tokens.ts'
import { focusRingStyle, useFocusRing } from '../../kit/focusRing.ts'
import { StarRow } from '../solved/StarRow.tsx'

const COLUMNS = 5

/**
 * Five-column level grid: solved dark with its best stars (or a tick when the server sent none), next ringed,
 * locked faded (spec 8.3).
 */
export function LevelGrid({ levels, states, stars, onOpen, onLocked }: {
  levels: CatalogItem[]; states: Map<string, LevelState>; stars?: Map<string, number | null>; onOpen: (item: CatalogItem) => void; onLocked: (item: CatalogItem) => void
}) {
  const rows = Array.from({ length: Math.ceil(levels.length / COLUMNS) }, (_, row) => levels.slice(row * COLUMNS, row * COLUMNS + COLUMNS))
  return (
    <View style={styles.grid}>
      {rows.map(row => (
        <View key={row[0].id} style={styles.row}>
          {row.map(item => <Tile key={item.id} item={item} state={states.get(item.id) ?? 'locked'} stars={stars?.get(item.id) ?? null} onOpen={() => onOpen(item)} onLocked={() => onLocked(item)} />)}
          {Array.from({ length: COLUMNS - row.length }, (_, pad) => <View key={`pad${pad}`} style={styles.cell} />)}
        </View>
      ))}
    </View>
  )
}

function Tile({ item, state, stars, onOpen, onLocked }: { item: CatalogItem; state: LevelState; stars: number | null; onOpen: () => void; onLocked: () => void }) {
  const ring = useFocusRing()
  const starred = state === 'solved' && stars !== null && stars > 0
  const label = `Level ${item.campaignLevel}, ${state}${starred ? `, ${stars} of 3 stars` : ''}`
  if (state === 'locked') {
    return (
      <View style={styles.cell}>
        <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityHint="Locked. Explains how to unlock it." onPress={onLocked} onFocus={ring.onFocus} onBlur={ring.onBlur} style={[styles.tile, styles.locked, ring.visible && focusRingStyle(radius.tile)]}>
          <Txt variant="cell" color={color.faintSoft} maxFontSizeMultiplier={1.2}>{String(item.campaignLevel)}</Txt>
        </Pressable>
      </View>
    )
  }
  const solved = state === 'solved'
  return (
    <View style={styles.cell}>
      <Press3D variant={solved ? 'primary' : 'light'} accessibilityLabel={label} onPress={onOpen} style={[styles.tile, state === 'next' && styles.ring, state === 'open' && styles.open]}>
        <Txt variant="cell" color={solved ? color.lime : color.forest} maxFontSizeMultiplier={1.2}>{String(item.campaignLevel)}</Txt>
        {starred
          ? <View testID="level-stars" style={styles.stars} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden><StarRow stars={stars} size={9} earned={color.lime} empty={color.boardLabel} /></View>
          : solved ? <View testID="level-tick" style={styles.tick}><Icon name="check" size={10} color={color.boardLabel} /></View> : null}
      </Press3D>
    </View>
  )
}

const styles = StyleSheet.create({
  grid: { gap: space(2) },
  row: { flexDirection: 'row', gap: space(2) },
  cell: { flex: 1 },
  tile: { height: 52, minHeight: 52, borderRadius: radius.tile },
  locked: { backgroundColor: '#E4ECE1', alignItems: 'center', justifyContent: 'center', minHeight: 52 },
  ring: { borderWidth: 2, borderColor: color.field, borderBottomWidth: 4, borderBottomColor: color.field, boxShadow: '0 0 0 4px rgba(48,116,73,0.15)' },
  open: { borderWidth: 1.5, borderColor: color.mintEdge },
  tick: { position: 'absolute', top: 3, right: 5 },
  stars: { position: 'absolute', bottom: 5, left: 0, right: 0 },
})

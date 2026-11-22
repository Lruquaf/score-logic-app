import React from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { Icon, Press3D, Txt } from '../../kit/index.ts'
import type { CatalogItem, LevelState } from '../../../core/game-view.ts'
import { color, radius, space } from '../../theme/tokens.ts'
import { focusRingStyle, useFocusRing } from '../../kit/focusRing.ts'

const COLUMNS = 5

/** Five-column level grid: solved dark with a tick, next ringed, locked faded (spec 8.3). */
export function LevelGrid({ levels, states, onOpen, onLocked }: {
  levels: CatalogItem[]; states: Map<string, LevelState>; onOpen: (item: CatalogItem) => void; onLocked: (item: CatalogItem) => void
}) {
  const rows = Array.from({ length: Math.ceil(levels.length / COLUMNS) }, (_, row) => levels.slice(row * COLUMNS, row * COLUMNS + COLUMNS))
  return (
    <View style={styles.grid}>
      {rows.map(row => (
        <View key={row[0].id} style={styles.row}>
          {row.map(item => <Tile key={item.id} item={item} state={states.get(item.id) ?? 'locked'} onOpen={() => onOpen(item)} onLocked={() => onLocked(item)} />)}
          {Array.from({ length: COLUMNS - row.length }, (_, pad) => <View key={`pad${pad}`} style={styles.cell} />)}
        </View>
      ))}
    </View>
  )
}

function Tile({ item, state, onOpen, onLocked }: { item: CatalogItem; state: LevelState; onOpen: () => void; onLocked: () => void }) {
  const ring = useFocusRing()
  const label = `Level ${item.campaignLevel}, ${state}`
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
        {solved ? <View style={styles.tick}><Icon name="check" size={10} color={color.boardLabel} /></View> : null}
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
})

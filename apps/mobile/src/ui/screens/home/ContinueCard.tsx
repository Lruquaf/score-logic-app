import React from 'react'
import { StyleSheet, View } from 'react-native'
import { Button, Txt, gradientBg } from '../../kit/index.ts'
import { duration } from '../../../core/player.ts'
import type { ContinueTarget } from '../../../core/game-view.ts'
import { color, radius, space } from '../../theme/tokens.ts'
import { MiniCells } from './MiniCells.tsx'

/** The half-finished board, in the lighter green of the scoreboard family (spec 8.2). */
export function ContinueCard({ item, onResume }: { item: ContinueTarget; onResume: () => void }) {
  const [first, ...rest] = item.title.split(' · ')
  return (
    <View testID="continue-card" style={[styles.card, gradientBg('continue')]}>
      <Txt variant="label" color="#DDF3D2">Continue</Txt>
      <Txt variant="cardTitle" weight={800} color={color.card} style={styles.title}>{[first, ...rest].join('\n')}</Txt>
      <MiniCells cells={item.cells} tone="continue" />
      <Txt variant="body" color="#E6F5DF" style={styles.meta}>{`${duration(item.elapsedSec)} · ${item.filled} of ${item.total}`}</Txt>
      <View style={styles.action}><Button title="Resume" variant="light" icon="resume" onPress={onResume} /></View>
    </View>
  )
}

const styles = StyleSheet.create({
  card: { flex: 1, padding: space(3), gap: space(2), minHeight: 176, boxShadow: '0 8px 18px rgba(48,116,73,0.28)', borderRadius: radius.card + 2 },
  title: { fontSize: 17, lineHeight: 20 },
  meta: { fontVariant: ['tabular-nums'] },
  action: { marginTop: 'auto' },
})

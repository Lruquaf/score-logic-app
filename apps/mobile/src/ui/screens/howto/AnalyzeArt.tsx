import React, { useEffect, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated from 'react-native-reanimated'
import { Txt } from '../../kit/index.ts'
import { color, radius, space } from '../../theme/tokens.ts'
import { ArtPanel, DemoCell, DemoFixture } from './Illustrations.tsx'
import { ANALYZE_STEP_MS, analyzeColumns, analyzeSteps, type AnalyzeCell } from './analyzeScript.ts'
import { usePop } from './motion.ts'

/**
 * How to play card 5: ANT–CEL is typed in and the Analyze table's "entered / target" cells react, as in the game.
 * Loops while the card is on screen (`active`); off screen it rests on the first step. Reduced motion keeps the
 * steps (they are content, not motion) but drops the pop.
 */
export function AnalyzeArt({ active, reduced }: { active: boolean; reduced: boolean }) {
  const [index, setIndex] = useState(0)
  useEffect(() => {
    if (!active) { setIndex(0); return }
    const timer = setInterval(() => setIndex(value => (value + 1) % analyzeSteps.length), ANALYZE_STEP_MS)
    return () => clearInterval(timer)
  }, [active])
  const step = analyzeSteps[index]
  return (
    <ArtPanel tone="board" label="Analyze board example. Each table number shows what your scores add up to, next to the target. Green means reached, red means too many.">
      <DemoFixture home="ANT" away="CEL" ink={color.boardInk}
        left={step.score ? <Entered key={`h${index}`} value={step.score[0]} reduced={reduced} /> : <DemoCell />}
        right={step.score ? <Entered key={`a${index}`} value={step.score[1]} reduced={reduced} /> : <DemoCell />} />
      <View testID="analyze-demo-table" style={styles.table}>
        <View style={styles.tr}>
          <Txt variant="label" weight={800} color={color.muted} style={styles.team} maxFontSizeMultiplier={1.4}>Team</Txt>
          {analyzeColumns.map(key => <Txt key={key} variant="label" weight={800} color={color.muted} style={styles.num} maxFontSizeMultiplier={1.4}>{key}</Txt>)}
        </View>
        {step.rows.map(row => (
          <View key={row.team} style={styles.tr}>
            <Txt variant="body" weight={800} style={styles.team} maxFontSizeMultiplier={1.4}>{row.team}</Txt>
            {row.cells.map((cell, i) => <View key={analyzeColumns[i]} style={styles.numBox}><Value key={`${cell.entered}${cell.tone}`} cell={cell} reduced={reduced} /></View>)}
          </View>
        ))}
      </View>
      <View style={styles.pill}><Txt testID="analyze-demo-caption" variant="body" weight={800} color={color.forest} style={styles.center}>{step.caption}</Txt></View>
    </ArtPanel>
  )
}

function Entered({ value, reduced }: { value: number; reduced: boolean }) {
  const style = usePop(reduced)
  return <Animated.View style={[styles.box, style]}><Txt variant="cell" color={color.ink} maxFontSizeMultiplier={1.3} style={styles.boxText}>{value}</Txt></Animated.View>
}

function Value({ cell, reduced }: { cell: AnalyzeCell; reduced: boolean }) {
  const style = usePop(reduced, false)
  const ink = cell.tone === 'over' ? color.danger : cell.tone === 'done' ? color.field : color.ink
  return (
    <Animated.View style={[styles.pillCell, cell.tone === 'over' ? styles.over : cell.tone === 'done' ? styles.done : null, style]}>
      <Txt variant="body" weight={800} color={ink} maxFontSizeMultiplier={1.4} style={styles.entered}>{cell.entered}</Txt>
      <Txt variant="body" weight={600} color={cell.tone === 'none' ? color.muted : ink} maxFontSizeMultiplier={1.4} style={styles.of}>{`/${cell.target}`}</Txt>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  table: { backgroundColor: color.activeSoft, borderRadius: 14, paddingVertical: space(1.5), paddingHorizontal: space(2), width: 280, maxWidth: '100%' },
  tr: { flexDirection: 'row', alignItems: 'center', minHeight: 30 },
  team: { flex: 1.2, paddingLeft: space(1) },
  num: { flex: 1, textAlign: 'center' },
  numBox: { flex: 1, alignItems: 'center' },
  pillCell: { flexDirection: 'row', alignItems: 'baseline', paddingHorizontal: 3, borderRadius: radius.cell / 2 },
  done: { backgroundColor: color.mint },
  over: { backgroundColor: color.dangerSoft },
  entered: { fontSize: 14, fontVariant: ['tabular-nums'] },
  of: { fontSize: 11, fontVariant: ['tabular-nums'] },
  box: { width: 34, height: 38, borderRadius: 10, borderWidth: 1.5, borderColor: color.field, backgroundColor: color.card, alignItems: 'center', justifyContent: 'center' },
  boxText: { fontSize: 18 },
  pill: { alignSelf: 'stretch', paddingVertical: space(1.5), paddingHorizontal: space(2.5), borderRadius: 999, backgroundColor: color.card, alignItems: 'center' },
  center: { textAlign: 'center' },
})

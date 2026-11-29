import React, { useState } from 'react'
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native'
import Animated from 'react-native-reanimated'
import Svg, { Line } from 'react-native-svg'
import { Icon, Txt, gradientBg, type IconName } from '../../kit/index.ts'
import { color, radius, space } from '../../theme/tokens.ts'
import { cellLooks } from '../game/ScoreCell.tsx'
import { demoFixtures, demoTable, demoTeams } from './demoScript.ts'
import { useFirstView, type Motion } from './motion.ts'

/** How much the drawing may grow when its panel has room to spare; above this it reads as a different design. */
export const MAX_ART_SCALE = 1.4
const ART_PADDING = space(3.5)

/** Scale that fits `content` inside `panel` (both outer sizes, panel including its padding), clamped to 1…MAX_ART_SCALE. */
export function artScale(panel: { width: number; height: number }, content: { width: number; height: number }) {
  if (content.width <= 0 || content.height <= 0) return 1
  const room = Math.min((panel.width - ART_PADDING * 2) / content.width, (panel.height - ART_PADDING * 2) / content.height)
  return Math.min(MAX_ART_SCALE, Math.max(1, room))
}

/**
 * The illustration panel at the top of cards 1, 2, 3 and 5 (mockup 09 `.art`). It fills the card's spare height
 * (layout B) and scales its drawing up to fit, so short cards leave no empty band under the text. Grows with large text.
 */
export function ArtPanel({ tone, label, children }: { tone: 'board' | 'light'; label: string; children: React.ReactNode }) {
  const [panel, setPanel] = useState({ width: 0, height: 0 }), [content, setContent] = useState({ width: 0, height: 0 })
  const size = (set: typeof setPanel) => (event: LayoutChangeEvent) => { const { width, height } = event.nativeEvent.layout; set(old => old.width === width && old.height === height ? old : { width, height }) }
  const scale = artScale(panel, content)
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label} onLayout={size(setPanel)} style={[styles.art, tone === 'board' ? gradientBg('board') : styles.light]}>
      <View testID="art-content" onLayout={size(setContent)} style={[styles.content, scale !== 1 && { transform: [{ scale }] }]}>{children}</View>
    </View>
  )
}

/** One score box in the game's look: dark given box, or an empty dashed box with "?". 34x38, as in the mockup. */
export function DemoCell({ value }: { value?: number }) {
  const given = value !== undefined
  return (
    <View style={[styles.cell, given ? { backgroundColor: cellLooks.given.bg, borderColor: cellLooks.given.line } : styles.empty]}>
      <Txt variant="cell" color={given ? cellLooks.given.ink : color.faintSoft} maxFontSizeMultiplier={1.3} style={styles.cellText}>{given ? value : '?'}</Txt>
    </View>
  )
}

/** Team code, two boxes and the other team code, centred. */
export function DemoFixture({ home, away, left, right, ink = color.ink }: { home: string; away: string; left: React.ReactNode; right: React.ReactNode; ink?: string }) {
  return (
    <View style={styles.fixture}>
      <Txt variant="cardTitle" weight={800} color={ink} maxFontSizeMultiplier={1.5} style={styles.code}>{home}</Txt>
      {left}
      <Txt variant="cardTitle" weight={800} color={ink} maxFontSizeMultiplier={1.5}>–</Txt>
      {right}
      <Txt variant="cardTitle" weight={800} color={ink} maxFontSizeMultiplier={1.5} style={[styles.code, styles.right]}>{away}</Txt>
    </View>
  )
}

const corners = { ANT: [60, 45], BAY: [180, 45], CEL: [60, 175], DOV: [180, 175] } as const
const pairs = [['ANT', 'BAY'], ['ANT', 'CEL'], ['ANT', 'DOV'], ['BAY', 'DOV'], ['BAY', 'CEL'], ['CEL', 'DOV']] as const

function MatchLine({ index, from, to, shown, motion }: { index: number; from: readonly [number, number]; to: readonly [number, number]; shown: boolean; motion: Motion }) {
  const style = useFirstView(shown, motion, 120 + index * 140)
  return (
    <Animated.View style={[StyleSheet.absoluteFill, style]} pointerEvents="none">
      <Svg width={240} height={220} viewBox="0 0 240 220"><Line x1={from[0]} y1={from[1]} x2={to[0]} y2={to[1]} stroke={color.boardLabel} strokeWidth={3} strokeDasharray="6 6" /></Svg>
    </Animated.View>
  )
}

/** Card 1: four badges, joined by six dashed lines that appear one after another on first view. */
export function MatchesArt({ shown, motion }: { shown: boolean; motion: Motion }) {
  return (
    <ArtPanel tone="board" label="Four teams, ANT, BAY, CEL and DOV. Each team is joined to the other three: six matches.">
      <View style={styles.matches}>
        {pairs.map(([a, b], index) => <MatchLine key={`${a}-${b}`} index={index} from={corners[a]} to={corners[b]} shown={shown} motion={motion} />)}
        {demoTeams.map(team => (
          <View key={team} style={[styles.badge, { left: corners[team][0] - 29, top: corners[team][1] - 29 }]}>
            <Txt variant="cardTitle" weight={800} color={color.forest} maxFontSizeMultiplier={1.2}>{team}</Txt>
          </View>
        ))}
      </View>
    </ArtPanel>
  )
}

export const columns = ['W', 'D', 'L', 'GF', 'GA'] as const
export const rowLabel = (row: typeof demoTable[number]) => `${row.team}: won ${row.W}, drew ${row.D}, lost ${row.L}, scored ${row.GF}, let in ${row.GA}`

function TableRow({ row, index, shown, motion }: { row: typeof demoTable[number]; index: number; shown: boolean; motion: Motion }) {
  const style = useFirstView(shown, motion, 100 + index * 120, 6)
  return (
    <Animated.View style={[styles.tr, index === 0 && styles.trOn, style]}>
      <Txt variant="body" weight={800} style={styles.teamCell} maxFontSizeMultiplier={1.6}>{row.team}</Txt>
      {columns.map(key => <Txt key={key} variant="body" weight={600} style={styles.numCell} maxFontSizeMultiplier={1.6}>{row[key]}</Txt>)}
    </Animated.View>
  )
}

/** Card 2: the final table (W D L GF GA only, never points); rows appear one by one on first view. */
export function TableArt({ shown, motion }: { shown: boolean; motion: Motion }) {
  return (
    <ArtPanel tone="board" label={`Final table. ${demoTable.map(rowLabel).join('. ')}. W won, D drew, L lost, GF scored, GA let in.`}>
      <View style={styles.table}>
        <View style={[styles.tr, styles.th]}>
          <Txt variant="label" weight={800} color={color.muted} style={styles.teamCell} maxFontSizeMultiplier={1.6}>Team</Txt>
          {columns.map(key => <Txt key={key} variant="label" weight={800} color={color.muted} style={styles.numCell} maxFontSizeMultiplier={1.6}>{key}</Txt>)}
        </View>
        {demoTable.map((row, index) => <TableRow key={row.team} row={row} index={index} shown={shown} motion={motion} />)}
      </View>
      <View style={styles.pill}><Txt variant="body" weight={800} color={color.forest} style={styles.pillText}>W won · D drew · L lost · GF scored · GA let in</Txt></View>
    </ArtPanel>
  )
}

/** Card 3: one given fixture and the three empty ones, in the game's box look. */
export function FixturesArt() {
  const given = demoFixtures[0], empty = demoFixtures.filter(fixture => !fixture.given)
  return (
    <ArtPanel tone="light" label={`${given.home} ${given.given![0]}, ${given.away} ${given.given![1]}: a given score. ${empty.map(f => `${f.home} against ${f.away}`).join(', ')}: empty boxes to fill.`}>
      <View style={styles.fixtures}>
        <DemoFixture home={given.home} away={given.away} left={<DemoCell value={given.given![0]} />} right={<DemoCell value={given.given![1]} />} />
        {empty.map(fixture => <DemoFixture key={fixture.id} home={fixture.home} away={fixture.away} left={<DemoCell />} right={<DemoCell />} />)}
      </View>
    </ArtPanel>
  )
}

const tools: { icon: IconName; label: string; lime?: boolean }[] = [{ icon: 'notes', label: 'Notes' }, { icon: 'hint', label: 'Hint' }, { icon: 'check', label: 'Check', lime: true }]

/** Card 5: the three tools, drawn with the kit icons. */
export function ToolsArt() {
  return (
    <ArtPanel tone="board" label="Your tools: Notes, Hint and Check. Not sure? Note 2 or 3 in a box.">
      <View style={styles.tools}>
        {tools.map(tool => (
          <View key={tool.label} style={[styles.tool, tool.lime && styles.toolLime]}>
            <Icon name={tool.icon} size={22} color={color.forest} />
            <Txt variant="label" weight={800} color={color.forest} maxFontSizeMultiplier={1.4}>{tool.label}</Txt>
          </View>
        ))}
      </View>
      <View style={styles.pill}><Txt variant="body" weight={800} color={color.forest} style={styles.pillText}>Not sure? Note 2 or 3 in a box.</Txt></View>
    </ArtPanel>
  )
}

const styles = StyleSheet.create({
  // Grows into the card's spare height up to a phone-sized panel; on tablets the page centres the rest.
  art: { flexGrow: 1, minHeight: 250, maxHeight: 520, borderRadius: 22, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', padding: ART_PADDING },
  content: { alignItems: 'center', gap: space(3), maxWidth: '100%' },
  light: { backgroundColor: color.activeSoft },
  cell: { width: 34, height: 38, borderRadius: 10, borderWidth: 1.5, borderBottomWidth: 4, alignItems: 'center', justifyContent: 'center' },
  empty: { backgroundColor: color.activeSoft, borderColor: color.boardLabel, borderStyle: 'dashed', borderWidth: 2, borderBottomWidth: 4 },
  cellText: { fontSize: 18 },
  fixture: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space(1.5) },
  code: { minWidth: 34 },
  right: { textAlign: 'right' },
  fixtures: { gap: space(2.5) },
  matches: { width: 240, height: 220 },
  badge: { position: 'absolute', width: 58, height: 58, borderRadius: 18, backgroundColor: color.lime, alignItems: 'center', justifyContent: 'center', boxShadow: `0 3px 0 ${color.limeEdge}` },
  table: { backgroundColor: color.activeSoft, borderRadius: 14, paddingVertical: space(1.5), paddingHorizontal: space(2.5), width: '100%', maxWidth: 280 },
  tr: { flexDirection: 'row', alignItems: 'center', minHeight: 28, borderRadius: 8, paddingHorizontal: space(1) },
  trOn: { backgroundColor: color.lime },
  th: { minHeight: 20 },
  teamCell: { flex: 1.4 },
  numCell: { flex: 1, textAlign: 'center', fontVariant: ['tabular-nums'] },
  pill: { alignSelf: 'stretch', paddingVertical: space(1.5), paddingHorizontal: space(2.5), borderRadius: 999, backgroundColor: color.card, alignItems: 'center' },
  pillText: { textAlign: 'center' },
  tools: { flexDirection: 'row', gap: space(2) },
  tool: { minWidth: 62, minHeight: 62, padding: space(1.5), borderRadius: 16, backgroundColor: color.card, alignItems: 'center', justifyContent: 'center', gap: space(1), boxShadow: `0 2px 0 ${color.mintEdgeSoft}` },
  toolLime: { backgroundColor: color.lime, boxShadow: `0 2px 0 ${color.limeEdge}` },
})

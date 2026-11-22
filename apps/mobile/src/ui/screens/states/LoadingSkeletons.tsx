import React from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { Card, IconButton, Skeleton, Txt, gradientBg } from '../../kit/index.ts'
import { color, radius, space } from '../../theme/tokens.ts'
import { useTopInset } from '../../topInset.tsx'

/** One announcement for the whole placeholder; the blocks themselves are hidden from screen readers. */
function Announced({ label, testID, children }: { label: string; testID?: string; children: React.ReactNode }) {
  return <View testID={testID} accessible accessibilityLabel={label} accessibilityLiveRegion="polite" style={styles.fill}>{children}</View>
}

/** The Game screen's own shape (spec 8.9): header, dark scoreboard block with table rows, then fixture rows. */
export function GameSkeleton({ title, onBack }: { title: string; onBack: () => void }) {
  const top = useTopInset()
  return (
    <View testID="game-skeleton" style={styles.screen}>
      <View style={[styles.header, { paddingTop: top + space(2) }]}>
        <IconButton icon="back" label="Back" onPress={onBack} />
        <Txt variant="title" accessibilityRole="header">{title}</Txt>
      </View>
      <Announced label="Loading your puzzle">
        <ScrollView scrollEnabled={false} contentContainerStyle={styles.content}>
          <View style={styles.board}>
            <View style={[styles.boardTop, gradientBg('board')]} />
            <View style={styles.rows}>{Array.from({ length: 5 }, (_, i) => <Skeleton key={i} width="100%" height={16} radius={6} />)}</View>
          </View>
          <Txt variant="label" color={color.muted} style={styles.label} importantForAccessibility="no">Fixtures</Txt>
          <Card style={styles.fixtures}>
            {Array.from({ length: 4 }, (_, i) => (
              <View key={i} style={styles.fixture}>
                <Skeleton width="28%" height={14} radius={6} />
                <View style={styles.cells}><Skeleton width={40} height={46} radius={radius.cell} /><Skeleton width={40} height={46} radius={radius.cell} /></View>
                <Skeleton width="28%" height={14} radius={6} />
              </View>
            ))}
          </Card>
        </ScrollView>
      </Announced>
    </View>
  )
}

/** Home content while the daily and the catalog load. Home keeps its own header above this. */
export function HomeSkeleton() {
  return (
    <Announced label="Loading your home screen" testID="home-skeleton">
      <View style={styles.content}>
        <View style={[styles.daily, gradientBg('board')]} />
        <Skeleton width={80} height={10} radius={5} />
        <Card style={styles.packs}>
          {Array.from({ length: 5 }, (_, i) => (
            <View key={i} style={styles.pack}>
              <Skeleton width={46} height={50} radius={13} />
              <View style={styles.packText}><Skeleton width="40%" height={14} radius={6} /><Skeleton width="100%" height={8} radius={4} /></View>
              <Skeleton width={36} height={12} radius={6} />
            </View>
          ))}
        </Card>
      </View>
    </Announced>
  )
}

/** Pack level grid while the catalog loads. */
export function LevelGridSkeleton() {
  return (
    <Announced label="Loading levels" testID="levels-skeleton">
      <View style={styles.levels}>{Array.from({ length: 30 }, (_, i) => <Skeleton key={i} width="17%" height={52} radius={radius.tile} />)}</View>
    </Announced>
  )
}

/** Stats content while the numbers load: the dark strip and the grouped rows. */
export function StatsSkeleton() {
  return (
    <Announced label="Loading your stats" testID="stats-skeleton">
      <View style={styles.content}>
        <View style={[styles.strip, gradientBg('board')]} />
        <Skeleton width={96} height={10} radius={5} />
        <Card style={styles.group}>{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} width="100%" height={16} radius={6} />)}</Card>
        <Skeleton width={72} height={10} radius={5} />
        <Card style={styles.group}><Skeleton width="100%" height={12} radius={6} /><Skeleton width="60%" height={14} radius={6} /></Card>
        <Skeleton width={48} height={10} radius={5} />
        <Card style={styles.group}>{Array.from({ length: 3 }, (_, i) => <Skeleton key={i} width="100%" height={16} radius={6} />)}</Card>
      </View>
    </Announced>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  screen: { flex: 1, backgroundColor: color.paper },
  header: { flexDirection: 'row', alignItems: 'center', gap: space(3), paddingHorizontal: space(3), paddingBottom: space(2) },
  content: { paddingHorizontal: space(3), paddingBottom: space(6), gap: space(3), width: '100%', maxWidth: 560, alignSelf: 'center' },
  board: { borderRadius: radius.card, overflow: 'hidden', backgroundColor: color.card },
  boardTop: { height: 52 },
  rows: { padding: space(3), gap: space(2.5) },
  label: { paddingHorizontal: space(1) },
  fixtures: { gap: space(3.5), paddingVertical: space(3) },
  fixture: { flexDirection: 'row', alignItems: 'center', gap: space(2.5) },
  cells: { flex: 1, flexDirection: 'row', justifyContent: 'center', gap: 6 },
  daily: { height: 112, borderRadius: radius.card + 2 },
  packs: { padding: 0, overflow: 'hidden' },
  pack: { flexDirection: 'row', alignItems: 'center', gap: space(3), padding: space(3), minHeight: 72 },
  packText: { flex: 1, gap: 10 },
  levels: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
  strip: { height: 64, borderRadius: radius.card },
  group: { gap: space(3), padding: space(3.5) },
})

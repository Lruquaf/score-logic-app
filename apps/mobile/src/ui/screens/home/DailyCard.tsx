import React from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { Button, Icon, Skeleton, Txt, gradientBg } from '../../kit/index.ts'
import { duration } from '../../../core/player.ts'
import { dailyOutcome, dayLabel } from '../../../core/game-view.ts'
import type { PuzzleData } from '../../../core/types.ts'
import { color, radius, space } from '../../theme/tokens.ts'
import { focusRingStyle, useFocusRing } from '../../kit/focusRing.ts'

type Props = {
  daily: PuzzleData | null
  /** Beside a Continue card (compact column) or alone (wide strip). */
  wide: boolean
  onPlay: () => void
  onOpenSolved: () => void
}

const cap = (value: string) => `${value.charAt(0)}${value.slice(1).toLowerCase()}`

/** Today's daily on the dark scoreboard surface. Preview only: nothing starts until Play. */
export function DailyCard({ daily, wide, onPlay, onOpenSolved }: Props) {
  const ring = useFocusRing()
  const puzzle = daily?.puzzle
  const outcome = daily ? dailyOutcome(daily.progress) : 'open'
  const time = daily?.progress?.currentAttempt?.elapsedTimeSec ?? daily?.progress?.timeTakenSec ?? null
  const official = daily?.progress?.timeTakenSec ?? time
  const heading = <Txt variant="label" color={color.boardLabel}>{puzzle ? `Today · ${dayLabel(puzzle.dailyDate)}` : 'Today'}</Txt>
  const detail = puzzle
    ? <View style={styles.detail}>
        <Txt variant="body" color="#CFE6C4">{outcome === 'revealed' ? 'Answer revealed' : cap(puzzle.effectiveDifficulty)}</Txt>
        <Txt variant="body" weight={700} color={color.lime}>{`${puzzle.matches.length} matches`}</Txt>
      </View>
    : <Skeleton width={72} height={12} radius={6} />
  const result = (
    <View style={styles.result}>
      <View style={styles.tick}><Icon name="check" size={16} color={color.boardBottom} /></View>
      <Txt variant="stat" color={color.lime} style={styles.time}>{duration(official)}</Txt>
    </View>
  )
  const body = wide
    ? (
      <View style={styles.wideRow}>
        <View style={styles.flex}>
          {heading}
          <Txt variant="cardTitle" weight={800} color={color.card} style={styles.title}>Daily puzzle</Txt>
          {detail}
        </View>
        {outcome === 'solved' ? result : <View style={styles.wideButton}><Button title={outcome === 'revealed' ? 'Review' : 'Play'} variant="lime" icon="play" onPress={onPlay} /></View>}
      </View>
    )
    : (
      <>
        {heading}
        <Txt variant="cardTitle" weight={800} color={color.card} style={[styles.title, styles.tall]}>{'Daily\npuzzle'}</Txt>
        {detail}
        <View style={styles.action}>
          {outcome === 'solved' ? result : <Button title={outcome === 'revealed' ? 'Review' : 'Play'} variant="lime" icon="play" onPress={onPlay} />}
        </View>
      </>
    )
  const surface = [styles.card, wide ? styles.wide : styles.compact, gradientBg('board')]
  if (outcome === 'solved') {
    return (
      <Pressable testID="daily-card" accessibilityRole="button" accessibilityLabel={`Daily puzzle solved in ${duration(official)}. View result`} onPress={onOpenSolved} onFocus={ring.onFocus} onBlur={ring.onBlur} style={[surface, styles.hit, ring.visible && focusRingStyle(radius.card + 2)]}>{body}</Pressable>
    )
  }
  return <View testID="daily-card" style={surface}>{body}</View>
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.card + 2, padding: space(3), boxShadow: '0 8px 18px rgba(23,75,54,0.28)' },
  compact: { flex: 1, gap: space(2), minHeight: 176 },
  wide: { gap: space(2) },
  hit: { minHeight: 48 },
  flex: { flex: 1, gap: 2 },
  detail: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space(2), rowGap: 2 },
  wideRow: { flexDirection: 'row', alignItems: 'center', gap: space(3) },
  wideButton: { minWidth: 112 },
  title: { fontSize: 17, lineHeight: 20 },
  tall: { lineHeight: 20 },
  action: { marginTop: 'auto' },
  result: { flexDirection: 'row', alignItems: 'center', gap: space(2), minHeight: 48 },
  tick: { width: 24, height: 24, borderRadius: 12, backgroundColor: color.lime, alignItems: 'center', justifyContent: 'center' },
  time: { fontVariant: ['tabular-nums'] },
})

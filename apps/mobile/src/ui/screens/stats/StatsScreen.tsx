import React, { useSyncExternalStore } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { userProgressResponseSchema, userStatsDataSchema } from '@scorelogic/contracts'
import { Button, Card, PressRow, Ring, ScoreboardStrip, Txt } from '../../kit/index.ts'
import { duration } from '../../../core/player.ts'
import type { Services } from '../../services.ts'
import { color, space } from '../../theme/tokens.ts'
import { usePlayerResource } from '../../usePlayerResource.ts'
import { ScreenHeader } from '../ScreenHeader.tsx'
import { StatsSkeleton } from '../states/LoadingSkeletons.tsx'
import { SectionError } from '../states/SectionError.tsx'

type Entry = NonNullable<ReturnType<typeof userProgressResponseSchema.shape.data.parse>['progress']>['entries'][number]

const leaf = '#9DCB8A'
const played = (seconds: number) => {
  const hours = Math.floor(seconds / 3600), minutes = Math.floor((seconds % 3600) / 60)
  return hours ? `${hours}h ${String(minutes).padStart(2, '0')}m` : `${minutes}m`
}
const entryName = (entry: Entry) => entry.puzzle.mode === 'daily' ? `daily ${entry.puzzle.dailyDate}` : `${entry.puzzle.campaignPack?.toLowerCase()} level ${entry.puzzle.campaignLevel}`
const entryTitle = (entry: Entry) => entry.puzzle.mode === 'daily' ? `Daily · ${entry.puzzle.dailyDate}` : `${entry.puzzle.campaignPack?.charAt(0)}${entry.puzzle.campaignPack?.slice(1).toLowerCase()} · Level ${entry.puzzle.campaignLevel}`

function Row({ label, value, hint, first }: { label: string; value: string; hint?: string; first?: boolean }) {
  return (
    <View accessible accessibilityLabel={`${label}, ${value}`} accessibilityHint={hint} style={[styles.row, !first && styles.divider]}>
      <View style={styles.flex}>
        <Txt variant="body" importantForAccessibility="no">{label}</Txt>
        {hint ? <Txt variant="body" color={color.faint} style={styles.small} importantForAccessibility="no">{hint}</Txt> : null}
      </View>
      <Txt variant="cardTitle" weight={800} style={styles.num} importantForAccessibility="no">{value}</Txt>
    </View>
  )
}

/** Stats (spec 8.7): dark strip, then HOW YOU SOLVE, DIFFICULTY, TIME and the latest six records. */
export function StatsScreen({ services, onBack, onGame }: { services: Services; onBack: () => void; onGame: (target: string) => void }) {
  const stats = usePlayerResource(services, '/user/stats', userStatsDataSchema)
  const history = usePlayerResource(services, '/user/progress?limit=6', userProgressResponseSchema.shape.data)
  const identity = useSyncExternalStore(services.runtime.subscribe, services.runtime.getSnapshot).identity
  const value = stats.data?.stats ?? null
  const entries = history.data?.progress?.entries.slice(0, 6) ?? []
  const subtitle = identity?.isAnonymous === false ? identity.email ?? 'Account' : 'Guest · this device'
  const sum = value ? value.solvedEasy + value.solvedMedium + value.solvedHard : 0
  const share = (count: number) => (sum ? `${(count / sum) * 100}%` : '0%') as `${number}%`
  const rate = value && value.totalAttempts > 0 ? value.successfulAttempts / value.totalAttempts : 0

  return (
    <View testID="stats-screen" style={styles.screen}>
      <ScreenHeader title="Your record" subtitle={subtitle} onBack={onBack} />
      <ScrollView contentContainerStyle={styles.content}>
        {!stats.data && stats.loading && !stats.error ? <StatsSkeleton /> : null}
        {!stats.data && stats.error ? (
          <View style={styles.gap}>
            <Txt variant="body" color={color.muted} accessibilityRole="alert">Your stats could not be loaded. Check your connection and try again.</Txt>
            <Button title="Try again" variant="light" onPress={() => { stats.refresh(); history.refresh() }} />
          </View>
        ) : null}
        {stats.data && !value ? (
          <View style={styles.empty}>
            <Txt variant="cardTitle" style={styles.center}>You have not played yet. Your record builds as you solve puzzles.</Txt>
            <Button title="Play today's puzzle" variant="primary" onPress={() => onGame('daily')} />
          </View>
        ) : null}
        {value ? (
          <>
            <ScoreboardStrip tone="board" items={[
              { label: 'Streak', value: String(value.currentStreak) },
              { label: 'Solved', value: String(value.totalSolved) },
              { label: 'Best', value: duration(value.bestDurationSec) },
            ]} />
            <Txt variant="label" color={color.muted} style={styles.label}>How you solve</Txt>
            <Card style={styles.group}>
              <View style={styles.row}>
                <Ring value={rate} label={value.totalAttempts > 0 ? `${Math.round(rate * 100)}%` : '—'} description={value.totalAttempts > 0 ? undefined : 'Success rate, no attempts yet'} />
                <View style={styles.flex}>
                  <Txt variant="body">Success rate</Txt>
                  <Txt variant="body" color={color.faint} style={styles.small}>{value.totalAttempts > 0 ? `${value.successfulAttempts} of ${value.totalAttempts} attempts` : 'No attempts yet'}</Txt>
                </View>
              </View>
              <Row label="First try" value={String(value.firstTrySolves)} />
              <Row label="Perfect" hint="no hints, no reveal" value={String(value.perfectSolves)} />
              <Row label="With hints" value={String(value.assistedSolves)} />
              <Row label="Answer revealed" value={String(value.answerReveals)} />
            </Card>
            <Txt variant="label" color={color.muted} style={styles.label}>Difficulty</Txt>
            <Card style={styles.diffCard}>
              <View accessible accessibilityLabel={`Solved by difficulty: Easy ${value.solvedEasy}, Medium ${value.solvedMedium}, Hard ${value.solvedHard}`}>
                <View style={styles.bar} importantForAccessibility="no-hide-descendants">
                  <View style={{ width: share(value.solvedEasy), backgroundColor: leaf }} />
                  <View style={{ width: share(value.solvedMedium), backgroundColor: color.field }} />
                  <View style={{ width: share(value.solvedHard), backgroundColor: color.boardBottom }} />
                </View>
                <View style={styles.legend} importantForAccessibility="no-hide-descendants">
                  {([['Easy', value.solvedEasy], ['Medium', value.solvedMedium], ['Hard', value.solvedHard]] as const).map(([name, count]) => (
                    <Txt key={name} variant="body" color={color.muted}>{name} <Txt variant="body" weight={800} style={styles.num}>{count}</Txt></Txt>
                  ))}
                </View>
              </View>
            </Card>
            <Txt variant="label" color={color.muted} style={styles.label}>Time</Txt>
            <Card style={styles.group}>
              <Row first label="Average" value={duration(value.avgTimeSec)} />
              <Row label="Total played" value={played(value.totalTimeSec)} />
              <Row label="Best streak" value={`${value.bestStreak} ${value.bestStreak === 1 ? 'day' : 'days'}`} />
            </Card>
          </>
        ) : null}
        {value && history.data ? <Txt variant="label" color={color.muted} style={styles.label}>Recent</Txt> : null}
        {value && entries.length ? (
          <Card style={styles.group}>
            {entries.map((entry, index) => (
              <PressRow key={entry.puzzleId} label={`Open ${entryName(entry)} puzzle`} onPress={() => onGame(entry.puzzleId)} style={[styles.record, index > 0 && styles.divider]}>
                <Txt variant="cardTitle" importantForAccessibility="no">{entryTitle(entry)}</Txt>
                <Txt variant="body" color={color.muted} importantForAccessibility="no">{entry.status.toLowerCase().replaceAll('_', ' ')} · {entry.attempts} attempts · {entry.hintsUsed} hints</Txt>
                <Txt variant="body" color={color.muted} importantForAccessibility="no">Official saved time: {duration(entry.timeTakenSec)}{entry.answerRevealed ? ' · answer revealed on latest activity' : ''}</Txt>
              </PressRow>
            ))}
          </Card>
        ) : value && history.data ? <Txt variant="body" color={color.muted}>No puzzles yet. Play a daily or a campaign level to begin.</Txt> : null}
        {value && history.error && !history.data ? (
          <>
            <Txt variant="label" color={color.muted} style={styles.label}>Recent</Txt>
            <SectionError message="Recent puzzles did not load." hint="Check your connection." onRetry={history.refresh} />
          </>
        ) : null}
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.paper },
  content: { paddingHorizontal: space(3), paddingBottom: space(8), gap: space(2), width: '100%', maxWidth: 560, alignSelf: 'center' },
  gap: { gap: space(3) },
  empty: { gap: space(4), paddingVertical: space(8) },
  center: { textAlign: 'center' },
  flex: { flex: 1 },
  label: { paddingHorizontal: space(1), marginTop: space(2) },
  group: { padding: 0, overflow: 'hidden' },
  diffCard: { paddingVertical: space(3) },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space(3), paddingHorizontal: space(3.5), paddingVertical: space(2.5), minHeight: 44 },
  divider: { borderTopWidth: 1, borderTopColor: color.cardLine },
  small: { fontSize: 11 },
  num: { fontVariant: ['tabular-nums'] },
  bar: { flexDirection: 'row', height: 12, borderRadius: 8, overflow: 'hidden', backgroundColor: color.mint },
  legend: { flexDirection: 'row', gap: space(3), marginTop: space(2) },
  record: { paddingHorizontal: space(3.5), paddingVertical: space(3), gap: 2, minHeight: 48 },
})

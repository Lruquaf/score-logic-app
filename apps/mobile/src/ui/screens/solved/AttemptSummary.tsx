import React from 'react'
import { StyleSheet, View } from 'react-native'
import { Txt } from '../../kit/index.ts'
import { formatDuration } from '../../../core/puzzle.ts'
import type { Progress } from '../../../core/types.ts'
import { color, radius, shadow, space } from '../../theme/tokens.ts'

type Attempt = NonNullable<Progress['currentAttempt']>

/** PERFECT: solved with no hints and no revealed answer. */
export function isPerfect(progress: Progress | null) {
  const attempt = progress?.currentAttempt
  return Boolean(attempt && attempt.status === 'SOLVED' && attempt.hintsUsed === 0 && !progress.answerRevealed)
}

/** NEW BEST: the attempt on screen is the best solved attempt the server reports. */
export function isNewBest(progress: Progress | null) {
  const attempt = progress?.currentAttempt
  return Boolean(attempt && progress.bestAttempt && progress.bestAttempt.id === attempt.id)
}

const hints = (count: number) => `${count} ${count === 1 ? 'hint' : 'hints'}`
const first = (attempt: Attempt) => attempt.status === 'SOLVED' ? formatDuration(attempt.elapsedTimeSec) : `${attempt.status === 'ACTIVE' ? 'in progress' : attempt.status.toLowerCase()} · ${formatDuration(attempt.elapsedTimeSec)}`

/** Current, official, first and best results side by side; none replaces another. */
export function AttemptSummary({ progress }: { progress: Progress | null }) {
  const attempt = progress?.currentAttempt
  if (!progress || !attempt) return null
  const rows: { label: string; value: string }[] = [{ label: attempt.kind === 'REPLAY' ? 'Replay attempt' : 'This attempt', value: formatDuration(attempt.elapsedTimeSec) }]
  if (progress.timeTakenSec !== null) rows.push({ label: 'Official result', value: formatDuration(progress.timeTakenSec) })
  if (progress.firstAttempt) rows.push({ label: 'First attempt', value: first(progress.firstAttempt) })
  if (progress.bestAttempt) rows.push({ label: 'Best solved attempt', value: `${formatDuration(progress.bestAttempt.elapsedTimeSec)} · ${hints(progress.bestAttempt.hintsUsed)}` })
  return (
    <View testID="attempt-summary" style={styles.card}>
      {rows.map((row, index) => (
        <View key={row.label} accessible accessibilityLabel={`${row.label} ${row.value}`} style={[styles.row, index > 0 && styles.divider]}>
          <Txt variant="body" importantForAccessibility="no">{row.label}</Txt>
          <Txt variant="body" weight={800} importantForAccessibility="no" style={styles.value}>{row.value}</Txt>
        </View>
      ))}
      {attempt.kind === 'REPLAY' ? <Txt variant="body" color={color.muted} style={styles.note}>Your saved completion and unlocked levels stay protected.</Txt> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  card: { backgroundColor: color.card, borderRadius: radius.card, boxShadow: shadow.card, overflow: 'hidden' },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: space(3), paddingVertical: space(2.5), paddingHorizontal: space(3.5) },
  divider: { borderTopWidth: 1, borderTopColor: color.cardLine },
  value: { fontVariant: ['tabular-nums'] },
  note: { paddingHorizontal: space(3.5), paddingBottom: space(3) },
})

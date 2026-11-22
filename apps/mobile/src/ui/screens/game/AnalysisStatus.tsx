import React from 'react'
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native'
import { Txt } from '../../kit/index.ts'
import type { boardVerdict } from '../../../core/game-view.ts'
import { color, space } from '../../theme/tokens.ts'
import { focusRingStyle, useFocusRing } from '../../kit/focusRing.ts'

type Verdict = NonNullable<ReturnType<typeof boardVerdict>>
const verdictCopy: Record<Verdict['status'], string> = {
  SAT: 'At least one complete solution remains.',
  UNSAT: 'No completion can keep all of these entries unchanged.',
  UNKNOWN: 'The analysis is inconclusive. Your entries have not been marked wrong.',
}

/**
 * Analyze mode status line (spec §8.6): a spinner while a refresh runs, the pause reason, "Check board" and "Done".
 * Satisfiability appears only for the board that was checked; the parent hides it on the next score change.
 */
export function AnalysisStatus({ mode, analyzing, paused, verdict, onCheck, onDone }: {
  mode: 'GUIDED' | 'ASSISTED'; analyzing: boolean; paused: 'rate' | 'offline' | null; verdict: Verdict | null; onCheck: () => void; onDone: () => void
}) {
  const text = paused === 'offline' ? 'Offline · analysis paused' : paused === 'rate' ? 'Analysis paused for a moment' : mode === 'GUIDED' ? 'Guided analysis' : 'Assisted analysis'
  return (
    <View testID="analysis-status" style={styles.wrap}>
      <View style={styles.line}>
        <View style={styles.state} accessible accessibilityLiveRegion="polite" accessibilityLabel={analyzing ? `${text}. Updating analysis` : text}>
          <Txt variant="body" weight={700} color={color.forest} numberOfLines={2} maxFontSizeMultiplier={1.3} style={styles.text}>{text}</Txt>
          {analyzing ? <ActivityIndicator testID="analysis-spinner" size="small" color={color.forest} /> : null}
        </View>
        <Action title="Check board" onPress={onCheck} />
        <Action title="Done" primary onPress={onDone} />
      </View>
      {verdict ? (
        <View testID="analysis-verdict" style={styles.verdict} accessibilityLiveRegion="polite">
          <Txt variant="body" weight={700} color={verdict.status === 'UNSAT' ? color.danger : color.forest} accessibilityRole="alert">{verdictCopy[verdict.status]}</Txt>
          {verdict.issues.map((issue, index) => <Txt key={index} variant="body" color={color.muted}>{issue}</Txt>)}
        </View>
      ) : null}
    </View>
  )
}

function Action({ title, primary, onPress }: { title: string; primary?: boolean; onPress: () => void }) {
  const ring = useFocusRing()
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={onPress} onFocus={ring.onFocus} onBlur={ring.onBlur} hitSlop={8}
      style={({ pressed }) => [styles.action, primary ? styles.primary : styles.light, pressed && styles.pressed, ring.visible && focusRingStyle(10)]}>
      <Txt variant="body" weight={800} color={primary ? color.card : color.forest} maxFontSizeMultiplier={1.3}>{title}</Txt>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: color.mint },
  line: { flexDirection: 'row', alignItems: 'center', gap: space(2), paddingHorizontal: space(3), paddingVertical: space(1.5) },
  state: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space(2) },
  text: { flexShrink: 1 },
  action: { minHeight: 32, paddingHorizontal: space(3), borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  light: { backgroundColor: color.card, borderWidth: 1.5, borderColor: color.mintEdge },
  primary: { backgroundColor: color.forest },
  pressed: { opacity: 0.8 },
  verdict: { gap: 2, paddingHorizontal: space(3), paddingBottom: space(2) },
})

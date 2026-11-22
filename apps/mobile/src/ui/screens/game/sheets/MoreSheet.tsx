import React from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { analyzeModeFor } from '@scorelogic/contracts'
import { Icon, Sheet, Txt, type IconName } from '../../../kit/index.ts'
import type { Puzzle } from '../../../../core/types.ts'
import { color, radius, space } from '../../../theme/tokens.ts'
import { focusRingStyle, useFocusRing } from '../../../kit/focusRing.ts'

export type MoreReasons = { reveal: string | null; replay: string | null; analyze: string | null }

/**
 * Spec §8.4 More sheet: Analyze (only where `analyzeModeFor` allows it), Reveal answer, Start new attempt.
 * A blocked row is disabled and shows why in place of its caption.
 */
export function MoreSheet({ visible, puzzle, reasons, analyzing = false, onReveal, onReplay, onAnalyze, onClose, returnFocus }: {
  visible: boolean; puzzle: Puzzle; reasons: MoreReasons; analyzing?: boolean; onReveal: () => void; onReplay: () => void; onAnalyze?: () => void; onClose: () => void
  returnFocus?: React.RefObject<React.ComponentRef<typeof View> | null>
}) {
  const analyze = analyzeModeFor(puzzle) !== null
  return (
    <Sheet testID="more-sheet" visible={visible} title="More" onClose={onClose} returnFocus={returnFocus}>
      {analyze && (analyzing
        ? <Row icon="analyze" title="Close analysis" caption="Back to the Final Table" reason={null} onPress={onAnalyze ?? (() => undefined)} />
        : <Row icon="analyze" title="Analyze board" caption="Beginner 1–15 only" reason={reasons.analyze ?? (onAnalyze ? null : 'Not available yet')} onPress={onAnalyze ?? (() => undefined)} />)}
      <Row icon="reveal" title="Reveal answer" caption="Ends this attempt, no unlock" reason={reasons.reveal} tone="danger" onPress={onReveal} />
      <Row icon="restart" title="Start new attempt" caption="Your first result is kept" reason={reasons.replay} onPress={onReplay} />
    </Sheet>
  )
}

function Row({ icon, title, caption, reason, tone, onPress }: { icon: IconName; title: string; caption: string; reason: string | null; tone?: 'danger'; onPress: () => void }) {
  const disabled = reason !== null
  const ring = useFocusRing(disabled)
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityHint={reason ?? caption} accessibilityState={{ disabled }}
      disabled={disabled} onPress={onPress} onFocus={ring.onFocus} onBlur={ring.onBlur} style={({ pressed }) => [styles.row, pressed && styles.pressed, ring.visible && focusRingStyle(radius.key)]}>
      <View style={[styles.icon, tone === 'danger' && styles.dangerIcon, disabled && styles.dim]}>
        <Icon name={icon} size={20} color={tone === 'danger' ? color.danger : color.forest} />
      </View>
      <View style={styles.text}>
        <Txt variant="cardTitle" color={disabled ? color.muted : color.ink}>{title}</Txt>
        <Txt variant="body" color={color.muted}>{reason ?? caption}</Txt>
      </View>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space(3), minHeight: 56, paddingVertical: space(3), paddingHorizontal: space(1), borderTopWidth: 1, borderTopColor: color.cardLine },
  pressed: { backgroundColor: color.activeSoft },
  icon: { width: 38, height: 38, borderRadius: radius.key, backgroundColor: color.mint, alignItems: 'center', justifyContent: 'center' },
  dangerIcon: { backgroundColor: color.dangerSoft },
  dim: { opacity: 0.5 },
  text: { flex: 1, gap: 2 },
})

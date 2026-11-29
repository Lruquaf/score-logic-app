import React, { useEffect, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Icon, Press3D, Txt, type IconName, type PressVariant } from '../../kit/index.ts'
import { variantColors } from '../../kit/Press3D.tsx'
import { color, radius, space } from '../../theme/tokens.ts'
import { Keypad } from './Keypad.tsx'
import { TenPlusPicker } from './TenPlusPicker.tsx'

/**
 * Bottom dock: tools row (Notes, Erase, Hint, Check) above the keypad. Notes switches the keypad to pencil candidates.
 * Hint and Check are official actions: `officialBlock` disables both and is spoken as their hint.
 */
export function Dock({ inputEnabled, officialBlock, checking, notes, legacyNote, onToggleNotes, onErase, onClearNote, onDigit, onClear, onHint, onCheck, hintRef }: {
  inputEnabled: boolean; notes: boolean; legacyNote: boolean; onToggleNotes: () => void; onErase: () => void; onClearNote: () => void; officialBlock: string | null; checking: boolean; onDigit: (value: string) => void; onClear: () => void
  onHint: () => void; onCheck: () => void; hintRef?: React.Ref<React.ComponentRef<typeof View>>
}) {
  const insets = useSafeAreaInsets()
  const [picker, setPicker] = useState(false)
  useEffect(() => { if (!inputEnabled) setPicker(false) }, [inputEnabled])
  return (
    <View testID="game-dock" style={[styles.dock, { paddingBottom: Math.max(insets.bottom, space(3)) }]}>
      {notes && <Txt variant="label" color={color.field} maxFontSizeMultiplier={1.3} style={styles.mode}>NOTES ON · TAP NUMBERS TO MARK</Txt>}
      <View style={styles.tools}>
        <Tool icon="notes" label="Notes" variant="light" disabled={false} selected={notes} onPress={onToggleNotes} />
        <Tool icon="erase" label="Erase" variant="light" disabled={!inputEnabled} onPress={onErase} />
        <Tool icon="hint" label="Hint" variant="light" disabled={officialBlock !== null} hint={officialBlock ?? undefined} onPress={onHint} toolRef={hintRef} />
        <Tool icon="check" label="Check" variant="primary" disabled={officialBlock !== null || checking} hint={officialBlock ?? undefined} onPress={onCheck} />
      </View>
      {notes && legacyNote && inputEnabled && (
        <Press3D variant="light" onPress={onClearNote} accessibilityLabel="Clear note" accessibilityHint="Removes the free-text note on this score" style={[styles.clearNote, styles.lightEdge]}>
          <Txt variant="label" color={color.forest} maxFontSizeMultiplier={1.3}>Clear note</Txt>
        </Press3D>
      )}
      {picker && inputEnabled
        ? <TenPlusPicker onPick={value => { setPicker(false); onDigit(value) }} onClose={() => setPicker(false)} />
        : <Keypad disabled={!inputEnabled || (notes && legacyNote)} onDigit={onDigit} onTenPlus={() => setPicker(true)} onBackspace={onClear} />}
    </View>
  )
}

function Tool({ icon, label, variant, disabled, selected, hint, onPress, toolRef }: {
  icon: IconName; label: string; variant: PressVariant; disabled: boolean; selected?: boolean; hint?: string; onPress: () => void; toolRef?: React.Ref<React.ComponentRef<typeof View>>
}) {
  const ink = selected ? color.card : variant === 'light' ? color.forest : variantColors[variant].ink
  return (
    <View style={styles.slot}>
      <Press3D ref={toolRef} testID={`tool-${label.toLowerCase()}`} variant={variant} selected={selected} disabled={disabled} onPress={onPress} accessibilityLabel={label} accessibilityHint={hint} style={[styles.tool, variant === 'light' && styles.lightEdge]}>
        <Icon name={icon} size={18} color={ink} />
        <Txt variant="label" color={ink} maxFontSizeMultiplier={1.3} numberOfLines={1} style={styles.toolLabel}>{label}</Txt>
      </Press3D>
    </View>
  )
}

const styles = StyleSheet.create({
  dock: { backgroundColor: color.card, borderTopWidth: 1, borderTopColor: color.mintEdgeSoft, paddingTop: space(2), paddingHorizontal: 10, gap: space(2), boxShadow: '0 -6px 16px rgba(23,75,54,0.06)' },
  mode: { textAlign: 'center', letterSpacing: 0.4 },
  clearNote: { minHeight: 48, borderRadius: radius.key, borderBottomWidth: 2 },
  tools: { flexDirection: 'row', gap: 6 },
  slot: { flex: 1 },
  tool: { flexDirection: 'column', gap: 1, borderRadius: radius.key, borderBottomWidth: 2 },
  lightEdge: { borderBottomColor: color.mintEdgeSoft },
  toolLabel: { letterSpacing: 0.3 },
})

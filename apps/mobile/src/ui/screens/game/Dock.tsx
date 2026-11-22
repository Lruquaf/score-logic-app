import React, { useEffect, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Icon, Press3D, Txt, type IconName, type PressVariant } from '../../kit/index.ts'
import { variantColors } from '../../kit/Press3D.tsx'
import { color, radius, space } from '../../theme/tokens.ts'
import { Keypad } from './Keypad.tsx'
import { TenPlusPicker } from './TenPlusPicker.tsx'

/**
 * Bottom dock: tools row (Notes, Erase, Hint, Check) above the keypad.
 * Notes, Hint and Check are visible but wired in later tasks; until then they stay disabled.
 */
export function Dock({ inputEnabled, onDigit, onClear }: { inputEnabled: boolean; onDigit: (value: string) => void; onClear: () => void }) {
  const insets = useSafeAreaInsets()
  const [picker, setPicker] = useState(false)
  useEffect(() => { if (!inputEnabled) setPicker(false) }, [inputEnabled])
  return (
    <View testID="game-dock" style={[styles.dock, { paddingBottom: Math.max(insets.bottom, space(3)) }]}>
      <View style={styles.tools}>
        <Tool icon="notes" label="Notes" variant="light" disabled onPress={() => undefined} />
        <Tool icon="erase" label="Erase" variant="light" disabled={!inputEnabled} onPress={onClear} />
        <Tool icon="hint" label="Hint" variant="light" disabled onPress={() => undefined} />
        <Tool icon="check" label="Check" variant="primary" disabled onPress={() => undefined} />
      </View>
      {picker && inputEnabled
        ? <TenPlusPicker onPick={value => { setPicker(false); onDigit(value) }} onClose={() => setPicker(false)} />
        : <Keypad disabled={!inputEnabled} onDigit={onDigit} onTenPlus={() => setPicker(true)} onBackspace={onClear} />}
    </View>
  )
}

function Tool({ icon, label, variant, disabled, onPress }: { icon: IconName; label: string; variant: PressVariant; disabled: boolean; onPress: () => void }) {
  const ink = variant === 'light' ? color.forest : variantColors[variant].ink
  return (
    <View style={styles.slot}>
      <Press3D variant={variant} disabled={disabled} onPress={onPress} accessibilityLabel={label} style={[styles.tool, variant === 'light' && styles.lightEdge]}>
        <Icon name={icon} size={18} color={ink} />
        <Txt variant="label" color={ink} maxFontSizeMultiplier={1.3} numberOfLines={1} style={styles.toolLabel}>{label}</Txt>
      </Press3D>
    </View>
  )
}

const styles = StyleSheet.create({
  dock: { backgroundColor: color.card, borderTopWidth: 1, borderTopColor: color.mintEdgeSoft, paddingTop: space(2), paddingHorizontal: 10, gap: space(2), boxShadow: '0 -6px 16px rgba(23,75,54,0.06)' },
  tools: { flexDirection: 'row', gap: 6 },
  slot: { flex: 1 },
  tool: { flexDirection: 'column', gap: 1, borderRadius: radius.key, borderBottomWidth: 2 },
  lightEdge: { borderBottomColor: color.mintEdgeSoft },
  toolLabel: { letterSpacing: 0.3 },
})

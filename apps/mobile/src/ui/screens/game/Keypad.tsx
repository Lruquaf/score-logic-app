import React from 'react'
import { StyleSheet, View } from 'react-native'
import { Press3D, Txt } from '../../kit/index.ts'
import { color, radius, space } from '../../theme/tokens.ts'

/** Six-column pad: 0–9, then 10+ and backspace. Every key is disabled while no cell is active. */
export function Keypad({ disabled, onDigit, onTenPlus, onBackspace }: { disabled: boolean; onDigit: (value: string) => void; onTenPlus: () => void; onBackspace: () => void }) {
  const digit = (value: string) => <Key key={value} label={value} disabled={disabled} onPress={() => onDigit(value)}>{value}</Key>
  return (
    <View style={padStyles.pad}>
      <View style={padStyles.row}>{['0', '1', '2', '3', '4', '5'].map(digit)}</View>
      <View style={padStyles.row}>
        {['6', '7', '8', '9'].map(digit)}
        <Key label="10 or more" disabled={disabled} onPress={onTenPlus} small>10+</Key>
        <Key label="Clear score" disabled={disabled} onPress={onBackspace} small>⌫</Key>
      </View>
    </View>
  )
}

export function Key({ label, disabled, onPress, small, children }: { label: string; disabled: boolean; onPress: () => void; small?: boolean; children: string }) {
  return (
    <View style={padStyles.slot}>
      <Press3D variant="mint" disabled={disabled} onPress={onPress} accessibilityLabel={label} style={padStyles.key}>
        <Txt variant={small ? 'cardTitle' : 'cell'} weight={800} maxFontSizeMultiplier={1.3} style={small ? undefined : padStyles.digit} importantForAccessibility="no">{children}</Txt>
      </Press3D>
    </View>
  )
}

export const padStyles = StyleSheet.create({
  pad: { gap: 6 },
  row: { flexDirection: 'row', gap: 6 },
  slot: { flex: 1 },
  key: { borderRadius: radius.key, borderBottomWidth: 3, borderBottomColor: color.mintEdge, paddingHorizontal: space(1) },
  digit: { fontSize: 19 },
})

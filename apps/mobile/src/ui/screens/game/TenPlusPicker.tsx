import React from 'react'
import { View } from 'react-native'
import { Key, padStyles } from './Keypad.tsx'

// Scores are capped at 19 by the controller (setScore rejects 20 and above), so the picker stops at 19.
const values = Array.from({ length: 10 }, (_, i) => String(10 + i))

/** Small in-place picker for two-digit scores; it takes the keypad's place until a value is chosen or it is closed. */
export function TenPlusPicker({ onPick, onClose }: { onPick: (value: string) => void; onClose: () => void }) {
  const key = (value: string) => <Key key={value} label={value} disabled={false} onPress={() => onPick(value)} small>{value}</Key>
  return (
    <View style={padStyles.pad} accessibilityLabel="Scores from 10 to 19">
      <View style={padStyles.row}>{values.slice(0, 5).map(key)}<Key label="Close" disabled={false} onPress={onClose} small>×</Key></View>
      <View style={padStyles.row}>{values.slice(5).map(key)}<View style={padStyles.slot} /></View>
    </View>
  )
}

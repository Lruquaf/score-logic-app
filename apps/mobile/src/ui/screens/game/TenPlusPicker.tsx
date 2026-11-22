import React, { useEffect, useRef } from 'react'
import { BackHandler, StyleSheet, View } from 'react-native'
import { Txt } from '../../kit/index.ts'
import { focusNode } from '../../kit/focus.ts'
import { Key, padStyles } from './Keypad.tsx'

// Scores are capped at 19 by the controller (setScore rejects 20 and above), so the picker stops at 19.
const values = Array.from({ length: 10 }, (_, i) => String(10 + i))

/** Small in-place picker for two-digit scores; it takes the keypad's place until a value is chosen or it is closed. */
export function TenPlusPicker({ onPick, onClose }: { onPick: (value: string) => void; onClose: () => void }) {
  const heading = useRef<React.ComponentRef<typeof Txt> | null>(null)
  useEffect(() => { focusNode(heading.current) }, [])
  useEffect(() => {
    // Hardware back closes the picker first instead of leaving the screen. react-native-web returns no subscription.
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { onClose(); return true }) as { remove(): void } | undefined
    return () => sub?.remove()
  }, [onClose])
  const key = (value: string) => <Key key={value} label={value} disabled={false} onPress={() => onPick(value)} small>{value}</Key>
  return (
    <View style={padStyles.pad}>
      <Txt ref={heading} variant="body" accessibilityRole="header" style={styles.heading}>Scores from 10 to 19</Txt>
      <View style={padStyles.row}>{values.slice(0, 5).map(key)}<Key label="Close" disabled={false} onPress={onClose} small>×</Key></View>
      <View style={padStyles.row}>{values.slice(5).map(key)}<View style={padStyles.slot} /></View>
    </View>
  )
}

/** A screen-reader-only heading: the keys stay individually reachable, and focus lands here when the picker opens. */
const styles = StyleSheet.create({ heading: { position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0.01 } })

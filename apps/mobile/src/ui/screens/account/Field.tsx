import React, { useState } from 'react'
import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native'
import { Txt } from '../../kit/index.ts'
import { color, font, radius, space } from '../../theme/tokens.ts'

type Props = Omit<TextInputProps, 'style' | 'accessibilityLabel'> & {
  label: string
  /** Shown under the field in the danger colour. */
  error?: string | null
  /** A status line under the field when there is no error (e.g. "Available"): `good` in the field colour, `bad` in danger. */
  hint?: string | null
  hintTone?: 'muted' | 'good' | 'bad'
  ref?: React.Ref<React.ComponentRef<typeof TextInput>>
}

/** Labelled form field (spec 8.8): white, cellLine border, field-coloured ring on focus, error underneath. */
export function Field({ label, error, hint, hintTone = 'muted', ref, onFocus, onBlur, ...input }: Props) {
  const [focused, setFocused] = useState(false)
  return (
    <View style={styles.wrap}>
      <Txt variant="body" weight={700}>{label}</Txt>
      <TextInput
        {...input}
        ref={ref}
        accessibilityLabel={label}
        placeholderTextColor={color.faint}
        onFocus={event => { setFocused(true); onFocus?.(event) }}
        onBlur={event => { setFocused(false); onBlur?.(event) }}
        style={[styles.input, error ? styles.invalid : null, focused && styles.focused]}
      />
      {error ? <Txt variant="body" color={color.danger} accessibilityRole="alert">{error}</Txt>
        : hint ? <Txt variant="body" weight={hintTone === 'muted' ? 400 : 700} color={hintTone === 'good' ? color.field : hintTone === 'bad' ? color.danger : color.muted} accessibilityLiveRegion="polite">{hint}</Txt> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { gap: space(1.5) },
  input: { minHeight: 52, borderRadius: radius.key, borderWidth: 2, borderColor: color.cellLine, backgroundColor: color.card, paddingHorizontal: space(3.5), fontSize: 16, color: color.ink, fontFamily: font.family(500) },
  invalid: { borderColor: color.danger },
  focused: { borderColor: color.field, outlineWidth: 3, outlineColor: color.mintEdge, outlineOffset: 0 },
})

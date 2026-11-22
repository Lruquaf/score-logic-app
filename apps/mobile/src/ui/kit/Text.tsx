import React from 'react'
import { Text, type TextProps, type TextStyle } from 'react-native'
import { color as colors, font, type, type FontWeight } from '../theme/tokens.ts'

export type TextVariant = keyof typeof type

export type TxtProps = TextProps & { variant: TextVariant; weight?: FontWeight; color?: string; ref?: React.Ref<React.ComponentRef<typeof Text>> }

/** The only text primitive of the kit. Android picks Figtree files by fontFamily, so weight maps to a family. */
export function Txt({ variant, weight, color, style, children, ...rest }: TxtProps) {
  const v = type[variant]
  const base: TextStyle = {
    fontFamily: font.family(weight ?? v.fontWeight),
    fontSize: v.fontSize,
    color: color ?? colors.ink,
    ...('letterSpacing' in v ? { letterSpacing: v.letterSpacing } : null),
    ...(variant === 'cell' || variant === 'stat' ? { fontVariant: ['tabular-nums'] } : null),
  }
  // textTransform follows the device locale (Turkish turns i into İ); UI copy is English, so uppercase in JS: String#toUpperCase is locale-independent by spec.
  const text = variant === 'label' ? React.Children.map(children, child => typeof child === 'string' ? child.toUpperCase() : child) : children
  return <Text {...rest} style={[base, style]}>{text}</Text>
}

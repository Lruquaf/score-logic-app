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
    ...(variant === 'label' ? { textTransform: 'uppercase' } : null),
    ...(variant === 'cell' || variant === 'stat' ? { fontVariant: ['tabular-nums'] } : null),
  }
  return <Text {...rest} style={[base, style]}>{children}</Text>
}

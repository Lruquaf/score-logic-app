import React from 'react'
import { ActivityIndicator, StyleSheet, type View } from 'react-native'
import { space } from '../theme/tokens.ts'
import { Icon, type IconName } from './Icon.tsx'
import { Press3D, variantColors, type PressVariant } from './Press3D.tsx'
import { Txt } from './Text.tsx'

export function Button({ title, variant, onPress, disabled, busy, icon }: {
  title: string; variant: PressVariant; onPress: () => void; disabled?: boolean; busy?: boolean; icon?: IconName
}) {
  const ink = variantColors[variant].ink
  return (
    <Press3D variant={variant} onPress={onPress} disabled={disabled || busy} accessibilityLabel={title} style={styles.row}>
      {busy ? <ActivityIndicator color={ink} size="small" /> : icon ? <Icon name={icon} size={18} color={ink} /> : null}
      <Txt variant="cardTitle" color={ink} numberOfLines={2} style={styles.title}>{title}</Txt>
    </Press3D>
  )
}

export function IconButton({ icon, label, onPress, disabled, ref }: { icon: IconName; label: string; onPress: () => void; disabled?: boolean; ref?: React.Ref<React.ComponentRef<typeof View>> }) {
  return (
    <Press3D ref={ref} variant="light" onPress={onPress} disabled={disabled} accessibilityLabel={label} style={styles.square}>
      <Icon name={icon} size={22} />
    </Press3D>
  )
}

const styles = StyleSheet.create({
  row: { paddingHorizontal: space(4), gap: space(2) },
  title: { textAlign: 'center', flexShrink: 1 },
  square: { width: 48, paddingHorizontal: 0 },
})

import React from 'react'
import { StyleSheet, View } from 'react-native'
import { IconButton, Txt } from '../kit/index.ts'
import { color, space } from '../theme/tokens.ts'
import { useTopInset } from '../topInset.tsx'

/** Back button, title and optional subtitle shared by the secondary screens (spec 8.7, 8.8). */
export function ScreenHeader({ title, subtitle, onBack }: { title: string; subtitle?: string; onBack: () => void }) {
  const top = useTopInset()
  return (
    <View style={[styles.header, { paddingTop: top + space(2) }]}>
      <IconButton icon="back" label="Back" onPress={onBack} />
      <View style={styles.titles}>
        <Txt variant="title" accessibilityRole="header">{title}</Txt>
        {subtitle ? <Txt variant="body" color={color.muted} numberOfLines={1}>{subtitle}</Txt> : null}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: space(3), paddingHorizontal: space(3), paddingBottom: space(2) },
  titles: { flex: 1 },
})

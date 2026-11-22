import React from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { Icon, ProgressBar, Txt } from '../../kit/index.ts'
import { color, space } from '../../theme/tokens.ts'

export const packBadge = { BEGINNER: 'BEG', EASY: 'EASY', MEDIUM: 'MED', HARD: 'HARD', EXPERT: 'EXP' } as const
export const packName = (pack: string) => `${pack.charAt(0)}${pack.slice(1).toLowerCase()}`

/** One campaign pack in the Home list: badge, name, progress, n/30. `solved` is null until the catalog has loaded. */
export function PackRow({ pack, solved, onPress, last }: { pack: keyof typeof packBadge; solved: number | null; onPress: () => void; last: boolean }) {
  const name = packName(pack)
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={solved === null ? `${name} pack` : `${name} pack, ${solved} of 30 solved`} onPress={onPress} style={[styles.row, !last && styles.divider]}>
      <View style={styles.badge}><Txt variant="label" color={color.forest} maxFontSizeMultiplier={1.2}>{packBadge[pack]}</Txt></View>
      <View style={styles.middle}>
        <Txt variant="cardTitle" numberOfLines={1}>{name}</Txt>
        <ProgressBar value={(solved ?? 0) / 30} />
      </View>
      <Txt variant="body" weight={700} color={color.muted} style={styles.count}>{`${solved ?? '–'}/30`}</Txt>
      <Icon name="chevron" size={16} color={color.faintSoft} />
    </Pressable>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space(3), padding: space(3), minHeight: 72 },
  divider: { borderBottomWidth: 1, borderBottomColor: color.cardLine },
  badge: { width: 46, height: 50, borderRadius: 13, backgroundColor: color.activeSoft, borderWidth: 2, borderColor: color.field, borderBottomWidth: 4, alignItems: 'center', justifyContent: 'center' },
  middle: { flex: 1, gap: 6 },
  count: { fontVariant: ['tabular-nums'] },
})

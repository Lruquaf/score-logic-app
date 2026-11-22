import React from 'react'
import { StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Button, IconButton, Txt } from '../kit/index.ts'
import { color, space } from '../theme/tokens.ts'

/** Stands in for routes whose real screen has not been built yet; replaced screen by screen. */
export function Placeholder({ title }: { title: string }) {
  const insets = useSafeAreaInsets()
  return (
    <View testID={`placeholder-${title}`} style={[styles.screen, { paddingTop: insets.top + space(4) }]}>
      <Txt variant="title">{title}</Txt>
    </View>
  )
}

/** Temporary Home until the real one lands: header buttons plus a plain list of destinations. */
export function HomePlaceholder({ onStats, onAccount, onGame }: { onStats: () => void; onAccount: () => void; onGame: (target: string) => void }) {
  const insets = useSafeAreaInsets()
  return (
    <View testID="placeholder-Home" style={[styles.screen, { paddingTop: insets.top + space(4) }]}>
      <View style={styles.header}>
        <Txt variant="title">ScoreLogic</Txt>
        <View style={styles.buttons}>
          <IconButton icon="stats" label="Stats" onPress={onStats} />
          <IconButton icon="account" label="Account" onPress={onAccount} />
        </View>
      </View>
      <Button title="Today's puzzle" variant="light" onPress={() => onGame('daily')} />
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.paper, paddingHorizontal: space(4), gap: space(4) },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  buttons: { flexDirection: 'row', gap: space(2) },
})

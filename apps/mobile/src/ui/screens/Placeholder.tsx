import React from 'react'
import { StyleSheet, View } from 'react-native'
import { Txt } from '../kit/index.ts'
import { useTopInset } from '../topInset.tsx'
import { color, space } from '../theme/tokens.ts'

/** Stands in for routes whose real screen has not been built yet; replaced screen by screen. */
export function Placeholder({ title }: { title: string }) {
  const top = useTopInset()
  return (
    <View testID={`placeholder-${title}`} style={[styles.screen, { paddingTop: top + space(4) }]}>
      <Txt variant="title">{title}</Txt>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.paper, paddingHorizontal: space(4), gap: space(4) },
})

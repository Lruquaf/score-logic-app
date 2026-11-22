import React from 'react'
import { StyleSheet, View } from 'react-native'
import { Txt } from '../../kit/index.ts'
import { color } from '../../theme/tokens.ts'

/** Four small score cells that preview a board on a Home card. Decorative: the card text carries the meaning. */
export function MiniCells({ cells, tone }: { cells: (number | null)[]; tone: 'continue' | 'daily' }) {
  const four = [...cells, null, null, null, null].slice(0, 4)
  return (
    <View style={styles.row} accessible={false} importantForAccessibility="no-hide-descendants">
      {four.map((value, index) => (
        <View key={index} style={[styles.cell, value === null ? styles[`${tone}Empty`] : styles[`${tone}Filled`]]}>
          <Txt variant="body" weight={800} color={value === null ? emptyInk[tone] : filledInk[tone]} maxFontSizeMultiplier={1.2}>{value === null ? '–' : String(value)}</Txt>
        </View>
      ))}
    </View>
  )
}

const filledInk = { continue: color.forest, daily: color.boardBottom }
const emptyInk = { continue: '#DDF3D2', daily: color.boardLabel }

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 3, alignItems: 'center' },
  cell: { width: 22, height: 26, borderRadius: 7, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 3 },
  continueFilled: { backgroundColor: color.card, borderBottomColor: '#B8D8B0' },
  continueEmpty: { backgroundColor: 'rgba(255,255,255,0.14)', borderColor: 'rgba(255,255,255,0.35)', borderWidth: 1.5, borderBottomWidth: 3 },
  dailyFilled: { backgroundColor: color.lime, borderBottomColor: '#9DBD63' },
  dailyEmpty: { backgroundColor: 'rgba(255,255,255,0.1)', borderColor: 'rgba(209,235,155,0.25)', borderWidth: 1.5, borderBottomWidth: 3 },
})

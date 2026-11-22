import React from 'react'
import { ActivityIndicator, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Button, Icon, Txt, type IconName, type PressVariant } from '../../kit/index.ts'
import { color, space } from '../../theme/tokens.ts'
import { useTopInset } from '../../topInset.tsx'

export type StateAction = { title: string; onPress: () => void; variant: PressVariant; disabled?: boolean }

/** Calm full-screen surface shared by hydrating, blocked, deleted, session-gate and update-required states (spec 8.9). */
export function FullScreenState({ icon, title, body, actions, pendingLabel, children }: {
  icon: IconName; title: string; body?: string | null; actions: StateAction[]; pendingLabel?: string; children?: React.ReactNode
}) {
  const insets = useSafeAreaInsets(), top = useTopInset()
  return (
    <View style={[styles.screen, { paddingTop: space(6) + top, paddingBottom: space(6) + insets.bottom, paddingLeft: space(6) + insets.left, paddingRight: space(6) + insets.right }]}>
      <View style={styles.column}>
        {pendingLabel ? <ActivityIndicator color={color.field} size="large" accessibilityLabel={pendingLabel} /> : <Icon name={icon} size={40} color={color.field} />}
        <Txt variant="title" accessibilityRole="header" style={styles.center}>{title}</Txt>
        {body ? <Txt variant="body" color={color.muted} accessibilityRole={pendingLabel ? undefined : 'alert'} style={styles.center}>{body}</Txt> : null}
        {children}
        <View style={styles.actions}>
          {actions.map(action => <Button key={action.title} title={action.title} variant={action.variant} disabled={action.disabled} onPress={action.onPress} />)}
        </View>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.paper, alignItems: 'center', justifyContent: 'center', padding: space(6) },
  column: { width: '100%', maxWidth: 420, alignItems: 'center', gap: space(3) },
  center: { textAlign: 'center' },
  actions: { width: '100%', gap: space(2), marginTop: space(2) },
})

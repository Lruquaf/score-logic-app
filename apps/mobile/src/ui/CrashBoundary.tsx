import React from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { reportRenderError } from '../diagnostics'

// Self-contained on purpose: the recovery surface must not depend on the design system it may be recovering from.
export class CrashBoundary extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch(error: Error) { reportRenderError(error) }
  render() {
    if (!this.state.failed) return this.props.children
    return <View style={styles.center}>
      <Text accessibilityRole="header" style={styles.heading}>ScoreLogic needs to reopen this screen</Text>
      <Text style={styles.body}>Saved progress stays on this device. Try again to restore it.</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Try again" onPress={() => this.setState({ failed: false })} style={styles.button}><Text style={styles.buttonText}>Try again</Text></Pressable>
    </View>
  }
}
const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12, backgroundColor: '#FFFFFF' },
  heading: { fontSize: 22, fontWeight: '700', color: '#111111', textAlign: 'center' },
  body: { fontSize: 16, color: '#444444', textAlign: 'center' },
  button: { minHeight: 48, paddingHorizontal: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#111111' },
  buttonText: { fontSize: 16, fontWeight: '700', color: '#FFFFFF' }
})

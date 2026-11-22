import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { AccessibilityInfo, Platform, StyleSheet, View } from 'react-native'
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import { useReducedMotion } from '../motion/useReducedMotion.ts'
import { color, motion, radius, space } from '../theme/tokens.ts'
import { Txt } from './Text.tsx'

export const TOAST_MS = 2500

type Tone = 'neutral' | 'danger'
type ToastApi = { show(message: string, tone?: Tone): void }

const ToastContext = createContext<ToastApi>({ show() {} })

export function useToast(): ToastApi { return useContext(ToastContext) }

/** Must be mounted by the consumer (the app root, and tests). */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toast, setToast] = useState<{ id: number; message: string; tone: Tone } | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const counter = useRef(0)
  const show = useCallback((message: string, tone: Tone = 'neutral') => {
    if (timer.current) clearTimeout(timer.current)
    // iOS ignores accessibilityLiveRegion and the alert role, so VoiceOver needs an explicit announcement. Android's live region covers it there.
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(message)
    setToast({ id: ++counter.current, message, tone })
    timer.current = setTimeout(() => setToast(null), TOAST_MS)
  }, [])
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])
  const api = useMemo(() => ({ show }), [show])
  return (
    <ToastContext.Provider value={api}>
      <View style={styles.fill}>
        {children}
        {toast ? <ToastView key={toast.id} message={toast.message} tone={toast.tone} /> : null}
      </View>
    </ToastContext.Provider>
  )
}

function ToastView({ message, tone }: { message: string; tone: Tone }) {
  const reduced = useReducedMotion()
  const progress = useSharedValue(0)
  useEffect(() => { progress.set(withTiming(1, { duration: motion.press * 2, easing: Easing.bezier(...motion.easeOut) })) }, [progress])
  const style = useAnimatedStyle(() => ({
    opacity: progress.get(),
    transform: reduced ? [] : [{ translateY: (1 - progress.get()) * motion.entrance.offset }],
  }))
  return (
    <View style={styles.host} pointerEvents="none">
      <Animated.View
        testID="toast"
        accessibilityLiveRegion="polite"
        accessibilityRole="alert"
        style={[styles.toast, tone === 'danger' && styles.danger, style]}
      >
        <Txt variant="body" weight={600} color={color.card}>{message}</Txt>
      </Animated.View>
    </View>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  host: { ...StyleSheet.absoluteFill, justifyContent: 'flex-end', alignItems: 'center', padding: space(4), zIndex: 30 },
  toast: { backgroundColor: color.forestDeeper, borderRadius: radius.key, paddingVertical: space(3), paddingHorizontal: space(4), maxWidth: '100%' },
  danger: { backgroundColor: color.danger },
})

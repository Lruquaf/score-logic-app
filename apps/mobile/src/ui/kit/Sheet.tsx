import React, { createContext, useContext, useEffect, useRef, useState } from 'react'
import { BackHandler, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { GestureDetector, GestureHandlerRootView, usePanGesture } from 'react-native-gesture-handler'
import Animated, { Easing, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'
import { useReducedMotion } from '../motion/useReducedMotion.ts'
import { color, motion, radius, space } from '../theme/tokens.ts'
import { focusNode } from './focus.ts'
import { Txt } from './Text.tsx'

const DISMISS_VELOCITY = 800
const DISMISS_FRACTION = 0.3
const EXIT_MS = 180

type Scope = { report(id: object, open: boolean): void; othersOpen(id: object): boolean }
const ScopeContext = createContext<Scope | null>(null)

/**
 * Wraps a screen. Content passed as children is hidden from screen readers while any Sheet
 * rendered through `overlay` is open. The overlay is a sibling, so it stays reachable.
 * Open sheets are tracked one by one, so chained sheets (one closing as the next opens,
 * possibly in different commits) never expose the background.
 */
export function SheetScope({ children, overlay }: { children: React.ReactNode; overlay: React.ReactNode }) {
  const [openCount, setOpenCount] = useState(0)
  const [scope] = useState<Scope>(() => {
    const ids = new Set<object>()
    return {
      report(id, open) {
        if (open === ids.has(id)) return
        if (open) ids.add(id); else ids.delete(id)
        setOpenCount(ids.size)
      },
      othersOpen: id => [...ids].some(other => other !== id),
    }
  })
  const open = openCount > 0
  return (
    <ScopeContext.Provider value={scope}>
      <View style={styles.fill}>
        <View
          testID="sheet-behind"
          style={styles.fill}
          importantForAccessibility={open ? 'no-hide-descendants' : 'auto'}
          accessibilityElementsHidden={open}
        >
          {children}
        </View>
        {overlay}
      </View>
    </ScopeContext.Provider>
  )
}

export type SheetProps = {
  visible: boolean
  title: string
  onClose: () => void
  children: React.ReactNode
  testID?: string
  /** Element that opened the sheet; it receives screen reader focus when the sheet closes. */
  returnFocus?: React.RefObject<React.ComponentRef<typeof View> | null>
}

export function Sheet({ visible, title, onClose, children, testID, returnFocus }: SheetProps) {
  const reduced = useReducedMotion()
  const scope = useContext(ScopeContext)
  const { height: windowHeight } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const [mounted, setMounted] = useState(false)
  const headingRef = useRef<Text_ | null>(null)
  const wasVisible = useRef(false)
  const pendingReturn = useRef(false)
  const sheetHeight = useSharedValue(windowHeight)
  const y = useSharedValue(windowHeight)
  const fade = useSharedValue(0)

  const [id] = useState(() => ({}))
  useEffect(() => { scope?.report(id, visible) }, [scope, id, visible])
  useEffect(() => () => scope?.report(id, false), [scope, id])

  useEffect(() => {
    if (visible) {
      pendingReturn.current = false
      setMounted(true)
      fade.set(withTiming(1, { duration: reduced ? 150 : motion.press * 2, easing: Easing.bezier(...motion.easeOut) }))
      if (reduced) y.set(0)
      else y.set(withSpring(0, motion.sheet))
      focusNode(headingRef.current)
      wasVisible.current = true
      return
    }
    if (!wasVisible.current) return
    wasVisible.current = false
    fade.set(withTiming(0, { duration: EXIT_MS }))
    if (!reduced) y.set(withTiming(sheetHeight.get(), { duration: EXIT_MS, easing: Easing.bezier(...motion.easeOut) }))
    pendingReturn.current = true
  }, [visible, reduced, fade, y, sheetHeight])

  // The unmount timer lives apart from the exit animation effect: a changed `reduced` or `returnFocus`
  // during the exit must not cancel it, or the invisible overlay would keep swallowing touches.
  useEffect(() => {
    if (visible || !mounted) return
    const timer = setTimeout(() => setMounted(false), EXIT_MS)
    return () => clearTimeout(timer)
  }, [visible, mounted])

  // Return focus only after the modal overlay is gone and the scope has un-hidden the background;
  // focusing a hidden element fails silently on VoiceOver and TalkBack.
  useEffect(() => {
    if (mounted || !pendingReturn.current) return
    pendingReturn.current = false
    // Closed into a follow-up sheet: focus belongs to that sheet's heading, not to the hidden background.
    if (scope?.othersOpen(id)) return
    focusNode(returnFocus?.current ?? null)
  }, [mounted, returnFocus, scope, id])

  useEffect(() => {
    if (!visible) return
    // react-native-web has no hardware back and returns no subscription.
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { onClose(); return true }) as { remove(): void } | undefined
    return () => sub?.remove()
  }, [visible, onClose])

  const pan = usePanGesture({
    activeOffsetY: 10,
    enabled: !reduced,
    onUpdate: e => { 'worklet'; y.set(Math.max(0, e.translationY)) },
    onDeactivate: e => {
      'worklet'
      if (e.velocityY > DISMISS_VELOCITY || e.translationY > sheetHeight.get() * DISMISS_FRACTION) scheduleOnRN(onClose)
      else y.set(withSpring(0, motion.sheet))
    },
  })

  const backdropStyle = useAnimatedStyle(() => ({ opacity: fade.get() }))
  // Always return both keys: a key dropped when `reduced` flips would keep its last value (opacity 0 on web).
  const sheetStyle = useAnimatedStyle(() => (reduced ? { opacity: fade.get(), transform: [{ translateY: 0 }] } : { opacity: 1, transform: [{ translateY: y.get() }] }))

  if (!visible && !mounted) return null
  return (
    <GestureHandlerRootView
      testID={testID}
      style={styles.overlay}
      accessibilityViewIsModal
      onAccessibilityEscape={onClose}
    >
      <Animated.View style={[styles.backdrop, backdropStyle]}>
        <Pressable style={styles.fill} accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} />
      </Animated.View>
      <Animated.View testID="sheet-surface" style={[styles.sheet, sheetStyle]} onLayout={e => { sheetHeight.set(e.nativeEvent.layout.height) }}>
        {/* Only the handle and title drag the sheet; the content below scrolls without competing with the pan. */}
        <GestureDetector gesture={pan}>
          <View testID="sheet-grab">
            <View style={styles.handle} />
            <Txt ref={headingRef} variant="title" accessibilityRole="header" style={styles.title}>{title}</Txt>
          </View>
        </GestureDetector>
          <ScrollView testID={testID ? `${testID}-scroll` : 'sheet-scroll'} style={styles.scroll} contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, space(6)) }]} showsVerticalScrollIndicator={false} bounces={false} keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
      </Animated.View>
    </GestureHandlerRootView>
  )
}

type Text_ = React.ComponentRef<typeof Txt>

const styles = StyleSheet.create({
  fill: { flex: 1 },
  overlay: { ...StyleSheet.absoluteFill, justifyContent: 'flex-end', zIndex: 20 },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(11,36,25,0.45)' },
  sheet: {
    backgroundColor: color.card, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet,
    paddingHorizontal: space(4), paddingTop: space(2), maxHeight: '85%',
  },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: color.cellLine, marginBottom: space(3) },
  title: { marginBottom: space(3) },
  scroll: { flexGrow: 0, flexShrink: 1 },
  content: { flexGrow: 0 },
})

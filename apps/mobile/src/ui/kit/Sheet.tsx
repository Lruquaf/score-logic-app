import React, { createContext, useContext, useEffect, useRef, useState } from 'react'
import { AccessibilityInfo, BackHandler, findNodeHandle, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native'
import { GestureDetector, GestureHandlerRootView, usePanGesture } from 'react-native-gesture-handler'
import Animated, { Easing, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'
import { useReducedMotion } from '../motion/useReducedMotion.ts'
import { color, motion, radius, space } from '../theme/tokens.ts'
import { Txt } from './Text.tsx'

const DISMISS_VELOCITY = 800
const DISMISS_FRACTION = 0.3
const EXIT_MS = 180

const ScopeContext = createContext<((open: boolean) => void) | null>(null)

/**
 * Wraps a screen. Content passed as children is hidden from screen readers while a Sheet
 * rendered through `overlay` is open. The overlay is a sibling, so it stays reachable.
 */
export function SheetScope({ children, overlay }: { children: React.ReactNode; overlay: React.ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <ScopeContext.Provider value={setOpen}>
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
  const report = useContext(ScopeContext)
  const { height: windowHeight } = useWindowDimensions()
  const [mounted, setMounted] = useState(false)
  const headingRef = useRef<Text_ | null>(null)
  const wasVisible = useRef(false)
  const pendingReturn = useRef(false)
  const sheetHeight = useSharedValue(windowHeight)
  const y = useSharedValue(windowHeight)
  const fade = useSharedValue(0)

  useEffect(() => { report?.(visible) }, [report, visible])
  useEffect(() => () => report?.(false), [report])

  useEffect(() => {
    if (visible) {
      pendingReturn.current = false
      setMounted(true)
      fade.set(withTiming(1, { duration: reduced ? 150 : motion.press * 2, easing: Easing.bezier(...motion.easeOut) }))
      if (reduced) y.set(0)
      else y.set(withSpring(0, motion.sheet))
      const handle = findNodeHandle(headingRef.current)
      if (handle != null) AccessibilityInfo.setAccessibilityFocus(handle)
      wasVisible.current = true
      return
    }
    if (!wasVisible.current) return
    wasVisible.current = false
    fade.set(withTiming(0, { duration: EXIT_MS }))
    if (!reduced) y.set(withTiming(sheetHeight.get(), { duration: EXIT_MS, easing: Easing.bezier(...motion.easeOut) }))
    pendingReturn.current = true
    const timer = setTimeout(() => setMounted(false), EXIT_MS)
    return () => clearTimeout(timer)
  }, [visible, reduced, fade, y, sheetHeight, returnFocus])

  // Return focus only after the modal overlay is gone and the scope has un-hidden the background;
  // focusing a hidden element fails silently on VoiceOver and TalkBack.
  useEffect(() => {
    if (mounted || !pendingReturn.current) return
    pendingReturn.current = false
    const opener = findNodeHandle(returnFocus?.current ?? null)
    if (opener != null) AccessibilityInfo.setAccessibilityFocus(opener)
  }, [mounted, returnFocus])

  useEffect(() => {
    if (!visible) return
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { onClose(); return true })
    return () => sub.remove()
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
  const sheetStyle = useAnimatedStyle(() => (reduced ? { opacity: fade.get() } : { transform: [{ translateY: y.get() }] }))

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
      <GestureDetector gesture={pan}>
        <Animated.View style={[styles.sheet, sheetStyle]} onLayout={e => { sheetHeight.set(e.nativeEvent.layout.height) }}>
          <View style={styles.handle} />
          <Txt ref={headingRef} variant="title" accessibilityRole="header" style={styles.title}>{title}</Txt>
          {children}
        </Animated.View>
      </GestureDetector>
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
    paddingHorizontal: space(4), paddingBottom: space(6), paddingTop: space(2), maxHeight: '85%',
  },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: color.cellLine, marginBottom: space(3) },
  title: { marginBottom: space(3) },
})

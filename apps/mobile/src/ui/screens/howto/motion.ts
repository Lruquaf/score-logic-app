import { useEffect } from 'react'
import { Easing, cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated'
import { motion } from '../../theme/tokens.ts'

/** How to play motion: 180 ms ease-out fades and pops, opacity and transform only (spec §9). */
export const POP_MS = 180
const easing = Easing.bezier(...motion.easeOut)

/** Motion state for the tutorial: `ready` once the OS reduce-motion preference is known. */
export type Motion = { reduced: boolean; ready: boolean }

/**
 * Fades in once `shown` turns true (a card seen for the first time), after `delay`.
 * Under reduced motion it is simply visible; before the preference is known it stays hidden for that instant.
 */
export function useFirstView(shown: boolean, { reduced, ready }: Motion, delay = 0, rise = 0) {
  const progress = useSharedValue(0)
  useEffect(() => {
    if (!ready) return
    if (reduced) { cancelAnimation(progress); progress.set(1); return }
    if (!shown) { progress.set(0); return }
    progress.set(withDelay(delay, withTiming(1, { duration: 220, easing })))
  }, [shown, reduced, ready, delay, progress])
  return useAnimatedStyle(() => ({ opacity: progress.get(), transform: [{ translateY: (1 - progress.get()) * rise }] }))
}

/** A highlight that fades in and out with `on`; under reduced motion it switches instantly. */
export function useToggle(on: boolean, reduced: boolean) {
  const progress = useSharedValue(on ? 1 : 0)
  useEffect(() => {
    if (reduced) { cancelAnimation(progress); progress.set(on ? 1 : 0); return }
    progress.set(withTiming(on ? 1 : 0, { duration: POP_MS, easing }))
  }, [on, reduced, progress])
  return progress
}

/** Mount-time pop: scale 0.8 to 1 with opacity. Reduced motion shows it at once, without scale. */
export function usePop(reduced: boolean, scale = true) {
  const progress = useSharedValue(reduced ? 1 : 0)
  useEffect(() => {
    if (reduced) { progress.set(1); return }
    progress.set(withTiming(1, { duration: POP_MS, easing }))
  }, [reduced, progress])
  return useAnimatedStyle(() => ({ opacity: progress.get(), transform: [{ scale: scale ? 0.8 + 0.2 * progress.get() : 1 }] }))
}

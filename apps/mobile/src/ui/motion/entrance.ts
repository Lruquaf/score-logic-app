import { useEffect } from 'react'
import { Easing, interpolate, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated'
import { motion } from '../theme/tokens.ts'
import { entranceDelay, type EntranceGroup } from './entrance-timing.ts'

export { entranceDelay, type EntranceGroup }

/** Staggered fade and 8 px rise. When `enabled` is false the item is static and fully visible. */
export function useEntrance(group: EntranceGroup, index: number, enabled: boolean) {
  const progress = useSharedValue(enabled ? 0 : 1)
  useEffect(() => {
    if (!enabled) { progress.set(1); return }
    progress.set(0)
    progress.set(withDelay(entranceDelay(group, index), withTiming(1, { duration: motion.entrance.item, easing: Easing.bezier(...motion.easeOut) })))
  }, [enabled, group, index, progress])
  return useAnimatedStyle(() => ({
    opacity: progress.get(),
    transform: [{ translateY: interpolate(progress.get(), [0, 1], [motion.entrance.offset, 0]) }],
  }))
}

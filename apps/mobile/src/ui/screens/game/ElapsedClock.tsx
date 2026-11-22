import React, { useEffect, useState, useSyncExternalStore } from 'react'
import { useIsFocused } from '@react-navigation/native'
import { Txt } from '../../kit/index.ts'
import { formatDuration } from '../../../core/puzzle.ts'
import type { LifecycleCoordinator } from '../../../core/runtime.ts'
import type { PuzzleController } from '../../../core/controller.ts'
import { color } from '../../theme/tokens.ts'

/** Timer ticks stay inside this leaf; the board tree does not rerender each second. */
export function ElapsedClock({ controller, lifecycle }: { controller: PuzzleController; lifecycle: LifecycleCoordinator }) {
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot)
  const focused = useIsFocused(), [, tick] = useState(0)
  const active = state.data?.data.progress?.currentAttempt?.status === 'ACTIVE'
  useEffect(() => {
    if (!focused || !active) return
    const timer = setInterval(() => { if (lifecycle.isTicking()) tick(value => value + 1) }, 1000)
    return () => clearInterval(timer)
  }, [focused, active, lifecycle])
  const time = formatDuration(controller.elapsed())
  return <Txt variant="stat" color={color.lime} maxFontSizeMultiplier={1.3} accessibilityLabel={`Elapsed time ${time}`} accessibilityLiveRegion="none">{time}</Txt>
}

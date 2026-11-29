import { useEffect, useState } from 'react'
import { AccessibilityInfo } from 'react-native'
/**
 * Start without motion until the OS preference is known; a late query cannot undo a newer event.
 * `resolved` turns true once the query or an event has answered (or the query failed), so one-off
 * motion such as the opening stagger can wait for the real preference.
 */
export function useReducedMotionPreference() {
  const [preference, setPreference] = useState({ reduced: true, resolved: false })
  useEffect(() => {
    let alive = true, revision = 0
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', value => { revision++; setPreference({ reduced: value, resolved: true }) })
    void AccessibilityInfo.isReduceMotionEnabled()
      .then(value => { if (alive && revision === 0) setPreference({ reduced: value, resolved: true }) })
      .catch(() => { if (alive && revision === 0) setPreference({ reduced: true, resolved: true }) })
    return () => { alive = false; sub.remove() }
  }, [])
  return preference
}
export function useReducedMotion() { return useReducedMotionPreference().reduced }

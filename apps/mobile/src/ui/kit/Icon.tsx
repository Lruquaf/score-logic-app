import React from 'react'
import Svg, { Path } from 'react-native-svg'
import { color as colors } from '../theme/tokens.ts'

/** One stroke-only SVG set (spec §7.4): 24x24 viewBox, 2 px line, round caps and joins, no fill. */
const shapes = {
  stats: ['M5 20V11', 'M12 20V4', 'M19 20v-6'],
  account: ['M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M4 21c0-4 3.6-6 8-6s8 2 8 6'],
  back: ['M15 5l-7 7 7 7'],
  chevron: ['M9 5l7 7-7 7'],
  play: ['M7 4.5v15l12-7.5z'],
  pause: ['M8 5v14', 'M16 5v14'],
  resume: ['M5 5v14', 'M10 5l10 7-10 7z'],
  lock: ['M6 11h12v9H6z', 'M8.5 11V8a3.5 3.5 0 0 1 7 0v3'],
  check: ['M4.5 12.5l5 5 10-11'],
  hint: ['M9 18h6', 'M10 21h4', 'M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z'],
  notes: ['M4 20l1-4L16.5 4.5a2 2 0 0 1 3 3L8 19z', 'M14.5 6.5l3 3'],
  erase: ['M9 20h11', 'M4.5 14.5l8-8a2 2 0 0 1 3 0l3 3a2 2 0 0 1 0 3L11 20H8z'],
  more: ['M5 12h.01', 'M12 12h.01', 'M19 12h.01'],
  analyze: ['M4 20h16', 'M6 16l4-5 3 3 5-7', 'M15 7h3v3'],
  reveal: ['M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z', 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z'],
  restart: ['M4 12a8 8 0 1 0 2.5-5.8', 'M4 4v4.5h4.5'],
  close: ['M6 6l12 12', 'M18 6L6 18'],
  offline: ['M3 3l18 18', 'M8.5 8.6A10 10 0 0 0 2.5 12', 'M21.5 12a10 10 0 0 0-8-4.9', 'M7 15.5a7 7 0 0 1 3-1.7', 'M17 15.5a7 7 0 0 0-1.5-1.1', 'M12 19.5h.01'],
  retry: ['M20 12a8 8 0 1 1-2.5-5.8', 'M20 4v4.5h-4.5'],
  store: ['M4 9l1.5-5h13L20 9', 'M4 9a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0A2.7 2.7 0 0 0 20 9', 'M5.5 12v8h13v-8', 'M10 20v-4.5h4V20'],
  help: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7', 'M12 17h.01'],
  privacy: ['M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z', 'M9 12l2.2 2.2L15.5 10'],
  support: ['M4 13v-1a8 8 0 0 1 16 0v1', 'M4 13h3v5H5a1 1 0 0 1-1-1z', 'M20 13h-3v5h2a1 1 0 0 0 1-1z', 'M19 18c0 2-3 3-7 3'],
  signIn: ['M14 4h5a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-5', 'M4 12h11', 'M11 8l4 4-4 4'],
  signOut: ['M10 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h5', 'M9 12h11', 'M16 8l4 4-4 4'],
  delete: ['M4 7h16', 'M9 7V4h6v3', 'M6 7l1 13h10l1-13', 'M10 11v5', 'M14 11v5'],
  timer: ['M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16z', 'M12 9v4l2.5 2', 'M9.5 2h5'],
  streak: ['M12 3c1 3.5 5.5 5.5 5.5 10.5a5.5 5.5 0 0 1-11 0c0-2 .8-3.3 2-4.3.2 1.5.9 2.3 1.8 2.6C10 8.5 10.5 5.5 12 3z'],
  star: ['M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z'],
} as const satisfies Record<string, readonly string[]>

export type IconName = keyof typeof shapes

/** Outline icons; `filled` also fills the closed shapes (used for earned stars). */
export function Icon({ name, size = 20, color, filled = false }: { name: IconName; size?: number; color?: string; filled?: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" accessible={false} importantForAccessibility="no-hide-descendants">
      {shapes[name].map(d => <Path key={d} d={d} stroke={color ?? colors.ink} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill={filled ? color ?? colors.ink : 'none'} />)}
    </Svg>
  )
}

export const iconNames = Object.keys(shapes) as IconName[]

import { motion } from '../theme/tokens.ts'

export type EntranceGroup = 'block' | 'table' | 'fixture'

/** Delay in ms before an item of the opening stagger starts (spec §9). Plain TS so Node tests can load it. */
export function entranceDelay(group: EntranceGroup, index: number): number {
  const e = motion.entrance
  if (group === 'block') return 0
  if (group === 'table') return e.tableStart + index * e.tableStep
  return e.fixtureStart + index * e.fixtureStep
}

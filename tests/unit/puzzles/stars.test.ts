import { describe, expect, it } from 'vitest'

import { parTimeSec, starsFor, STARS_VERSION } from '@/lib/puzzles/stars'

describe('stars-v1', () => {
  it('derives par from the effective difficulty score', () => {
    expect(STARS_VERSION).toBe('stars-v1')
    expect(parTimeSec(15)).toBe(180)
    expect(parTimeSec(36)).toBe(306)
  })

  it('gives three stars only without hints and within par (par itself included)', () => {
    expect(starsFor({ elapsedTimeSec: 180, hintsUsed: 0, effectiveDifficultyScore: 15 })).toBe(3)
    expect(starsFor({ elapsedTimeSec: 181, hintsUsed: 0, effectiveDifficultyScore: 15 })).toBe(2)
    expect(starsFor({ elapsedTimeSec: 100, hintsUsed: 1, effectiveDifficultyScore: 15 })).toBe(2)
  })

  it('gives two stars for up to two hints within twice par, one star otherwise', () => {
    expect(starsFor({ elapsedTimeSec: 360, hintsUsed: 2, effectiveDifficultyScore: 15 })).toBe(2)
    expect(starsFor({ elapsedTimeSec: 361, hintsUsed: 2, effectiveDifficultyScore: 15 })).toBe(1)
    expect(starsFor({ elapsedTimeSec: 10, hintsUsed: 3, effectiveDifficultyScore: 15 })).toBe(1)
  })
})

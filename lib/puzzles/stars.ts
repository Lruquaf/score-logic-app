/**
 * Stars for a solved attempt (rule `stars-v1`, docs/product-rules.md "Yıldızlar").
 * Server-only: the result is stored on the attempt at solve time, so a later rule change never rewrites old results.
 * The backfill in prisma/migrations/20261129000000_attempt_stars repeats this rule in SQL; keep the two in step.
 */
export const STARS_VERSION = 'stars-v1'
export const PAR_BASE_SEC = 90
export const PAR_PER_SCORE_SEC = 6

/** Target solve time for a puzzle, from its published effective difficulty score. */
export function parTimeSec(effectiveDifficultyScore: number): number {
  return PAR_BASE_SEC + effectiveDifficultyScore * PAR_PER_SCORE_SEC
}

export function starsFor(input: { elapsedTimeSec: number; hintsUsed: number; effectiveDifficultyScore: number }): 1 | 2 | 3 {
  const par = parTimeSec(input.effectiveDifficultyScore)
  if (input.hintsUsed === 0 && input.elapsedTimeSec <= par) return 3
  if (input.hintsUsed <= 2 && input.elapsedTimeSec <= par * 2) return 2
  return 1
}

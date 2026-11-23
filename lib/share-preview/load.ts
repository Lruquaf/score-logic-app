import type { PuzzlePublicDTO } from '@/lib/contracts/puzzle'
import { getDailyPuzzle, getPuzzle } from '@/lib/db/queries/puzzles'
import { getDailyTimeZone } from '@/lib/env/server'
import { captureServerError } from '@/lib/observability/server'
import { getCampaignAccessDecision } from '@/lib/puzzles/campaignAccess'
import { resolveBusinessDate } from '@/lib/time/businessDate'
import { puzzleIdSchema } from '@/lib/validations'

import { buildPuzzleSharePreview, type PuzzleSharePreview } from './model'

export interface SharePreviewDependencies {
  getPuzzle: (id: string) => Promise<PuzzlePublicDTO | null>
  getDailyPuzzle: () => Promise<PuzzlePublicDTO | null>
  isTableVisible: (puzzle: PuzzlePublicDTO) => Promise<boolean>
  today: () => string
}

const defaultDependencies: SharePreviewDependencies = {
  getPuzzle: (id) => getPuzzle(id),
  getDailyPuzzle: () => getDailyPuzzle(),
  // Link previews are fetched by crawlers without a session, so they follow
  // the same rule the public API applies to an anonymous visitor.
  isTableVisible: async (puzzle) => (await getCampaignAccessDecision(puzzle, null)).allowed,
  today: () => resolveBusinessDate(new Date(), getDailyTimeZone())
}

async function toPreview(puzzle: PuzzlePublicDTO | null, deps: SharePreviewDependencies) {
  if (!puzzle) return null
  // Active queries already hide unpublished content; never preview a daily
  // before its Istanbul business date even if one slips through.
  if (puzzle.dailyDate && puzzle.dailyDate > deps.today()) return null
  return buildPuzzleSharePreview(puzzle, { tableVisible: await deps.isTableVisible(puzzle) })
}

/** Returns null for unknown, unpublished, future or failing lookups: callers fall back to the brand card. */
export async function loadPuzzleSharePreview(
  id: string,
  deps: SharePreviewDependencies = defaultDependencies
): Promise<PuzzleSharePreview | null> {
  if (!puzzleIdSchema.safeParse(id).success) return null
  try {
    return await toPreview(await deps.getPuzzle(id), deps)
  } catch (error) {
    captureServerError(error, 'share-preview puzzle')
    return null
  }
}

export async function loadDailySharePreview(
  deps: SharePreviewDependencies = defaultDependencies
): Promise<PuzzleSharePreview | null> {
  try {
    return await toPreview(await deps.getDailyPuzzle(), deps)
  } catch (error) {
    captureServerError(error, 'share-preview daily')
    return null
  }
}

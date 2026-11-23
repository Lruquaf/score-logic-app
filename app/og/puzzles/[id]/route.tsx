import type { NextRequest } from 'next/server'

import { BrandCard, PuzzleCard, renderShareImage } from '@/lib/share-preview/image'
import { loadPuzzleSharePreview } from '@/lib/share-preview/load'
import { parseShareChallenge } from '@/lib/share-preview/model'

export const runtime = 'nodejs'

// Published puzzle content is immutable per id. A fallback may become valid
// later (for example tomorrow's daily), so it is cached only briefly.
const PUZZLE_CACHE = 'public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800'
const FALLBACK_CACHE = 'public, max-age=300'

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params
  const preview = await loadPuzzleSharePreview(id)
  if (!preview) return renderShareImage(<BrandCard />, { cacheControl: FALLBACK_CACHE })

  const searchParams = request.nextUrl.searchParams
  const challenge = parseShareChallenge({ t: searchParams.get('t'), h: searchParams.get('h') })
  return renderShareImage(<PuzzleCard preview={preview} challenge={challenge} />, {
    cacheControl: PUZZLE_CACHE,
    fallback: <BrandCard />
  })
}

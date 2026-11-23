import type { NextRequest } from 'next/server'

import {
  RATE_LIMIT_RULES,
  evaluateRateLimit,
  getIpClientIdentifier
} from '@/lib/security/rate-limit'
import { brandCardResponse, renderPuzzleCard } from '@/lib/share-preview/image'
import { loadPuzzleSharePreview } from '@/lib/share-preview/load'
import { canonicalShareImageSearch } from '@/lib/share-preview/metadata'
import { parseShareChallenge } from '@/lib/share-preview/model'

export const runtime = 'nodejs'

// A retired puzzle should leave shared caches within the hour.
const PUZZLE_CACHE = 'public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400'
// A fallback may become valid later (for example tomorrow's daily).
const FALLBACK_CACHE = 'public, max-age=300'
// A throttled answer must not be cached as this puzzle's image.
const LIMITED_CACHE = 'no-store'

async function isRateLimited(request: NextRequest) {
  try {
    const result = await evaluateRateLimit(RATE_LIMIT_RULES.shareImage, getIpClientIdentifier(request))
    return !result.success
  } catch {
    // Limiter outage: answer with the cheap memoized brand card, never a 500.
    return true
  }
}

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params
  const searchParams = request.nextUrl.searchParams
  const canonicalSearch = canonicalShareImageSearch(searchParams)
  if (request.nextUrl.search !== canonicalSearch) {
    return new Response(null, {
      status: 308,
      headers: {
        Location: `/og/puzzles/${encodeURIComponent(id)}${canonicalSearch}`,
        'Cache-Control': 'public, max-age=86400'
      }
    })
  }

  if (await isRateLimited(request)) return brandCardResponse(LIMITED_CACHE)

  const preview = await loadPuzzleSharePreview(id)
  if (!preview) return brandCardResponse(FALLBACK_CACHE)

  const challenge = parseShareChallenge({ t: searchParams.get('t'), h: searchParams.get('h') })
  return renderPuzzleCard(preview, challenge, PUZZLE_CACHE)
}

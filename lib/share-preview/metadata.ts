import type { Metadata } from 'next'

import {
  SHARE_CTA,
  SHARE_DESCRIPTION,
  formatShareChallenge,
  parseShareChallenge,
  type PuzzleSharePreview,
  type ShareChallenge
} from './model'

export const SHARE_IMAGE_SIZE = { width: 1200, height: 630 } as const

/** The canonical public origin comes from AUTH_URL, which production requires as https. */
export function resolveMetadataBase(authUrl: string | null | undefined): URL | undefined {
  if (!authUrl) return undefined
  try {
    const url = new URL(authUrl)
    return url.protocol === 'https:' || url.protocol === 'http:' ? new URL(url.origin) : undefined
  } catch {
    return undefined
  }
}

function challengeSearch(challenge: ShareChallenge | null) {
  return challenge ? `?t=${challenge.seconds}&h=${challenge.hints}` : ''
}

export function getSiteMetadataBase(source: Readonly<Record<string, string | undefined>> = process.env) {
  return resolveMetadataBase(source.AUTH_URL?.trim() || source.NEXTAUTH_URL?.trim())
}

export function puzzleShareImagePath(puzzleId: string, challenge: ShareChallenge | null) {
  return `/og/puzzles/${encodeURIComponent(puzzleId)}${challengeSearch(challenge)}`
}

/**
 * The only image query that is rendered: `?t=&h=` in that order with
 * normalized values, or nothing. Everything else is redirected here so junk
 * params cannot mint new cache keys and fresh renders.
 */
export function canonicalShareImageSearch(searchParams: URLSearchParams) {
  const t = searchParams.getAll('t')
  const h = searchParams.getAll('h')
  if (t.length > 1 || h.length > 1) return ''
  return challengeSearch(parseShareChallenge({ t: t[0], h: h[0] }))
}

export function buildPuzzleShareMetadata(params: {
  preview: PuzzleSharePreview
  challenge: ShareChallenge | null
  pagePath: string
}): Metadata {
  const { preview, challenge } = params
  const title = `ScoreLogic · ${preview.label} — ${SHARE_CTA}`
  const description = challenge
    ? `A friend shared their result: ${formatShareChallenge(challenge)} ${SHARE_DESCRIPTION}`
    : `${preview.difficulty} puzzle. ${SHARE_DESCRIPTION}`
  const image = {
    url: puzzleShareImagePath(preview.puzzleId, challenge),
    width: SHARE_IMAGE_SIZE.width,
    height: SHARE_IMAGE_SIZE.height,
    type: 'image/png',
    alt: `${preview.label} final table on ScoreLogic`
  }

  return {
    title: preview.label,
    description,
    openGraph: {
      type: 'website',
      siteName: 'ScoreLogic',
      url: params.pagePath,
      title,
      description,
      images: [image]
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [image]
    }
  }
}

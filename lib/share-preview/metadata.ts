import type { Metadata } from 'next'

import {
  SHARE_CTA,
  SHARE_DESCRIPTION,
  SHARE_IMAGE_VERSION,
  formatShareChallenge,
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

export function puzzleShareImagePath(puzzleId: string, challenge: ShareChallenge | null) {
  const query = new URLSearchParams({ v: SHARE_IMAGE_VERSION })
  if (challenge) {
    query.set('t', String(challenge.seconds))
    query.set('h', String(challenge.hints))
  }
  return `/og/puzzles/${encodeURIComponent(puzzleId)}?${query.toString()}`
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

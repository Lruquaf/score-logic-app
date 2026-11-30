import type { Metadata } from 'next'

import { DailyPuzzleExperience } from '@/components/puzzle/DailyPuzzleExperience'
import { loadPuzzleSharePreview } from '@/lib/share-preview/load'
import { buildPuzzleShareMetadata } from '@/lib/share-preview/metadata'
import { parseShareChallenge } from '@/lib/share-preview/model'

const PAGE_TITLE = 'Practice Puzzle'

interface PuzzlePageProps {
  params: Promise<{
    id: string
  }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export async function generateMetadata({ params, searchParams }: PuzzlePageProps): Promise<Metadata> {
  const [{ id }, query] = await Promise.all([params, searchParams])
  const preview = await loadPuzzleSharePreview(id)
  // Unknown or inaccessible puzzles keep the site-wide brand preview.
  if (!preview) return { title: PAGE_TITLE }

  return buildPuzzleShareMetadata({
    preview,
    challenge: parseShareChallenge({ t: query.t, h: query.h }),
    pagePath: `/puzzles/${encodeURIComponent(preview.puzzleId)}`
  })
}

export default async function PuzzlePage({ params }: PuzzlePageProps) {
  const { id } = await params
  return <DailyPuzzleExperience puzzleId={id} />
}

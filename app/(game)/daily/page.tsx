import type { Metadata } from 'next'

import { DailyPuzzleExperience } from '@/components/puzzle/DailyPuzzleExperience'
import { loadDailySharePreview } from '@/lib/share-preview/load'
import { buildPuzzleShareMetadata } from '@/lib/share-preview/metadata'

const PAGE_TITLE = 'Daily Puzzle'

export async function generateMetadata(): Promise<Metadata> {
  const preview = await loadDailySharePreview()
  if (!preview) return { title: PAGE_TITLE }

  return buildPuzzleShareMetadata({ preview, challenge: null, pagePath: '/daily' })
}

export default function DailyPage() {
  return <DailyPuzzleExperience />
}

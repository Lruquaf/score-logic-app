import React from 'react'
import { campaignResponseSchema } from '@scorelogic/contracts'
import { campaignNeighbors } from '../../../core/player.ts'
import type { Puzzle } from '../../../core/types.ts'
import type { Services } from '../../services.ts'
import { usePlayerResource } from '../../usePlayerResource.ts'

/**
 * Hands `children` the id of the next campaign level, or null when there is none, it is still locked,
 * or the catalog has not loaded. Daily puzzles skip the catalog request. Never bypasses a locked neighbour.
 */
export function WithNextLevel({ services, puzzle, children }: { services: Services; puzzle: Puzzle; children: (next: string | null) => React.ReactNode }) {
  return puzzle.mode === 'campaign' ? <CampaignLookup services={services} puzzle={puzzle}>{children}</CampaignLookup> : <>{children(null)}</>
}

function CampaignLookup({ services, puzzle, children }: { services: Services; puzzle: Puzzle; children: (next: string | null) => React.ReactNode }) {
  const catalog = usePlayerResource(services, '/puzzles/campaign', campaignResponseSchema.shape.data)
  const { next } = campaignNeighbors(catalog.data?.puzzles ?? [], puzzle.id)
  return <>{children(next?.isUnlocked ? next.id : null)}</>
}

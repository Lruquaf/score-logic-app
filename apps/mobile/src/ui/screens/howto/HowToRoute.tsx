import React, { useEffect } from 'react'
import { useIsFocused } from '@react-navigation/native'
import { campaignResponseSchema } from '@scorelogic/contracts'
import { levelState, type CatalogItem, type SavedProgress } from '../../../core/game-view.ts'
import { markTutorialSeen } from '../../../core/tutorial.ts'
import type { Services } from '../../services.ts'
import { usePlayerResource } from '../../usePlayerResource.ts'
import { HowToScreen } from './HowToScreen.tsx'

export type PracticeTarget = { kind: 'game'; target: string; replay: boolean } | { kind: 'pack' }

/** Beginner level 1 when the catalog has it open (a solved one opens as a replay); otherwise the Beginner pack. */
export function practiceTarget(catalog: { puzzles: CatalogItem[]; progress: SavedProgress[] } | null): PracticeTarget {
  const first = catalog?.puzzles.find(item => item.campaignPack === 'BEGINNER' && item.campaignLevel === 1)
  const state = first && catalog ? levelState(first, catalog.progress) : 'locked'
  return first && state !== 'locked' ? { kind: 'game', target: first.id, replay: state === 'solved' } : { kind: 'pack' }
}

/** The How to play route: any way of leaving it (close, practice, back gesture) marks it seen for this player. */
export function HowToRoute({ services, card, onClose, onPractice }: { services: Services; card?: number; onClose: () => void; onPractice: (target: PracticeTarget) => void }) {
  // A route pushed on top (e.g. a deep link opening Game) stops the demo's autoplay and progress bar.
  const focused = useIsFocused()
  const campaign = usePlayerResource(services, '/puzzles/campaign', campaignResponseSchema.shape.data)
  useEffect(() => {
    const owner = services.runtime.getSnapshot().identity?.id
    // A failed write only means the tutorial may show once more; it must never block the app.
    return () => { if (owner) void markTutorialSeen(services.runtime.store, owner).catch(() => undefined) }
  }, [services])
  return <HowToScreen initialCard={card} focused={focused} onClose={onClose} onPractice={() => onPractice(practiceTarget(campaign.data))} />
}

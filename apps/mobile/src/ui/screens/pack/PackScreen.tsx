import React from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { campaignResponseSchema } from '@scorelogic/contracts'
import { Button, IconButton, ScoreboardStrip, Txt, useToast } from '../../kit/index.ts'
import { duration } from '../../../core/player.ts'
import { bestStarsFor, levelState, packSummary, type CatalogItem, type LevelState } from '../../../core/game-view.ts'
import type { CampaignPack } from '../../navigation/RootStack.tsx'
import type { Services } from '../../services.ts'
import { color, space } from '../../theme/tokens.ts'
import { useTopInset } from '../../topInset.tsx'
import { usePlayerResource } from '../../usePlayerResource.ts'
import { packName } from '../home/PackRow.tsx'
import { LevelGrid } from './LevelGrid.tsx'
import { LevelGridSkeleton } from '../states/LoadingSkeletons.tsx'
import { SectionError } from '../states/SectionError.tsx'

const blurb: Record<CampaignPack, string> = {
  BEGINNER: 'Scorelines with extra help', EASY: 'Fewer givens, same scorelines', MEDIUM: 'Where deduction gets real', HARD: 'Tight tables, little help', EXPERT: 'The toughest tables',
}

/** Level grid for one pack (spec 8.3). Locked levels explain themselves; they never open a puzzle. A solved level opens as a replay. */
export function PackScreen({ services, pack, onBack, onGame }: { services: Services; pack: CampaignPack; onBack: () => void; onGame: (target: string, replay?: boolean) => void }) {
  const top = useTopInset()
  const toast = useToast()
  const bottom = useSafeAreaInsets().bottom
  const campaign = usePlayerResource(services, '/puzzles/campaign', campaignResponseSchema.shape.data)
  const puzzles = campaign.data?.puzzles ?? [], saved = campaign.data?.progress ?? []
  const levels = puzzles.filter(item => item.campaignPack === pack).sort((a, b) => a.campaignLevel - b.campaignLevel)
  const summary = packSummary(pack, puzzles, saved)
  const states = new Map<string, LevelState>(levels.map(item => [item.id, levelState(item, saved, summary.next?.id ?? null)]))
  const stars = new Map(levels.map(item => [item.id, bestStarsFor(item, saved)]))
  const locked = (item: CatalogItem) => {
    const before = item.campaignLevel - 1
    toast.show(before < 1 ? 'This level is not available yet.' : `Solve level ${before} in this pack to unlock level ${item.campaignLevel}. Revealing an answer does not unlock the next level.`)
  }
  return (
    <View testID="pack-screen" style={styles.screen}>
      <View testID="pack-header" style={[styles.header, { paddingTop: top + space(2) }]}>
        <IconButton icon="back" label="Back" onPress={onBack} />
        <View style={styles.titles}>
          <Txt variant="title" accessibilityRole="header">{packName(pack)}</Txt>
          <Txt variant="body" color={color.muted}>{blurb[pack]}</Txt>
        </View>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <ScoreboardStrip tone="board" items={[
          { label: 'Solved', value: `${summary.solved}/30` },
          { label: 'Best', value: duration(summary.best) },
          { label: 'Left', value: String(summary.left) },
        ]} />
        {levels.length
          ? <LevelGrid levels={levels} states={states} stars={stars} onOpen={item => onGame(item.id, states.get(item.id) === 'solved')} onLocked={locked} />
          : campaign.error ? <SectionError message="Levels did not load." hint="Check your connection." onRetry={campaign.refresh} />
          : campaign.loading ? <LevelGridSkeleton /> : <Txt variant="body" color={color.muted}>These levels are temporarily unavailable.</Txt>}
        <View style={styles.legend} accessible={false} importantForAccessibility="no-hide-descendants">
          <Txt variant="body" color={color.muted}>■ Solved</Txt><Txt variant="body" color={color.muted}>□ Next</Txt><Txt variant="body" color={color.faintSoft}>■ Locked</Txt>
        </View>
      </ScrollView>
      <View style={[styles.cta, { paddingBottom: Math.max(bottom, space(4)) }]}>
        <Button title={summary.next ? `Play level ${summary.next.campaignLevel}` : levels.length ? 'No level to play yet' : 'Play'} variant="primary" disabled={!summary.next} onPress={() => { if (summary.next) onGame(summary.next.id, states.get(summary.next.id) === 'solved') }} />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.paper },
  header: { flexDirection: 'row', alignItems: 'center', gap: space(3), paddingHorizontal: space(3), paddingBottom: space(2) },
  titles: { flex: 1 },
  content: { paddingHorizontal: space(3), paddingBottom: space(4), gap: space(3), width: '100%', maxWidth: 560, alignSelf: 'center' },
  legend: { flexDirection: 'row', gap: space(3), paddingHorizontal: space(1) },
  cta: { paddingHorizontal: space(3), paddingTop: space(2), width: '100%', maxWidth: 560, alignSelf: 'center' },
})

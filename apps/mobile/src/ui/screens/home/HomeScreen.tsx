import React, { useEffect, useState, useSyncExternalStore } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { useIsFocused } from '@react-navigation/native'
import { campaignResponseSchema, puzzleDataSchema } from '@scorelogic/contracts'
import { Card, IconButton, Txt } from '../../kit/index.ts'
import { packOrder } from '../../../core/player.ts'
import { continueTarget, packSummary, type ContinueTarget } from '../../../core/game-view.ts'
import { hasUnknownCatalogItems } from '../../../core/puzzle.ts'
import type { PuzzleData } from '../../../core/types.ts'
import type { CampaignPack } from '../../navigation/RootStack.tsx'
import type { Services } from '../../services.ts'
import { color, space } from '../../theme/tokens.ts'
import { useTopInset } from '../../topInset.tsx'
import { usePlayerResource } from '../../usePlayerResource.ts'
import { ContinueCard } from './ContinueCard.tsx'
import { DailyCard } from './DailyCard.tsx'
import { PackRow } from './PackRow.tsx'
import { HomeSkeleton } from '../states/LoadingSkeletons.tsx'
import { SectionError } from '../states/SectionError.tsx'

type Props = {
  services: Services
  onStats: () => void
  onAccount: () => void
  onGame: (target: string) => void
  onPack: (pack: CampaignPack) => void
  onSolved: (puzzleId: string) => void
}

/** Home hub (spec 8.2). Everything here is a preview: no attempt starts until the player opens a board. */
export function HomeScreen({ services, onStats, onAccount, onGame, onPack, onSolved }: Props) {
  const top = useTopInset()
  const focused = useIsFocused()
  const owner = useSyncExternalStore(services.runtime.subscribe, services.runtime.getSnapshot).identity
  const daily = usePlayerResource(services, '/puzzles/daily', puzzleDataSchema)
  const campaign = usePlayerResource(services, '/puzzles/campaign', campaignResponseSchema.shape.data)
  const [resume, setResume] = useState<ContinueTarget | null>(null)
  const dailyData = daily.data, catalogData = campaign.data

  // Re-read the local drafts whenever Home shows again or its data refreshes, so Continue follows what was just played.
  useEffect(() => {
    if (!owner || !focused) return
    let live = true
    void (async () => {
      const drafts = await services.runtime.store.drafts(owner.id)
      const cached = new Map<string, PuzzleData>()
      for (const draft of drafts) {
        const saved = await services.runtime.store.getPuzzle(owner.id, draft.puzzleId)
        if (saved) cached.set(draft.puzzleId, saved.data)
      }
      if (live) setResume(continueTarget(drafts, catalogData?.puzzles ?? [], dailyData, cached))
    })().catch(error => services.runtime.report(error))
    return () => { live = false }
  }, [services, owner, focused, dailyData, catalogData])

  const puzzles = catalogData?.puzzles ?? [], saved = catalogData?.progress ?? []
  const counts = packOrder.map(pack => (catalogData ? packSummary(pack, puzzles, saved).solved : null))
  const total = counts.reduce<number>((sum, value) => sum + (value ?? 0), 0)
  const dailyCard = <DailyCard daily={dailyData} wide={!resume} onPlay={() => onGame('daily')} onOpenSolved={() => dailyData && onSolved(dailyData.puzzle.id)} />

  return (
    <View testID="home-screen" style={styles.screen}>
      <View testID="home-header" style={[styles.header, { paddingTop: top + space(2) }]}>
        <Txt variant="title" accessibilityRole="header" weight={800}>scorelogic</Txt>
        <View style={styles.buttons}>
          <IconButton icon="stats" label="Stats" onPress={onStats} />
          <IconButton icon="account" label="Account" onPress={onAccount} />
        </View>
      </View>
      {!dailyData && !catalogData && (daily.loading || campaign.loading) && !daily.error && !campaign.error ? <ScrollView contentContainerStyle={styles.content}><HomeSkeleton /></ScrollView> : (
      <ScrollView contentContainerStyle={styles.content}>
        {resume
          ? <View style={styles.duo}><ContinueCard item={resume} onResume={() => onGame(resume.target)} />{dailyCard}</View>
          : dailyCard}
        {daily.error && !dailyData ? <SectionError message="Daily puzzle did not load." hint="Check your connection." onRetry={daily.refresh} /> : null}
        <View style={styles.label}>
          <Txt variant="label" color={color.muted}>Campaign</Txt>
          <Txt variant="label" color={color.muted} style={styles.num}>{catalogData ? `${total} / 150` : ''}</Txt>
        </View>
        <Card style={styles.packs}>
          {packOrder.map((pack, index) => <PackRow key={pack} pack={pack} solved={counts[index]} last={index === packOrder.length - 1} onPress={() => onPack(pack)} />)}
        </Card>
        {hasUnknownCatalogItems(puzzles) && <Txt variant="label" color={color.muted}>Some levels need a newer version of ScoreLogic.</Txt>}
      </ScrollView>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.paper },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space(4), paddingBottom: space(2) },
  buttons: { flexDirection: 'row', gap: space(2) },
  content: { paddingHorizontal: space(3), paddingBottom: space(6), gap: space(3), width: '100%', maxWidth: 560, alignSelf: 'center' },
  duo: { flexDirection: 'row', gap: space(2.5) },
  label: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: space(1), marginTop: space(1) },
  num: { fontVariant: ['tabular-nums'] },
  packs: { padding: 0, overflow: 'hidden' },
})

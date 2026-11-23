import React, { useEffect, useRef, useState } from 'react'
import { ScrollView, StyleSheet, View, useWindowDimensions, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Button, IconButton, Txt } from '../../kit/index.ts'
import { useReducedMotionPreference } from '../../motion/useReducedMotion.ts'
import { color, space } from '../../theme/tokens.ts'
import { useTopInset } from '../../topInset.tsx'
import { FixturesArt, MatchesArt, TableArt, ToolsArt } from './Illustrations.tsx'
import { SolvingDemo } from './SolvingDemo.tsx'
import type { Motion } from './motion.ts'

export const CARD_COUNT = 5
const DEMO = 3

const copy: { title: string; body: string }[] = [
  { title: 'Four teams. Six matches.', body: 'Every team played every other team once. You need to find all six scores.' },
  { title: 'The final table is your clue.', body: 'It shows how many games each team won, drew and lost, and how many goals they scored and let in.' },
  { title: 'Fill the empty boxes.', body: 'Some scores are given (dark boxes). Find the rest so the table comes true.' },
  { title: 'Watch it solved.', body: '' },
  { title: 'Your turn.', body: 'Write small notes when you’re unsure. Stuck? A hint opens one box. Press Check when every box is full.' },
]

/** Clamp a requested card (studio `card=4` is 1-based there, 0-based here). */
export const clampCard = (card: number | undefined) => Math.min(CARD_COUNT - 1, Math.max(0, Math.floor(card ?? 0)))

/**
 * How to play (mockup 09-how-to-play-v2): five cards in a horizontal pager. Swipe or use the bottom button;
 * the close button leaves at any time. Off-screen cards are hidden from screen readers.
 */
export function HowToScreen({ initialCard = 0, onClose, onPractice }: { initialCard?: number; onClose: () => void; onPractice: () => void }) {
  const { width } = useWindowDimensions()
  const preference = useReducedMotionPreference()
  const motion: Motion = { reduced: preference.reduced, ready: preference.resolved }
  const top = useTopInset(), bottom = useSafeAreaInsets().bottom
  const start = clampCard(initialCard)
  const [index, setIndex] = useState(start)
  const [seen, setSeen] = useState<ReadonlySet<number>>(() => new Set([start]))
  const pager = useRef<React.ComponentRef<typeof ScrollView>>(null), shown = useRef(start), goal = useRef<number | null>(null)

  const select = (page: number) => {
    shown.current = page
    setIndex(page)
    setSeen(previous => (previous.has(page) ? previous : new Set([...previous, page])))
  }
  const go = (page: number) => {
    goal.current = page
    select(page)
    pager.current?.scrollTo({ x: page * width, animated: !motion.reduced })
  }
  // Keep the visible card when the width changes (rotation, split screen, web resize).
  useEffect(() => { pager.current?.scrollTo({ x: shown.current * width, animated: false }) }, [width])

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const x = event.nativeEvent.contentOffset.x
    if (goal.current !== null) { if (Math.abs(x - goal.current * width) < 2) goal.current = null; return }
    const page = Math.max(0, Math.min(CARD_COUNT - 1, Math.round(x / width)))
    if (page !== shown.current) select(page)
  }

  const lastCard = index === CARD_COUNT - 1
  const cta = index === 2 ? 'Watch how it’s solved' : lastCard ? 'Try a practice puzzle' : 'Next'
  const art = (page: number) => page === 0 ? <MatchesArt shown={seen.has(0)} motion={motion} />
    : page === 1 ? <TableArt shown={seen.has(1)} motion={motion} />
    : page === 2 ? <FixturesArt />
    : page === 4 ? <ToolsArt /> : null

  return (
    <View testID="howto-screen" style={styles.screen}>
      <View style={[styles.top, { paddingTop: top + space(2) }]}>
        <Txt testID="howto-step" variant="label" weight={800} color={color.muted} accessibilityLabel={`Card ${index + 1} of ${CARD_COUNT}${index === DEMO ? ', solving demo' : ''}`}>{`${index + 1} of ${CARD_COUNT}${index === DEMO ? ' · solving' : ''}`}</Txt>
        <IconButton icon="close" label="Close How to play" onPress={onClose} />
      </View>
      <ScrollView
        ref={pager}
        testID="howto-pager"
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        contentOffset={{ x: start * width, y: 0 }}
        onScroll={onScroll}
        scrollEventThrottle={16}
        style={styles.flex}
      >
        {copy.map((card, page) => (
          <View key={card.title} testID={`howto-card-${page + 1}`} style={{ width }} importantForAccessibility={page === index ? 'auto' : 'no-hide-descendants'} accessibilityElementsHidden={page !== index}>
            <ScrollView contentContainerStyle={styles.page}>
              {page === DEMO
                ? <SolvingDemo active={index === DEMO} reduced={motion.reduced} />
                : <>
                  {art(page)}
                  <View style={styles.body}>
                    <Txt variant="title" accessibilityRole="header" style={styles.title}>{card.title}</Txt>
                    <Txt variant="body" color={color.muted} style={styles.text}>{card.body}</Txt>
                  </View>
                </>}
            </ScrollView>
          </View>
        ))}
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: Math.max(bottom, space(4)) }]}>
        <View style={styles.dots} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          {copy.map((card, page) => <View key={card.title} style={[styles.dot, page === index && styles.dotOn]} />)}
        </View>
        <Button title={cta} variant={lastCard ? 'lime' : 'primary'} onPress={() => (lastCard ? onPractice() : go(index + 1))} />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.paper },
  flex: { flex: 1 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space(4), paddingBottom: space(1) },
  page: { flexGrow: 1, paddingHorizontal: space(3.5), paddingTop: space(2), paddingBottom: space(4), width: '100%', maxWidth: 480, alignSelf: 'center' },
  body: { paddingHorizontal: space(1.5), paddingTop: space(3.5), gap: space(2) },
  title: { fontSize: 22, lineHeight: 26 },
  text: { fontSize: 15, lineHeight: 22 },
  footer: { paddingHorizontal: space(3.5), paddingTop: space(2), gap: space(3), width: '100%', maxWidth: 480, alignSelf: 'center' },
  dots: { flexDirection: 'row', gap: space(1.5), justifyContent: 'center' },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: color.mintEdge },
  dotOn: { width: 20, backgroundColor: color.field },
})

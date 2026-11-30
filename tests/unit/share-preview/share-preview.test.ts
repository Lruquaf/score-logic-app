import type { PuzzlePublicDTO } from '@/lib/contracts/puzzle'
import {
  sampleCampaignPuzzlePrivate,
  sampleDailyPuzzlePrivate,
  sampleDailyPuzzlePublic
} from '@/lib/fixtures/samplePuzzle'
import { loadDailySharePreview, loadPuzzleSharePreview, type SharePreviewDependencies } from '@/lib/share-preview/load'
import {
  buildPuzzleShareMetadata,
  canonicalShareImageSearch,
  getSiteMetadataBase,
  puzzleShareImagePath,
  resolveMetadataBase
} from '@/lib/share-preview/metadata'
import {
  buildPuzzleSharePreview,
  formatShareChallenge,
  parseShareChallenge,
  sharePreviewLabel
} from '@/lib/share-preview/model'

const PREVIEW_KEYS = ['difficulty', 'label', 'puzzleId', 'table']
const ROW_KEYS = ['code', 'drawn', 'goalsAgainst', 'goalsFor', 'lost', 'name', 'played', 'points', 'position', 'won']

function deps(overrides: Partial<SharePreviewDependencies> = {}): SharePreviewDependencies {
  return {
    getPuzzle: async (id) => (id === sampleDailyPuzzlePublic.id ? sampleDailyPuzzlePublic : null),
    getDailyPuzzle: async () => sampleDailyPuzzlePublic,
    isTableVisible: async () => true,
    today: () => '2026-11-23',
    ...overrides
  }
}

describe('share preview labels', () => {
  it('formats daily, campaign and practice labels', () => {
    expect(sharePreviewLabel({ dailyDate: '2026-11-22', campaignPack: null, campaignLevel: null })).toBe('Daily · 22 Nov 2026')
    expect(sharePreviewLabel({ dailyDate: null, campaignPack: 'BEGINNER', campaignLevel: 9 })).toBe('Beginner · Level 9')
    expect(sharePreviewLabel({ dailyDate: null, campaignPack: null, campaignLevel: null })).toBe('Practice puzzle')
  })
})

describe('parseShareChallenge', () => {
  it('accepts bounded integers', () => {
    expect(parseShareChallenge({ t: '192', h: '0' })).toEqual({ seconds: 192, hints: 0 })
    expect(parseShareChallenge({ t: '359999', h: '99' })).toEqual({ seconds: 359_999, hints: 99 })
  })

  it.each([
    [{ t: '360000', h: '0' }],
    [{ t: '2147483647', h: '0' }],
    [{ t: '192', h: '100' }],
    [{ t: '0', h: '0' }],
    [{ t: '-5', h: '0' }],
    [{ t: '1.5', h: '0' }],
    [{ t: '1e3', h: '0' }],
    [{ t: ' 12', h: '0' }],
    [{ t: '192' }],
    [{ h: '1' }],
    [{ t: ['192', '200'], h: '0' }],
    [{ t: '99999999999999999999', h: '0' }]
  ])('ignores %j', (query) => {
    expect(parseShareChallenge(query)).toBeNull()
  })

  it('words the result as a shared claim line', () => {
    expect(formatShareChallenge({ seconds: 192, hints: 0 })).toBe('Solved in 03:12 · 0 hints — beat it?')
    expect(formatShareChallenge({ seconds: 65, hints: 1 })).toBe('Solved in 01:05 · 1 hint — beat it?')
  })
})

describe('buildPuzzleSharePreview', () => {
  it('passes only public table fields to the image, even from a private DTO', () => {
    const preview = buildPuzzleSharePreview(sampleDailyPuzzlePrivate, { tableVisible: true })

    expect(Object.keys(preview).sort()).toEqual(PREVIEW_KEYS)
    expect(preview.table).toHaveLength(4)
    for (const row of preview.table ?? []) expect(Object.keys(row).sort()).toEqual(ROW_KEYS)
    const serialized = JSON.stringify(preview)
    for (const forbidden of ['solution', 'allSolutions', 'homeScore', 'awayScore', 'matches', 'initialRevealed']) {
      expect(serialized).not.toContain(forbidden)
    }
    expect(preview.table?.map((row) => row.position)).toEqual([1, 2, 3, 4])
  })

  it('hides the table for a level an anonymous visitor cannot open', () => {
    const preview = buildPuzzleSharePreview(
      { ...sampleCampaignPuzzlePrivate, campaignLevel: 9 },
      { tableVisible: false }
    )
    expect(preview).toMatchObject({ label: 'Beginner · Level 9', table: null })
  })

  it('drops the table when standings reference an unknown team', () => {
    const broken: PuzzlePublicDTO = { ...sampleDailyPuzzlePublic, teams: sampleDailyPuzzlePublic.teams.slice(1) }
    expect(buildPuzzleSharePreview(broken, { tableVisible: true }).table).toBeNull()
  })
})

describe('loadPuzzleSharePreview', () => {
  it('loads an accessible puzzle', async () => {
    const preview = await loadPuzzleSharePreview(sampleDailyPuzzlePublic.id, deps())
    expect(preview?.puzzleId).toBe(sampleDailyPuzzlePublic.id)
    expect(preview?.table).not.toBeNull()
  })

  it('falls back for invalid, unknown, future or failing lookups', async () => {
    const getPuzzle = vi.fn(async () => sampleDailyPuzzlePublic)
    expect(await loadPuzzleSharePreview('not a cuid', deps({ getPuzzle }))).toBeNull()
    expect(getPuzzle).not.toHaveBeenCalled()
    expect(await loadPuzzleSharePreview('cknotapuzzle0000000000001', deps())).toBeNull()
    expect(await loadPuzzleSharePreview(sampleDailyPuzzlePublic.id, deps({ today: () => '2026-06-16' }))).toBeNull()
    expect(
      await loadPuzzleSharePreview(
        sampleDailyPuzzlePublic.id,
        deps({ getPuzzle: async () => { throw new Error('db down') } })
      )
    ).toBeNull()
  })

  it('applies the anonymous campaign access rule', async () => {
    const preview = await loadPuzzleSharePreview(
      sampleDailyPuzzlePublic.id,
      deps({ isTableVisible: async () => false })
    )
    expect(preview?.table).toBeNull()
  })

  it('previews today’s daily for /daily', async () => {
    expect((await loadDailySharePreview(deps()))?.label).toBe('Daily · 17 Jun 2026')
    expect(await loadDailySharePreview(deps({ getDailyPuzzle: async () => null }))).toBeNull()
  })
})

describe('share metadata', () => {
  const preview = buildPuzzleSharePreview(
    { ...sampleDailyPuzzlePublic, dailyDate: '2026-11-22' },
    { tableVisible: true }
  )

  it('points Open Graph and Twitter at the puzzle image with normalized challenge values', () => {
    const metadata = buildPuzzleShareMetadata({
      preview,
      challenge: { seconds: 192, hints: 0 },
      pagePath: `/puzzles/${preview.puzzleId}`
    })
    const imagePath = `/og/puzzles/${preview.puzzleId}?t=192&h=0`

    expect(metadata.title).toBe('Daily · 22 Nov 2026')
    expect(metadata.openGraph).toMatchObject({
      title: 'ScoreLogic · Daily · 22 Nov 2026 — Can you rebuild the scores?',
      url: `/puzzles/${preview.puzzleId}`,
      images: [{ url: imagePath, width: 1200, height: 630 }]
    })
    expect(metadata.twitter).toMatchObject({ card: 'summary_large_image', images: [{ url: imagePath }] })
    expect(String(metadata.description)).toContain('Solved in 03:12 · 0 hints')
  })

  it('omits challenge params when there is no valid claim', () => {
    expect(puzzleShareImagePath('abc', null)).toBe('/og/puzzles/abc')
  })

  it.each([
    ['', ''],
    ['?t=192&h=0', '?t=192&h=0'],
    ['?h=0&t=192', '?t=192&h=0'],
    ['?t=0192&h=00', '?t=192&h=0'],
    ['?t=192&h=0&x=1', '?t=192&h=0'],
    ['?v=1', ''],
    ['?t=192', ''],
    ['?t=999999&h=0', ''],
    ['?t=192&t=193&h=0', '']
  ])('canonicalizes image query %s to %s', (search, expected) => {
    expect(canonicalShareImageSearch(new URLSearchParams(search))).toBe(expected)
  })

  it('derives metadataBase from the configured public origin only', () => {
    expect(resolveMetadataBase('https://scorelogic.example/some/path')?.href).toBe('https://scorelogic.example/')
    expect(resolveMetadataBase(null)).toBeUndefined()
    expect(resolveMetadataBase('not a url')).toBeUndefined()
    expect(resolveMetadataBase('ftp://example.com')).toBeUndefined()
    expect(getSiteMetadataBase({ AUTH_URL: ' ', NEXTAUTH_URL: 'https://next.example/x' })?.origin).toBe('https://next.example')
    expect(getSiteMetadataBase({ AUTH_URL: 'https://auth.example' })?.origin).toBe('https://auth.example')
    expect(getSiteMetadataBase({})).toBeUndefined()
  })
})

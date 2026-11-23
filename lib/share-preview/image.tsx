import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { ReactElement, ReactNode } from 'react'
import { ImageResponse } from 'next/og'

import { SHARE_IMAGE_SIZE } from './metadata'
import {
  SHARE_CTA,
  SHARE_TAGLINE,
  formatShareChallengeResult,
  type PuzzleSharePreview,
  type ShareChallenge
} from './model'

// Green scorebook palette shared with the native redesign.
const color = {
  boardTop: '#1C543D',
  boardBottom: '#123A2A',
  lime: '#D1EB9B',
  paper: '#EEF4EA',
  ink: '#142E24',
  forest: '#174B36',
  label: '#8FBF8A',
  rowLine: 'rgba(209, 235, 155, 0.14)',
  tile: 'rgba(209, 235, 155, 0.12)'
}
const FONT = 'Figtree'
const STAT_KEYS = ['played', 'won', 'drawn', 'lost', 'goalsFor', 'goalsAgainst'] as const
const STAT_HEADERS = ['P', 'W', 'D', 'L', 'GF', 'GA']

let fontsPromise: Promise<{ name: string; data: Buffer; weight: 400 | 600; style: 'normal' }[]> | null = null

// Fonts are copied from apps/mobile (OFL) into assets/og so the web build
// and the standalone trace own them; read once per process.
function loadFonts() {
  fontsPromise ??= Promise.all([
    readFile(join(process.cwd(), 'assets/og/Figtree-Regular.otf')),
    readFile(join(process.cwd(), 'assets/og/Figtree-SemiBold.otf'))
  ]).then(([regular, semiBold]) => [
    { name: FONT, data: regular, weight: 400, style: 'normal' },
    { name: FONT, data: semiBold, weight: 600, style: 'normal' }
  ])
  fontsPromise.catch(() => {
    fontsPromise = null
  })
  return fontsPromise
}

function Wordmark() {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
      <div
        style={{
          display: 'flex',
          width: 44,
          height: 44,
          borderRadius: 12,
          background: color.forest,
          alignItems: 'center',
          justifyContent: 'center',
          color: color.lime,
          fontSize: 26,
          fontWeight: 600
        }}
      >
        S
      </div>
      <div style={{ display: 'flex', fontSize: 34, fontWeight: 600, color: color.ink, letterSpacing: -0.5 }}>
        scorelogic
      </div>
    </div>
  )
}

function Board({ children, width }: { children: ReactNode; width: number }) {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        width,
        height: '100%',
        padding: '38px 40px',
        borderRadius: 32,
        backgroundImage: `linear-gradient(160deg, ${color.boardTop}, ${color.boardBottom})`,
        color: color.paper
      }}
    >
      {children}
    </div>
  )
}

function Chip({ children, dark = false }: { children: ReactNode; dark?: boolean }) {
  return (
    <div
      style={{
        display: 'flex',
        padding: '8px 18px',
        borderRadius: 999,
        fontSize: 24,
        fontWeight: 600,
        background: dark ? color.forest : 'rgba(23, 75, 54, 0.10)',
        color: dark ? color.lime : color.forest
      }}
    >
      {children}
    </div>
  )
}

function DigitTile({ value, size = 56, muted = false }: { value: string; size?: number; muted?: boolean }) {
  return (
    <div
      style={{
        display: 'flex',
        width: size,
        height: size,
        borderRadius: size * 0.24,
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: size * 0.56,
        fontWeight: 600,
        background: muted ? color.tile : color.lime,
        color: muted ? color.label : color.ink
      }}
    >
      {value}
    </div>
  )
}

function Frame({ left, right, rightWidth }: { left: ReactNode; right: ReactNode; rightWidth: number }) {
  return (
    <div
      style={{
        display: 'flex',
        width: '100%',
        height: '100%',
        padding: 44,
        gap: 44,
        background: color.paper,
        fontFamily: FONT
      }}
    >
      {left}
      <Board width={rightWidth}>{right}</Board>
    </div>
  )
}

// Satori lays out fragments as rows, so columns are always explicit flex boxes.
function Column({ children, spread = false }: { children: ReactNode; spread?: boolean }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, justifyContent: spread ? 'space-between' : 'flex-start' }}>
      {children}
    </div>
  )
}

function BoardHeading({ children }: { children: ReactNode }) {
  return (
    <div style={{ display: 'flex', fontSize: 20, fontWeight: 600, letterSpacing: 3, color: color.label }}>
      {children}
    </div>
  )
}

function MatchRow({ home, away, scores }: { home: string; away: string; scores: [string, string] }) {
  const known = scores.map((value) => value !== '?')
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
      <div style={{ display: 'flex', width: 92, fontSize: 30, fontWeight: 600, justifyContent: 'flex-end' }}>{home}</div>
      <DigitTile value={scores[0]} muted={!known[0]} />
      <div style={{ display: 'flex', fontSize: 30, color: color.label }}>–</div>
      <DigitTile value={scores[1]} muted={!known[1]} />
      <div style={{ display: 'flex', width: 92, fontSize: 30, fontWeight: 600 }}>{away}</div>
    </div>
  )
}

/** Site-wide card. Scores shown are decorative and belong to no puzzle. */
export function BrandCard() {
  return (
    <Frame
      rightWidth={520}
      left={
        <Column spread>
          <Wordmark />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
            <div style={{ display: 'flex', fontSize: 66, fontWeight: 600, lineHeight: 1.05, color: color.ink, letterSpacing: -1.5 }}>
              {SHARE_TAGLINE}
            </div>
            <div style={{ display: 'flex', fontSize: 28, color: color.forest }}>
              Daily football logic puzzles. No guessing, just deduction.
            </div>
          </div>
          <div style={{ display: 'flex', gap: 12 }}>
            <Chip dark>Daily puzzle</Chip>
            <Chip>Campaign packs</Chip>
          </div>
        </Column>
      }
      right={
        <Column>
          <BoardHeading>FULL TIME</BoardHeading>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 22, marginTop: 34 }}>
            <MatchRow home="NOR" away="SUD" scores={['2', '1']} />
            <MatchRow home="EST" away="WES" scores={['?', '?']} />
            <MatchRow home="NOR" away="EST" scores={['0', '?']} />
            <MatchRow home="SUD" away="WES" scores={['?', '3']} />
          </div>
          <div style={{ display: 'flex', marginTop: 'auto', fontSize: 22, color: color.label }}>
            Every scoreline, deduced.
          </div>
        </Column>
      }
    />
  )
}

function StatCell({ children, strong = false }: { children: ReactNode; strong?: boolean }) {
  return (
    <div
      style={{
        display: 'flex',
        width: strong ? 64 : 48,
        justifyContent: 'center',
        fontSize: 28,
        fontWeight: strong ? 600 : 400,
        color: strong ? color.lime : color.paper
      }}
    >
      {children}
    </div>
  )
}

function FinalTable({ rows }: { rows: NonNullable<PuzzleSharePreview['table']> }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', marginTop: 22 }}>
      <div style={{ display: 'flex', alignItems: 'center', paddingBottom: 12, fontSize: 20, fontWeight: 600, color: color.label }}>
        <div style={{ display: 'flex', flex: 1 }}>TEAM</div>
        {STAT_HEADERS.map((header) => (
          <div key={header} style={{ display: 'flex', width: 48, justifyContent: 'center' }}>{header}</div>
        ))}
        <div style={{ display: 'flex', width: 64, justifyContent: 'center' }}>PTS</div>
      </div>
      {rows.map((row) => (
        <div
          key={row.position}
          style={{ display: 'flex', alignItems: 'center', height: 74, borderTop: `1px solid ${color.rowLine}` }}
        >
          <div style={{ display: 'flex', flex: 1, alignItems: 'center', gap: 16, overflow: 'hidden' }}>
            <div style={{ display: 'flex', width: 22, fontSize: 24, color: color.label }}>{row.position}</div>
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <div style={{ display: 'flex', fontSize: 28, fontWeight: 600, lineHeight: 1.1 }}>{row.code}</div>
              <div style={{ display: 'flex', fontSize: 17, color: color.label, maxWidth: 170, overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>
                {row.name}
              </div>
            </div>
          </div>
          {STAT_KEYS.map((key) => (
            <StatCell key={key}>{row[key]}</StatCell>
          ))}
          <StatCell strong>
            <div
              style={{
                display: 'flex',
                minWidth: 52,
                height: 46,
                borderRadius: 12,
                alignItems: 'center',
                justifyContent: 'center',
                background: color.lime,
                color: color.ink
              }}
            >
              {row.points}
            </div>
          </StatCell>
        </div>
      ))}
    </div>
  )
}

function LockedTable({ label }: { label: string }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, marginTop: 22, gap: 14 }}>
      {[0, 1, 2, 3].map((row) => (
        <div key={row} style={{ display: 'flex', alignItems: 'center', gap: 16, height: 62 }}>
          <div style={{ display: 'flex', width: 140, height: 22, borderRadius: 11, background: color.tile }} />
          <div style={{ display: 'flex', flex: 1 }} />
          {[0, 1, 2, 3].map((cell) => (
            <DigitTile key={cell} value="?" size={44} muted />
          ))}
        </div>
      ))}
      <div style={{ display: 'flex', marginTop: 'auto', fontSize: 24, color: color.label }}>
        {`${label} unlocks as you clear the pack.`}
      </div>
    </div>
  )
}

export function PuzzleCard({ preview, challenge }: { preview: PuzzleSharePreview; challenge: ShareChallenge | null }) {
  return (
    <Frame
      rightWidth={640}
      left={
        <Column spread>
          <Wordmark />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <Chip dark>{preview.label}</Chip>
              <Chip>{preview.difficulty}</Chip>
            </div>
            <div style={{ display: 'flex', fontSize: 58, fontWeight: 600, lineHeight: 1.05, color: color.ink, letterSpacing: -1.2 }}>
              {SHARE_CTA}
            </div>
          </div>
          {challenge ? (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
                padding: '16px 20px',
                borderRadius: 18,
                border: `2px solid ${color.forest}`
              }}
            >
              <div style={{ display: 'flex', fontSize: 16, fontWeight: 600, letterSpacing: 2, color: color.forest }}>
                SHARED BY A FRIEND
              </div>
              <div style={{ display: 'flex', fontSize: 28, fontWeight: 600, color: color.ink }}>
                {formatShareChallengeResult(challenge)}
              </div>
              <div style={{ display: 'flex', fontSize: 22, color: color.forest }}>Can you beat it?</div>
            </div>
          ) : (
            <div style={{ display: 'flex', fontSize: 26, color: color.forest }}>
              Four teams. One final table. Hidden scores.
            </div>
          )}
        </Column>
      }
      right={
        <Column>
          <BoardHeading>FINAL TABLE</BoardHeading>
          {preview.table ? <FinalTable rows={preview.table} /> : <LockedTable label={preview.label} />}
        </Column>
      }
    />
  )
}

async function renderPng(node: ReactElement): Promise<ArrayBuffer> {
  // Missing font files degrade to next/og's bundled default font, not an error.
  const fonts = await loadFonts().catch(() => undefined)
  return new ImageResponse(node, { ...SHARE_IMAGE_SIZE, fonts }).arrayBuffer()
}

function pngResponse(body: ArrayBuffer, cacheControl: string) {
  return new Response(body, { headers: { 'Content-Type': 'image/png', 'Cache-Control': cacheControl } })
}

let brandPng: Promise<ArrayBuffer> | null = null

/** The brand card never changes, so it is rendered at most once per process. */
export async function brandCardResponse(cacheControl: string) {
  brandPng ??= renderPng(<BrandCard />)
  brandPng.catch(() => {
    brandPng = null
  })
  return pngResponse(await brandPng, cacheControl)
}

const MAX_MEMOIZED_PUZZLES = 100
const puzzlePngs = new Map<string, Promise<ArrayBuffer>>()

function memoizedPuzzlePng(preview: PuzzleSharePreview) {
  const existing = puzzlePngs.get(preview.puzzleId)
  if (existing) return existing
  const png = renderPng(<PuzzleCard preview={preview} challenge={null} />)
  puzzlePngs.set(preview.puzzleId, png)
  png.catch(() => puzzlePngs.delete(preview.puzzleId))
  if (puzzlePngs.size > MAX_MEMOIZED_PUZZLES) {
    const oldest = puzzlePngs.keys().next().value
    if (oldest !== undefined) puzzlePngs.delete(oldest)
  }
  return png
}

/**
 * Renders fully before responding so a rendering failure still answers with
 * the brand card instead of a broken stream. Cards without a shared claim are
 * memoized per puzzle id, whose public content does not change. Callers load
 * the preview first, so a retired puzzle never reaches this memo.
 */
export async function renderPuzzleCard(
  preview: PuzzleSharePreview,
  challenge: ShareChallenge | null,
  cacheControl: string
): Promise<Response> {
  try {
    const png = challenge
      ? await renderPng(<PuzzleCard preview={preview} challenge={challenge} />)
      : await memoizedPuzzlePng(preview)
    return pngResponse(png, cacheControl)
  } catch {
    return brandCardResponse('public, max-age=300')
  }
}

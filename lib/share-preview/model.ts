import type { Difficulty, PuzzlePublicDTO } from '@/lib/contracts/puzzle'
import { getCampaignPackConfig } from '@/lib/puzzles/campaignConfig'
import { formatDuration } from '@/lib/utils/format'

/**
 * Everything a link preview may show about a puzzle. Built only from public
 * puzzle fields: never solutions, revealed scores or a player's inputs.
 */
export interface ShareTableRow {
  position: number
  code: string
  name: string
  played: number
  won: number
  drawn: number
  lost: number
  goalsFor: number
  goalsAgainst: number
  points: number
}

export interface PuzzleSharePreview {
  puzzleId: string
  label: string
  difficulty: string
  /** Null when an anonymous visitor could not open the puzzle (locked level). */
  table: ShareTableRow[] | null
}

/** Unverified bragging values from the shared link, shown as the sharer's claim. */
export interface ShareChallenge {
  seconds: number
  hints: number
}

export const SHARE_CTA = 'Can you rebuild the scores?'
export const SHARE_TAGLINE = 'Rebuild the scores from the final table'
export const SHARE_DESCRIPTION =
  'Four teams, one final table, hidden scorelines. Work out every result with pure logic.'
/** Bump to make chat apps refetch previews after a visual change. */
export const SHARE_IMAGE_VERSION = '1'

const MAX_SECONDS = 2_147_483_647
const MAX_HINTS = 99
const DIFFICULTY_LABELS: Record<Difficulty, string> = {
  EASY: 'Easy',
  MEDIUM: 'Medium',
  HARD: 'Hard'
}
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

type SearchParamValue = string | string[] | null | undefined

function parseBoundedInteger(value: SearchParamValue, minimum: number, maximum: number) {
  if (typeof value !== 'string' || !/^\d{1,10}$/.test(value)) return null
  const parsed = Number(value)
  return parsed >= minimum && parsed <= maximum ? parsed : null
}

/** Accepts `?t=<seconds>&h=<hints>`; anything malformed drops the whole claim. */
export function parseShareChallenge(query: { t?: SearchParamValue; h?: SearchParamValue }): ShareChallenge | null {
  const seconds = parseBoundedInteger(query.t, 1, MAX_SECONDS)
  const hints = parseBoundedInteger(query.h, 0, MAX_HINTS)
  return seconds === null || hints === null ? null : { seconds, hints }
}

export function formatShareChallengeResult(challenge: ShareChallenge) {
  return `Solved in ${formatDuration(challenge.seconds)} · ${challenge.hints} ${challenge.hints === 1 ? 'hint' : 'hints'}`
}

export function formatShareChallenge(challenge: ShareChallenge) {
  return `${formatShareChallengeResult(challenge)} — beat it?`
}

function formatDailyDate(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  const month = match ? MONTHS[Number(match[2]) - 1] : undefined
  return match && month ? `${Number(match[3])} ${month} ${match[1]}` : value
}

export function sharePreviewLabel(
  puzzle: Pick<PuzzlePublicDTO, 'dailyDate' | 'campaignPack' | 'campaignLevel'>
) {
  if (puzzle.dailyDate) return `Daily · ${formatDailyDate(puzzle.dailyDate)}`
  if (puzzle.campaignPack && puzzle.campaignLevel) {
    return `${getCampaignPackConfig(puzzle.campaignPack).title} · Level ${puzzle.campaignLevel}`
  }
  return 'Practice puzzle'
}

function buildTable(puzzle: Pick<PuzzlePublicDTO, 'teams' | 'standings'>): ShareTableRow[] | null {
  const teams = new Map(puzzle.teams.map((team) => [team.id, team]))
  const rows: ShareTableRow[] = []
  for (const standing of [...puzzle.standings].sort((a, b) => a.position - b.position)) {
    const team = teams.get(standing.teamId)
    if (!team) return null
    rows.push({
      position: standing.position,
      code: team.code,
      name: team.nameEn,
      played: standing.played,
      won: standing.won,
      drawn: standing.drawn,
      lost: standing.lost,
      goalsFor: standing.goalsFor,
      goalsAgainst: standing.goalsAgainst,
      points: standing.points
    })
  }
  return rows.length > 0 ? rows : null
}

export function buildPuzzleSharePreview(
  puzzle: Pick<
    PuzzlePublicDTO,
    'id' | 'dailyDate' | 'campaignPack' | 'campaignLevel' | 'effectiveDifficulty' | 'teams' | 'standings'
  >,
  options: { tableVisible: boolean }
): PuzzleSharePreview {
  return {
    puzzleId: puzzle.id,
    label: sharePreviewLabel(puzzle),
    difficulty: DIFFICULTY_LABELS[puzzle.effectiveDifficulty] ?? 'Puzzle',
    table: options.tableVisible ? buildTable(puzzle) : null
  }
}

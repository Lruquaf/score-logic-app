import { CAMPAIGN_PACK_VALUES, PROGRESS_STATUS_VALUES, PUZZLE_MODE_VALUES, isKnown } from '@scorelogic/contracts'
import type { Draft, Progress, Puzzle, Snapshot, Side, Scores } from './types.ts'

export function emptySnapshot(puzzle: Puzzle): Snapshot {
  const inputs: Scores = Object.fromEntries(puzzle.matches.map(match => [match.id, { home: null, away: null }]))
  for (const given of puzzle.initialRevealedMatches) inputs[given.id] = { home: given.homeScore, away: given.awayScore }
  return {
    puzzleId: puzzle.id, inputs, outcomes: {}, notes: {}, completedMatchIds: [],
    revealedMatchIds: [], revealedCells: [], hintsUsed: 0, hintTypes: [],
    answerRevealed: false, answerRevealedAt: null, startedAt: null,
    updatedAt: new Date().toISOString(), lastSubmittedAt: null, elapsedTimeSec: 0
  }
}

export function source(puzzle: Puzzle, snapshot: Snapshot, matchId: string, side: Side) {
  if (puzzle.initialRevealedMatches.some(match => match.id === matchId)) return 'given'
  if (snapshot.answerRevealed) return 'answer'
  if (snapshot.revealedMatchIds.includes(matchId) || snapshot.revealedCells.some(cell => cell.matchId === matchId && cell.side === side)) return 'hint'
  return 'entry'
}

export function terminal(progress: Progress | null) {
  if (progress && !progress.currentAttempt && !isKnown(PROGRESS_STATUS_VALUES, progress.status)) return true
  return progress?.currentAttempt ? progress.currentAttempt.status !== 'ACTIVE' : progress?.status === 'COMPLETED' || Boolean(progress?.answerRevealed)
}

/** Preserve local editable input only; server givens/hints/terminal data win. */
export function mergeDraft(puzzle: Puzzle, progress: Progress | null, owner: string, local: Draft | null, preserveLocal = true): Draft {
  const server = progress?.currentState ?? emptySnapshot(puzzle)
  const attemptId = progress?.currentAttempt?.id ?? null
  const keep = preserveLocal && local?.owner === owner && local.puzzleId === puzzle.id && local.attemptId === attemptId && local.dirty && !terminal(progress)
  const snapshot: Snapshot = JSON.parse(JSON.stringify(server))
  if (keep) {
    snapshot.notes = JSON.parse(JSON.stringify(local.snapshot.notes))
    for (const match of puzzle.matches) {
      for (const side of ['home', 'away'] as const) {
        if (source(puzzle, server, match.id, side) === 'entry') {
          snapshot.inputs[match.id] ??= { home: null, away: null }
          snapshot.inputs[match.id][side] = local.snapshot.inputs[match.id]?.[side] ?? null
        }
      }
    }
  }
  // Givens are public immutable facts even before the first attempt is started.
  for (const given of puzzle.initialRevealedMatches) snapshot.inputs[given.id] = { home: given.homeScore, away: given.awayScore }
  snapshot.puzzleId = puzzle.id
  return { owner, puzzleId: puzzle.id, attemptId, revision: progress?.revision ?? 0, snapshot, dirty: Boolean(keep) }
}

/** The server stops a running ACTIVE segment this long after the last activity (lib/db/mappers/attempt.ts). */
export const ACTIVE_IDLE_CAP_SEC = 300
const MAX_ELAPSED_SEC = 2_147_483_647
const pad = (value: number) => value.toString().padStart(2, '0')

/**
 * Display time for the current attempt. `now` is device time shifted by `serverOffset`.
 * ACTIVE timing (contract 1.3) needs `timing.serverTime`, the meta.serverTime of the response that carried the
 * attempt: its elapsedTimeSec is the server value at that moment. A running segment (activeSince) ticks on from
 * there, at most ACTIVE_IDLE_CAP_SEC past it and never past `timing.until` (a local pause, blur or offline);
 * a paused one is static. WALL attempts keep the wall clock from startedAt.
 */
export function secondsElapsed(progress: Progress | null, snapshot: Snapshot, serverOffset: number, now = Date.now(), timing?: { serverTime: string; until?: number }) {
  const attempt = progress?.currentAttempt
  if (attempt && attempt.status !== 'ACTIVE') return attempt.elapsedTimeSec
  if (terminal(progress)) return progress?.timeTakenSec ?? snapshot.elapsedTimeSec ?? 0
  if (attempt?.timingMode === 'ACTIVE') {
    const anchor = timing ? Date.parse(timing.serverTime) : NaN
    if (!attempt.activeSince || !Number.isFinite(anchor)) return attempt.elapsedTimeSec
    const since = Date.parse(attempt.activeSince)
    const at = Math.max(anchor, Math.min(now + serverOffset, timing?.until ?? Infinity, anchor + ACTIVE_IDLE_CAP_SEC * 1000))
    // Same whole-second rounding as the server: banked + floor(segment), so the display never double counts.
    const extra = Math.max(0, Math.floor((at - since) / 1000) - Math.floor((anchor - since) / 1000))
    return Math.min(MAX_ELAPSED_SEC, attempt.elapsedTimeSec + extra)
  }
  const startedAt = attempt?.startedAt ?? snapshot.startedAt
  if (!startedAt) return snapshot.elapsedTimeSec ?? 0
  return Math.min(MAX_ELAPSED_SEC, Math.max(0, Math.floor((now + serverOffset - Date.parse(startedAt)) / 1000)))
}

/** mm:ss below an hour, h:mm:ss from an hour (49788 s -> 13:49:48). */
export function formatDuration(seconds: number) {
  const total = Math.max(0, Math.floor(seconds)), hours = Math.floor(total / 3600), minutes = Math.floor((total % 3600) / 60)
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(total % 60)}` : `${pad(minutes)}:${pad(total % 60)}`
}

export const UPDATE_REQUIRED_NOTICE = 'Update ScoreLogic to see everything in this puzzle.'

export function hasUnknownCatalogItems(puzzles: { campaignPack: string }[]) {
  return puzzles.some(item => !isKnown(CAMPAIGN_PACK_VALUES, item.campaignPack))
}

export function puzzleLabel(puzzle: Pick<Puzzle, 'mode' | 'dailyDate' | 'campaignPack' | 'campaignLevel'>) {
  if (!isKnown(PUZZLE_MODE_VALUES, puzzle.mode)) return 'Update required'
  return puzzle.mode === 'daily' ? `Daily · ${puzzle.dailyDate}` : `${puzzle.campaignPack ? puzzle.campaignPack.charAt(0) + puzzle.campaignPack.slice(1).toLowerCase() : 'Campaign'} · Level ${puzzle.campaignLevel}`
}

/** Shared result links may carry only `t` (seconds) and `h` (hints), both together, each once, digits only. */
function sharedResultQuery(params: URLSearchParams) {
  const keys = [...params.keys()]
  if (keys.length === 0) return true
  return keys.length === 2 && keys.includes('t') && keys.includes('h') && /^\d{1,10}$/.test(params.get('t')!) && /^\d{1,2}$/.test(params.get('h')!)
}

export function parsePuzzleLink(value: string, webOrigin: string, scheme: string): string | null {
  try {
    const url = new URL(value)
    const trustedWeb = url.protocol === 'https:' && url.origin === new URL(webOrigin).origin
    const trustedScheme = url.protocol === `${scheme}:`
    if ((!trustedWeb && !trustedScheme) || url.username || url.password || url.hash || !sharedResultQuery(url.searchParams)) return null
    const path = trustedScheme && url.hostname ? `/${url.hostname}${url.pathname}` : url.pathname
    const match = /^\/puzzles\/([a-zA-Z0-9_-]{1,128})\/?$/.exec(path)
    return match?.[1] ?? null
  } catch { return null }
}

export function shareInvitation(puzzle: Puzzle, progress: Progress, snapshot: Snapshot, webOrigin: string) {
  if (progress.currentAttempt?.status !== 'SOLVED') throw new Error('Only a confirmed solved attempt can be shared.')
  const time = progress.currentAttempt?.elapsedTimeSec ?? progress.timeTakenSec ?? 0
  const grid = puzzle.matches.map(match => (['home', 'away'] as const).map(side => source(puzzle, snapshot, match.id, side) === 'entry' ? '🟩' : source(puzzle, snapshot, match.id, side) === 'given' ? '⬜' : '🟦').join('')).join('\n')
  const hints = progress.currentAttempt?.hintsUsed ?? progress.hintsUsed
  const link = `${webOrigin.replace(/\/$/, '')}/puzzles/${encodeURIComponent(puzzle.id)}?t=${Math.max(0, Math.floor(time))}&h=${hints}`
  // The link goes last so chat apps build the preview card from it; the card shows this time and hint count.
  return `ScoreLogic · ${puzzleLabel(puzzle)}\n${progress.currentAttempt.kind === 'REPLAY' ? 'Replay' : 'Solved'} in ${formatDuration(time)} · ${hints} ${hints === 1 ? 'hint' : 'hints'}\n${grid}\nCan you beat it?\n${link}`
}

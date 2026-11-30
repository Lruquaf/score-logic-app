// Client-safe board checks: pure table arithmetic shared by the web store and
// the server engine. Imports only DTO types; never solver, solutions or server code.
import type { MatchPublicDTO, StandingDTO } from '@/lib/contracts/puzzle'

type Standing = StandingDTO
type Match = MatchPublicDTO

export interface ConstraintViolation {
  type: 'POINTS' | 'GOALS_FOR' | 'GOALS_AGAINST' | 'GOAL_DIFF' | 'WIN_LOSS'
  teamId: string
  message: string
  severity: 'error' | 'warning'
}

export const DEFAULT_MAX_GOALS_PER_MATCH = 6

export interface ScoreValue {
  home: number
  away: number
}

export type ScoreMap = Map<string, ScoreValue>

export interface ComputedTeamStats {
  played: number
  won: number
  drawn: number
  lost: number
  goalsFor: number
  goalsAgainst: number
  goalDiff: number
  points: number
}

export function createEmptyStats(): ComputedTeamStats {
  return {
    played: 0,
    won: 0,
    drawn: 0,
    lost: 0,
    goalsFor: 0,
    goalsAgainst: 0,
    goalDiff: 0,
    points: 0
  }
}

export function createStatsMap(standings: Standing[]): Map<string, ComputedTeamStats> {
  const stats = new Map<string, ComputedTeamStats>()

  for (const standing of standings) {
    stats.set(standing.teamId, createEmptyStats())
  }

  return stats
}

export function applyScoreToStats(
  stats: Map<string, ComputedTeamStats>,
  match: Pick<Match, 'homeTeamId' | 'awayTeamId'>,
  score: ScoreValue
) {
  const home = stats.get(match.homeTeamId)
  const away = stats.get(match.awayTeamId)

  if (!home || !away) {
    throw new Error(`Unknown team in match: ${match.homeTeamId} vs ${match.awayTeamId}`)
  }

  home.played += 1
  away.played += 1
  home.goalsFor += score.home
  home.goalsAgainst += score.away
  away.goalsFor += score.away
  away.goalsAgainst += score.home

  if (score.home > score.away) {
    home.won += 1
    home.points += 3
    away.lost += 1
  } else if (score.home < score.away) {
    away.won += 1
    away.points += 3
    home.lost += 1
  } else {
    home.drawn += 1
    away.drawn += 1
    home.points += 1
    away.points += 1
  }

  home.goalDiff = home.goalsFor - home.goalsAgainst
  away.goalDiff = away.goalsFor - away.goalsAgainst
}

export function computeStats(
  standings: Standing[],
  matches: Match[],
  scores: ReadonlyMap<string, ScoreValue>
): Map<string, ComputedTeamStats> {
  const stats = createStatsMap(standings)

  for (const match of matches) {
    const score = scores.get(match.id)
    if (!score) continue

    applyScoreToStats(stats, match, score)
  }

  return stats
}

function pushViolation(
  violations: ConstraintViolation[],
  violation: ConstraintViolation
) {
  const exists = violations.some(
    (current) =>
      current.type === violation.type &&
      current.teamId === violation.teamId &&
      current.message === violation.message
  )

  if (!exists) {
    violations.push(violation)
  }
}

function violationMessage(teamId: string, type: ConstraintViolation['type']) {
  switch (type) {
    case 'WIN_LOSS':
      return `${teamId}: Wins, draws, and losses do not match the table.`
    case 'POINTS':
      return `${teamId}: Points do not match the table.`
    case 'GOALS_FOR':
      return `${teamId}: Goals for do not match the table.`
    case 'GOALS_AGAINST':
      return `${teamId}: Goals against do not match the table.`
    case 'GOAL_DIFF':
      return `${teamId}: Goal difference does not match the table.`
  }
}

export function validatePartialSolution(
  standings: Standing[],
  matches: Match[],
  userInputs: ScoreMap,
  maxGoalsPerMatch = DEFAULT_MAX_GOALS_PER_MATCH
): ConstraintViolation[] {
  const violations: ConstraintViolation[] = []
  const computed = computeStats(standings, matches, userInputs)
  const standingMap = new Map(standings.map((standing) => [standing.teamId, standing]))

  for (const standing of standings) {
    const target = standingMap.get(standing.teamId)!
    const current = computed.get(standing.teamId)!
    const remainingMatches = target.played - current.played

    if (current.won > target.won || current.drawn > target.drawn || current.lost > target.lost) {
      pushViolation(violations, {
        type: 'WIN_LOSS',
        teamId: standing.teamId,
        message: violationMessage(standing.teamId, 'WIN_LOSS'),
        severity: 'error'
      })
    }

    if (current.points > target.points) {
      pushViolation(violations, {
        type: 'POINTS',
        teamId: standing.teamId,
        message: violationMessage(standing.teamId, 'POINTS'),
        severity: 'error'
      })
    }

    if (current.goalsFor > target.goalsFor) {
      pushViolation(violations, {
        type: 'GOALS_FOR',
        teamId: standing.teamId,
        message: violationMessage(standing.teamId, 'GOALS_FOR'),
        severity: 'error'
      })
    }

    if (current.goalsAgainst > target.goalsAgainst) {
      pushViolation(violations, {
        type: 'GOALS_AGAINST',
        teamId: standing.teamId,
        message: violationMessage(standing.teamId, 'GOALS_AGAINST'),
        severity: 'error'
      })
    }

    if (remainingMatches < 0) {
      pushViolation(violations, {
        type: 'WIN_LOSS',
        teamId: standing.teamId,
        message: violationMessage(standing.teamId, 'WIN_LOSS'),
        severity: 'error'
      })
      continue
    }

    if (target.won - current.won > remainingMatches) {
      pushViolation(violations, {
        type: 'WIN_LOSS',
        teamId: standing.teamId,
        message: violationMessage(standing.teamId, 'WIN_LOSS'),
        severity: 'error'
      })
    }

    if (target.drawn - current.drawn > remainingMatches || target.lost - current.lost > remainingMatches) {
      pushViolation(violations, {
        type: 'WIN_LOSS',
        teamId: standing.teamId,
        message: violationMessage(standing.teamId, 'WIN_LOSS'),
        severity: 'error'
      })
    }

    if (target.points - current.points > remainingMatches * 3) {
      pushViolation(violations, {
        type: 'POINTS',
        teamId: standing.teamId,
        message: violationMessage(standing.teamId, 'POINTS'),
        severity: 'error'
      })
    }

    if (target.goalsFor - current.goalsFor > remainingMatches * maxGoalsPerMatch) {
      pushViolation(violations, {
        type: 'GOALS_FOR',
        teamId: standing.teamId,
        message: violationMessage(standing.teamId, 'GOALS_FOR'),
        severity: 'error'
      })
    }

    if (target.goalsAgainst - current.goalsAgainst > remainingMatches * maxGoalsPerMatch) {
      pushViolation(violations, {
        type: 'GOALS_AGAINST',
        teamId: standing.teamId,
        message: violationMessage(standing.teamId, 'GOALS_AGAINST'),
        severity: 'error'
      })
    }

    if (remainingMatches === 0) {
      if (current.goalDiff !== target.goalDiff) {
        pushViolation(violations, {
          type: 'GOAL_DIFF',
          teamId: standing.teamId,
          message: violationMessage(standing.teamId, 'GOAL_DIFF'),
          severity: 'error'
        })
      }

      if (
        current.points !== target.points ||
        current.won !== target.won ||
        current.drawn !== target.drawn ||
        current.lost !== target.lost
      ) {
        pushViolation(violations, {
          type: 'POINTS',
          teamId: standing.teamId,
          message: violationMessage(standing.teamId, 'POINTS'),
          severity: 'error'
        })
      }
    }
  }

  return violations
}

// The How to play Analyze card: the real Analyze table's "entered / target" cells for ANT and CEL while one
// fixture (ANT–CEL) is typed in. Plain TypeScript so a Node test can check it against the demo table.
import { demoFixtures, demoTable, type DemoTeam } from './demoScript.ts'

export const analyzeColumns = ['W', 'D', 'L', 'GF', 'GA'] as const
export type AnalyzeColumn = typeof analyzeColumns[number]
export const analyzeTeams: readonly DemoTeam[] = ['ANT', 'CEL']

export type AnalyzeCell = { entered: number; target: number; tone: 'none' | 'done' | 'over' }
export type AnalyzeStep = { score: readonly [number, number] | null; caption: string; rows: { team: DemoTeam; cells: AnalyzeCell[] }[] }

/** Same rule as the game's Analyze table: green once an entered total reaches its target, red past it. */
const tone = (entered: number, target: number): AnalyzeCell['tone'] => entered > target ? 'over' : entered > 0 && entered === target ? 'done' : 'none'

/** Totals for `team` from the given fixtures plus ANT–CEL at `score` (null: still empty). */
export function enteredTotals(team: DemoTeam, score: readonly [number, number] | null): Record<AnalyzeColumn, number> {
  const totals = { W: 0, D: 0, L: 0, GF: 0, GA: 0 }
  const played = demoFixtures.flatMap(fixture => fixture.given ? [{ ...fixture, goals: fixture.given }] : fixture.id === 'ANT-CEL' && score ? [{ ...fixture, goals: score }] : [])
  for (const fixture of played) {
    if (fixture.home !== team && fixture.away !== team) continue
    const [mine, theirs] = fixture.home === team ? fixture.goals : [fixture.goals[1], fixture.goals[0]]
    totals.GF += mine; totals.GA += theirs
    if (mine > theirs) totals.W++; else if (mine < theirs) totals.L++; else totals.D++
  }
  return totals
}

const step = (score: readonly [number, number] | null, caption: string): AnalyzeStep => ({
  score, caption,
  rows: analyzeTeams.map(team => {
    const target = demoTable.find(row => row.team === team)!, entered = enteredTotals(team, score)
    return { team, cells: analyzeColumns.map(key => ({ entered: entered[key], target: target[key], tone: tone(entered[key], target[key]) })) }
  }),
})

/** Empty, the right score (ANT all green), then a wrong one (red where it overshoots). The card loops through these. */
export const analyzeSteps: readonly AnalyzeStep[] = [
  step(null, 'Each number: your scores so far / the table.'),
  step([1, 1], 'ANT 1–1 CEL: ANT’s numbers all turn green.'),
  step([1, 4], 'ANT 1–4 CEL: red means too many.'),
]
export const ANALYZE_STEP_MS = 2200

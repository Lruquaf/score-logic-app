// The How to play solving demo (mockup 09, card 4): one tiny puzzle and the seven steps that solve it.
// Plain TypeScript, no React Native imports, so a Node test can check the script against its own table.

export const demoTeams = ['ANT', 'BAY', 'CEL', 'DOV'] as const
export type DemoTeam = typeof demoTeams[number]

export type DemoRow = { team: DemoTeam; W: number; D: number; L: number; GF: number; GA: number }
/** The final table as the player sees it. No points anywhere in the tutorial. */
export const demoTable: readonly DemoRow[] = [
  { team: 'ANT', W: 2, D: 1, L: 0, GF: 6, GA: 2 },
  { team: 'BAY', W: 1, D: 1, L: 1, GF: 3, GA: 2 },
  { team: 'CEL', W: 0, D: 2, L: 1, GF: 2, GA: 3 },
  { team: 'DOV', W: 1, D: 0, L: 2, GF: 2, GA: 6 },
]

export type DemoFixture = { id: string; home: DemoTeam; away: DemoTeam; given?: readonly [number, number] }
/** Given fixtures first, then the three the demo fills in, in the mockup's order. */
export const demoFixtures: readonly DemoFixture[] = [
  { id: 'ANT-BAY', home: 'ANT', away: 'BAY', given: [2, 1] },
  { id: 'ANT-DOV', home: 'ANT', away: 'DOV', given: [3, 0] },
  { id: 'BAY-DOV', home: 'BAY', away: 'DOV', given: [2, 0] },
  { id: 'ANT-CEL', home: 'ANT', away: 'CEL' },
  { id: 'BAY-CEL', home: 'BAY', away: 'CEL' },
  { id: 'CEL-DOV', home: 'CEL', away: 'DOV' },
]

/** One box of an empty fixture: still "?", a result mark (= draw, W/L winner/loser), or the score itself. */
export type DemoBox = { kind: 'empty' } | { kind: 'mark'; mark: '=' | 'W' | 'L' } | { kind: 'score'; value: number }
export type DemoFocus = { kind: 'row'; team: DemoTeam } | { kind: 'goals'; teams: DemoTeam[] }
export type DemoStep = { focus: DemoFocus; caption: string; set: Readonly<Record<string, readonly [DemoBox, DemoBox]>> }

const mark = (value: '=' | 'W' | 'L'): DemoBox => ({ kind: 'mark', mark: value })
const score = (value: number): DemoBox => ({ kind: 'score', value })

export const demoSteps: readonly DemoStep[] = [
  { focus: { kind: 'row', team: 'CEL' }, caption: 'CEL never won: 0 wins, 2 draws, 1 loss. Keep that in mind.', set: {} },
  { focus: { kind: 'row', team: 'ANT' }, caption: 'ANT drew once. They beat BAY and DOV, so the draw must be against CEL.', set: { 'ANT-CEL': [mark('='), mark('=')] } },
  { focus: { kind: 'row', team: 'BAY' }, caption: 'BAY drew once too. They lost to ANT and beat DOV, so BAY–CEL is a draw.', set: { 'BAY-CEL': [mark('='), mark('=')] } },
  { focus: { kind: 'row', team: 'CEL' }, caption: 'CEL’s 2 draws are used up. Their 1 loss must be against DOV.', set: { 'CEL-DOV': [mark('L'), mark('W')] } },
  { focus: { kind: 'goals', teams: ['ANT'] }, caption: 'ANT scored 6. 2 + 3 = 5 already, so ANT scored 1 against CEL: 1–1.', set: { 'ANT-CEL': [score(1), score(1)] } },
  { focus: { kind: 'goals', teams: ['BAY'] }, caption: 'BAY scored 3. 1 + 2 = 3 already, so BAY scored 0 against CEL: 0–0.', set: { 'BAY-CEL': [score(0), score(0)] } },
  { focus: { kind: 'goals', teams: ['CEL', 'DOV'] }, caption: 'CEL scored 2: 1 + 0 + 1. DOV scored 2: 0 + 0 + 2. So CEL 1–2 DOV. Solved!', set: { 'CEL-DOV': [score(1), score(2)] } },
]

/** The boxes of every empty fixture after `step` (0-based); -1 is the untouched board. */
export function boxesAt(step: number): Record<string, [DemoBox, DemoBox]> {
  const boxes: Record<string, [DemoBox, DemoBox]> = {}
  for (const fixture of demoFixtures) if (!fixture.given) boxes[fixture.id] = [{ kind: 'empty' }, { kind: 'empty' }]
  for (const item of demoSteps.slice(0, Math.max(0, step + 1))) for (const [id, pair] of Object.entries(item.set)) boxes[id] = [pair[0], pair[1]]
  return boxes
}

/** Every fixture's score once the demo is finished: the givens plus the digits the last step leaves. */
export function demoSolution(): Record<string, readonly [number, number]> {
  const last = boxesAt(demoSteps.length - 1)
  return Object.fromEntries(demoFixtures.map(fixture => {
    if (fixture.given) return [fixture.id, fixture.given]
    const values = last[fixture.id].map(box => (box.kind === 'score' ? box.value : NaN))
    return [fixture.id, [values[0], values[1]] as const]
  }))
}

/** The W D L GF GA table these scores produce, in table order. */
export function tableFrom(scores: Record<string, readonly [number, number]>): DemoRow[] {
  const rows = new Map<DemoTeam, DemoRow>(demoTeams.map(team => [team, { team, W: 0, D: 0, L: 0, GF: 0, GA: 0 }]))
  for (const fixture of demoFixtures) {
    const [home, away] = scores[fixture.id]
    for (const [team, own, other] of [[fixture.home, home, away], [fixture.away, away, home]] as const) {
      const row = rows.get(team)!
      row.GF += own; row.GA += other
      if (own > other) row.W++; else if (own === other) row.D++; else row.L++
    }
  }
  return demoTable.map(row => rows.get(row.team)!)
}

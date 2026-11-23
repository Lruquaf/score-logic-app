import test from 'node:test'
import assert from 'node:assert/strict'
import { boxesAt, demoFixtures, demoSolution, demoSteps, demoTable, demoTeams, tableFrom, type DemoBox } from '../src/ui/screens/howto/demoScript.ts'

test('the demo has four teams, six fixtures (three given) and seven steps', () => {
  assert.deepEqual(demoTeams, ['ANT', 'BAY', 'CEL', 'DOV'])
  assert.equal(demoFixtures.length, 6)
  assert.equal(demoFixtures.filter(fixture => fixture.given).length, 3)
  assert.equal(demoSteps.length, 7)
  const pairs = new Set(demoFixtures.map(fixture => [fixture.home, fixture.away].sort().join('-')))
  assert.equal(pairs.size, 6, 'every team plays every other team once')
})

test('the final scores reproduce the table W D L GF GA for all four teams', () => {
  assert.deepEqual(tableFrom(demoSolution()), demoTable)
})

test('the table shows no points', () => {
  for (const row of demoTable) assert.deepEqual(Object.keys(row).sort(), ['D', 'GA', 'GF', 'L', 'W', 'team'])
})

const outcome = (home: number, away: number) => (home === away ? ['=', '='] : home > away ? ['W', 'L'] : ['L', 'W'])
const consistent = (box: DemoBox, value: number, mark: string) => box.kind === 'empty' || (box.kind === 'mark' && box.mark === mark) || (box.kind === 'score' && box.value === value)

test('every step state is a prefix of the final solution and never goes backwards', () => {
  const solution = demoSolution()
  let previous = boxesAt(-1)
  for (const [, boxes] of Object.entries(previous)) for (const box of boxes) assert.equal(box.kind, 'empty')
  for (let step = 0; step < demoSteps.length; step++) {
    const boxes = boxesAt(step)
    for (const fixture of demoFixtures.filter(item => !item.given)) {
      const final = solution[fixture.id], marks = outcome(final[0], final[1])
      boxes[fixture.id].forEach((box, side) => {
        assert.ok(consistent(box, final[side], marks[side]), `step ${step + 1} ${fixture.id} side ${side} contradicts the solution`)
        const before = previous[fixture.id][side], rank = { empty: 0, mark: 1, score: 2 }
        assert.ok(rank[box.kind] >= rank[before.kind], `step ${step + 1} ${fixture.id} side ${side} went backwards`)
      })
    }
    previous = boxes
  }
  for (const fixture of demoFixtures.filter(item => !item.given)) assert.deepEqual(boxesAt(demoSteps.length - 1)[fixture.id], solution[fixture.id].map(value => ({ kind: 'score', value })))
})

test('the steps follow the approved script', () => {
  assert.deepEqual(demoSteps.map(step => step.focus), [
    { kind: 'row', team: 'CEL' }, { kind: 'row', team: 'ANT' }, { kind: 'row', team: 'BAY' }, { kind: 'row', team: 'CEL' },
    { kind: 'goals', teams: ['ANT'] }, { kind: 'goals', teams: ['BAY'] }, { kind: 'goals', teams: ['CEL', 'DOV'] },
  ])
  assert.equal(demoSteps[0].caption, 'CEL never won: 0 wins, 2 draws, 1 loss. Keep that in mind.')
  assert.match(demoSteps[6].caption, /Solved!$/)
  assert.deepEqual(boxesAt(1)['ANT-CEL'], [{ kind: 'mark', mark: '=' }, { kind: 'mark', mark: '=' }])
  assert.deepEqual(boxesAt(3)['CEL-DOV'], [{ kind: 'mark', mark: 'L' }, { kind: 'mark', mark: 'W' }])
})

test('the table has exactly one solution (0-9 per box), and it is the demo’s', () => {
  const open = demoFixtures.filter(fixture => !fixture.given)
  const givens = Object.fromEntries(demoFixtures.filter(fixture => fixture.given).map(fixture => [fixture.id, fixture.given!]))
  const found: Record<string, readonly [number, number]>[] = []
  const matches = (rows: ReturnType<typeof tableFrom>) => rows.every((row, i) => row.W === demoTable[i].W && row.D === demoTable[i].D && row.L === demoTable[i].L && row.GF === demoTable[i].GF && row.GA === demoTable[i].GA)
  for (let code = 0; code < 10 ** (open.length * 2); code++) {
    const scores: Record<string, readonly [number, number]> = { ...givens }
    open.forEach((fixture, i) => { const pair = Math.floor(code / 100 ** i) % 100; scores[fixture.id] = [Math.floor(pair / 10), pair % 10] })
    if (matches(tableFrom(scores))) found.push(scores)
  }
  assert.equal(found.length, 1)
  assert.deepEqual(found[0], demoSolution())
})

test('caption numbers agree with the table and the given scores', () => {
  const row = (team: string) => demoTable.find(item => item.team === team)!
  const solution = demoSolution()
  const scored = (team: string, onlyGiven: boolean) => demoFixtures
    .filter(fixture => !onlyGiven || fixture.given)
    .map(fixture => (fixture.home === team ? solution[fixture.id][0] : fixture.away === team ? solution[fixture.id][1] : null))
    .filter((value): value is number => value !== null)
  const cel = row('CEL')
  assert.ok(demoSteps[0].caption.includes(`${cel.W} wins, ${cel.D} draws, ${cel.L} loss`))
  assert.ok(demoSteps[3].caption.includes(`${cel.D} draws are used up. Their ${cel.L} loss`))
  for (const [step, team] of [[4, 'ANT'], [5, 'BAY']] as const) {
    const known = scored(team, true), sum = known.reduce((a, b) => a + b, 0), gf = row(team).GF
    assert.ok(demoSteps[step].caption.startsWith(`${team} scored ${gf}. ${known.join(' + ')} = ${sum} already, so ${team} scored ${gf - sum} against CEL`), demoSteps[step].caption)
  }
  for (const team of ['CEL', 'DOV']) {
    const all = scored(team, false)
    assert.ok(demoSteps[6].caption.includes(`${team} scored ${row(team).GF}: ${all.join(' + ')}`), `${team} goal sum`)
    assert.equal(all.reduce((a, b) => a + b, 0), row(team).GF)
  }
  assert.ok(demoSteps[4].caption.endsWith(`${solution['ANT-CEL'][0]}–${solution['ANT-CEL'][1]}.`))
  assert.ok(demoSteps[5].caption.endsWith(`${solution['BAY-CEL'][0]}–${solution['BAY-CEL'][1]}.`))
  assert.ok(demoSteps[6].caption.includes(`CEL ${solution['CEL-DOV'][0]}–${solution['CEL-DOV'][1]} DOV`))
})

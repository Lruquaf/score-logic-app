import assert from 'node:assert/strict'
import test from 'node:test'
import { analyzeSteps, enteredTotals } from '../src/ui/screens/howto/analyzeScript.ts'
import { demoTable } from '../src/ui/screens/howto/demoScript.ts'

const cells = (step: number, team: string) => analyzeSteps[step].rows.find(row => row.team === team)!.cells

test('the Analyze card starts from the given fixtures only', () => {
  // ANT has beaten BAY 2-1 and DOV 3-0 in the demo's given scores; CEL has played nothing yet.
  assert.deepEqual(enteredTotals('ANT', null), { W: 2, D: 0, L: 0, GF: 5, GA: 1 })
  assert.deepEqual(enteredTotals('CEL', null), { W: 0, D: 0, L: 0, GF: 0, GA: 0 })
  assert.equal(analyzeSteps[0].score, null)
})

test('the right ANT–CEL score turns every non-zero ANT number green and matches the demo table', () => {
  const ant = demoTable.find(row => row.team === 'ANT')!
  assert.deepEqual(enteredTotals('ANT', analyzeSteps[1].score), { W: ant.W, D: ant.D, L: ant.L, GF: ant.GF, GA: ant.GA })
  assert.ok(cells(1, 'ANT').every(cell => cell.tone === (cell.target === 0 ? 'none' : 'done')))
  assert.ok(cells(1, 'CEL').every(cell => cell.tone !== 'over'))
})

test('the wrong score shows red overshoots for both teams', () => {
  assert.ok(cells(2, 'ANT').some(cell => cell.tone === 'over'))
  assert.ok(cells(2, 'CEL').some(cell => cell.tone === 'over'))
  for (const row of analyzeSteps[2].rows) for (const cell of row.cells) assert.equal(cell.tone === 'over', cell.entered > cell.target)
})

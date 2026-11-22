import assert from 'node:assert/strict'
import { test } from 'node:test'
import { campaignResponseSchema, puzzleDataSchema } from '@scorelogic/contracts'
import { createStudioServices, examplePuzzle, exampleScores } from '../src/design/fixtures.ts'

test('design fixture is a consistent public football table and never invokes the network', async () => {
  const original = globalThis.fetch
  let requests = 0
  globalThis.fetch = async () => { requests++; throw new Error('Design preview must stay local') }
  const services = await createStudioServices()
  try {
    const data = await services.client.call('/puzzles/daily', {}, puzzleDataSchema)
    const puzzle = examplePuzzle()
    for (const row of puzzle.standings) {
      let gf = 0, ga = 0, points = 0
      for (const [i, m] of puzzle.matches.entries()) {
        if (m.homeTeamId !== row.teamId && m.awayTeamId !== row.teamId) continue
        const [home, away] = exampleScores[i], a = m.homeTeamId === row.teamId ? home : away, b = m.homeTeamId === row.teamId ? away : home
        gf += a; ga += b; points += a > b ? 3 : a === b ? 1 : 0
      }
      assert.deepEqual([row.goalsFor, row.goalsAgainst, row.points], [gf, ga, points])
    }
    assert.equal(data.data.puzzle.standings.length, 4)
    await services.controller.load('daily')
    await services.controller.hint()
    assert.equal(services.controller.getSnapshot().draft!.snapshot.hintsUsed, 1)
    assert.equal(services.controller.getSnapshot().draft!.snapshot.revealedCells.length, 1)
    const catalog = await services.client.call('/puzzles/campaign', {}, campaignResponseSchema.shape.data)
    assert.equal(catalog.data.progress.filter(p => p.status === 'COMPLETED').length, 8)
    await services.controller.load('ckscorepuzzlecamp000000009')
    await services.controller.analyze()
    assert.equal(services.controller.getSnapshot().analysis?.data.analysis.satisfiability.status, 'SAT')
    await services.controller.reveal()
    assert.equal(services.controller.getSnapshot().data!.data.progress!.currentAttempt!.status, 'REVEALED')
    await services.controller.replay()
    assert.equal(services.controller.getSnapshot().data!.data.progress!.currentAttempt!.status, 'ACTIVE')
    assert.equal(services.controller.getSnapshot().draft!.snapshot.hintsUsed, 0)
    assert.equal(requests, 0)
  } finally { services.controller.dispose(); globalThis.fetch = original }
})

import { calibrateObservedDifficulty } from '@/lib/db/queries/difficultyCalibration'

// Solve-time percentiles must not mix wall-clock and active-play durations.
// PostgreSQL behaviour is covered by the hints integration suite; this pins the
// sample query's filter without a database.
describe('difficulty calibration solve-time sample', () => {
  it('computes median and P75 solve time from WALL attempts only', async () => {
    const queries: string[] = []
    const stop = new Error('stop after the sample query')
    const tx = {
      $queryRaw: vi.fn(async (strings: TemplateStringsArray) => {
        queries.push(strings.join('?'))
        if (queries.length === 2) throw stop
        return []
      }),
      difficultyCalibrationRun: { findUnique: vi.fn(async () => null) }
    }
    const db = { $transaction: vi.fn(async (operation: (client: typeof tx) => unknown) => operation(tx)) }
    await expect(calibrateObservedDifficulty({
      windowStart: new Date('2026-11-01T00:00:00Z'), windowEnd: new Date('2026-11-02T00:00:00Z')
    }, db as never)).rejects.toBe(stop)
    const sample = queries[1]!.replace(/\s+/g, ' ')
    for (const alias of ['medianSolveTimeSec', 'p75SolveTimeSec']) {
      expect(sample).toMatch(new RegExp(`FILTER \\( WHERE a\\."calibrationOutcome" = 'SOLVED' AND a\\."timingMode" = 'WALL' \\) AS "${alias}"`))
    }
  })
})

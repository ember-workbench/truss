// The FW-2 bench: the median wall time of 5 runs for each fixture and port. One run is all the
// stages of the fixture. Node and the browser page both call this function.
import type { Fixture } from './fixture.ts'
import type { Port } from './port.ts'
import { solveFixture } from './run.ts'

export const RUNS = 5

export interface BenchRow {
  fixture: string
  port: string
  status: string
  scores: number[]
  /** The time of each run in milliseconds, in run order. */
  runsMs: number[]
  medianMs: number
}

export function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2
}

export async function bench(ports: Port[], fixtures: Fixture[]): Promise<BenchRow[]> {
  const rows: BenchRow[] = []
  for (const fixture of fixtures) {
    for (const port of ports) {
      // One warm-up run, so that the first run does not include the WASM start.
      await solveFixture(port, fixture, { allDifferent: 'pairwise' })
      const runsMs: number[] = []
      let last
      for (let i = 0; i < RUNS; i++) {
        const started = performance.now()
        last = await solveFixture(port, fixture, { allDifferent: 'pairwise' })
        runsMs.push(Math.round((performance.now() - started) * 100) / 100)
      }
      rows.push({
        fixture: fixture.name,
        port: port.name,
        status: last!.status,
        scores: last!.scores,
        runsMs,
        medianMs: median(runsMs),
      })
    }
  }
  return rows
}

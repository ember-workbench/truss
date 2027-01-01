// Solves each conformance fixture with the solve machine on the two WASM ports, with both forms of
// allDifferent (PRD DEC-3). browser/run.ts does the same in headless Chromium.
import { describe, expect, it } from 'vitest'
import { orToolsWasm, type Solver } from '@truss-ts/solve-wasm'
import { cpsatJs } from '@truss-ts/solve-wasm/cpsat-js'
import { fixtures } from './fixtures.ts'
import { problemOf } from './run.ts'

const SOLVERS: Solver[] = [orToolsWasm(), { ...orToolsWasm(), allDifferent: 'pairwise' }, cpsatJs()]

for (const solver of SOLVERS) {
  describe(`${solver.name}, ${solver.allDifferent} allDifferent`, () => {
    for (const { fixture } of fixtures)
      it(
        fixture.name,
        async () => {
          expect(await problemOf(solver, fixture)).toBeUndefined()
        },
        30_000,
      )

    it('names the two scores of a wrong fixture (FR-2)', async () => {
      const { fixture } = fixtures.find(({ fixture }) => fixture.name === 'knapsack')!
      const wrong = { ...fixture, expect: { status: 'OPTIMAL' as const, scores: [52] } }
      expect(await problemOf(solver, wrong)).toBe(
        'the scores are [51], and the fixture expects [52]',
      )
    }, 30_000)

    it('names the two relax results of a wrong fixture', async () => {
      const { fixture } = fixtures.find(({ fixture }) => fixture.name === 'two-groups-conflict')!
      const relax = [{ steps: ['min-servers'], status: 'OPTIMAL' as const, scores: [150] }]
      const conflicts = [['min-servers', 'staff-limit']]
      const wrong = { ...fixture, expect: { status: 'INFEASIBLE' as const, conflicts, relax } }
      expect(await problemOf(solver, wrong)).toBe(
        'Relax gives {"steps":["staff-limit"],"status":"OPTIMAL","scores":[1110]}, and the fixture ' +
          'expects one of [{"steps":["min-servers"],"status":"OPTIMAL","scores":[150]}]',
      )
    }, 30_000)
  })
}

// Solves each conformance fixture on the two WASM ports, with both forms of allDifferent (PRD
// DEC-3), and on the solve machine. browser/run.ts does the same in headless Chromium.
import { describe, expect, it } from 'vitest'
import { orToolsWasm, solve, type Solver } from '@truss-ts/solve-wasm'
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

    // The machine runs one stage until WI-13.
    for (const { fixture } of fixtures.filter(({ fixture }) => fixture.spec.objectives.length < 2))
      it(`${fixture.name} on the solve machine`, async () => {
        const machine = solve(fixture.spec, { solver })
        await machine.done
        const { status, ...expected } = fixture.expect
        expect(machine.state.value).toBe(status.toLowerCase())
        if ('scores' in expected) expect(machine.solution!.scores).toEqual(expected.scores)
        else expect(machine.solution).toBeUndefined()
      }, 30_000)
  })
}

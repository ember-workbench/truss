// Spike FW-4 (PRD WI-4): is a sufficient-assumptions conflict set small enough for a
// readable why-not? Each infeasible fixture is solved with no objective, on one worker, with
// the group literals as assumptions. The set must be irreducible: the solve with the set
// less any one member is feasible.
import { beforeAll, describe, expect, it } from 'vitest'
import { loadFixtures } from '../../fw-2/src/load-fixtures.ts'
import { conflictSet, solveWithAssumptions, type Explainer } from '../src/explain.ts'
import { createExplainer } from '../src/or-tools-wasm.ts'

const infeasible = loadFixtures().filter(fixture => fixture.expect.status === 'INFEASIBLE')
let explainer: Explainer

beforeAll(async () => {
  explainer = await createExplainer()
}, 60_000)

describe('FW-4: the conflict set is irreducible', () => {
  it('has infeasible fixtures', () => {
    expect(infeasible.length).toBeGreaterThanOrEqual(3)
  })

  for (const fixture of infeasible) {
    describe(fixture.name, () => {
      it('the conflict set is one of the expected sets', async () => {
        const set = await conflictSet(explainer, fixture)
        expect(fixture.expect.conflicts).toContainEqual(set)
      })

      it('the conflict set alone is infeasible', async () => {
        const set = await conflictSet(explainer, fixture)
        expect((await solveWithAssumptions(explainer, fixture, set)).status).toBe('INFEASIBLE')
      })

      it('the removal of each member makes the solve feasible', async () => {
        const set = await conflictSet(explainer, fixture)
        expect(set.length).toBeGreaterThan(0)
        for (const member of set) {
          const rest = set.filter(group => group !== member)
          const { status } = await solveWithAssumptions(explainer, fixture, rest)
          expect([member, status]).toEqual([member, expect.stringMatching(/OPTIMAL|FEASIBLE/)])
        }
      })
    })
  }
})

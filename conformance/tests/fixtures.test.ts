// The format of the conformance fixtures (PRD WI-6), and a check of each expected result. The
// check does not use a solver: it reads every plan of the fixture (enumerate.ts).
import { describe, expect, it } from 'vitest'
import { validateSpec } from '@truss-ts/spec'
import { conflictSets, relaxations, solve } from './enumerate.ts'
import { checkFixture, fixtures, type Fixture } from './fixtures.ts'

const [first] = fixtures
const withExpect = (change: object): unknown => ({
  ...first!.fixture,
  expect: { ...first!.fixture.expect, ...change },
})

describe('the fixture format', () => {
  it('has 10 fixtures or more', () => {
    expect(fixtures.length).toBeGreaterThanOrEqual(10)
  })

  it('refuses a fixture with no expected result', () => {
    const { expect: _, ...noExpect } = first!.fixture
    expect(checkFixture(noExpect)).not.toEqual([])
    expect(checkFixture(withExpect({ status: undefined }))).not.toEqual([])
  })

  it('refuses an OPTIMAL fixture with no scores, or with a score too few', () => {
    expect(first!.fixture.expect.status).toBe('OPTIMAL')
    expect(checkFixture(withExpect({ scores: undefined }))).not.toEqual([])
    expect(checkFixture(withExpect({ scores: [48] }))).not.toEqual([])
  })

  it('refuses an INFEASIBLE fixture with no conflict set, or with a group that is not soft', () => {
    const base = fixtures.find(({ fixture }) => fixture.name === 'infeasible-hard-and-soft')!
    const change = (conflicts: unknown) => ({
      ...base.fixture,
      expect: { ...base.fixture.expect, conflicts },
    })
    expect(checkFixture(change(undefined))).not.toEqual([])
    expect(checkFixture(change([]))).not.toEqual([])
    expect(checkFixture(change([['room-size']]))).not.toEqual([])
    expect(checkFixture(change([['nobody']]))).not.toEqual([])
  })

  it('refuses an INFEASIBLE fixture with no relax result, or with one that is not possible', () => {
    const base = fixtures.find(({ fixture }) => fixture.name === 'infeasible-hard-and-soft')!
    const change = (relax: unknown) => ({
      ...base.fixture,
      expect: { ...base.fixture.expect, relax },
    })
    const good = { steps: ['big-party'], status: 'OPTIMAL', scores: [50] }
    expect(checkFixture(change([good]))).toEqual([])
    expect(checkFixture(change(undefined))).not.toEqual([])
    expect(checkFixture(change([]))).not.toEqual([])
    expect(checkFixture(change([{ ...good, steps: ['room-size'] }]))).not.toEqual([])
    expect(checkFixture(change([{ ...good, scores: [] }]))).not.toEqual([])
    expect(checkFixture(change([{ ...good, status: 'INFEASIBLE' }]))).not.toEqual([])
  })
})

describe('the fixtures', () => {
  for (const { file, fixture } of fixtures) {
    describe(file, () => {
      it('has the correct format, and the name of its file', () => {
        expect(checkFixture(fixture)).toEqual([])
        expect(`${fixture.name}.json`).toBe(file)
      })

      it('has a valid spec', () => {
        expect(validateSpec(fixture.spec)).toEqual([])
      })

      // A fixture of real size has too many plans for a list. Its other proof is in
      // examples/catering/spec, which checks the recorded plan with no solver.
      if (fixture.size !== 'real')
        it('expects the result that the list of all plans gives', () => {
          expect(resultOf(fixture)).toEqual(fixture.expect)
        }, 30_000)
    })
  }

  it('has one fixture of real size (PRD NFR-1)', () => {
    const real = fixtures.filter(({ fixture }) => fixture.size === 'real')
    expect(real.map(({ fixture }) => fixture.name)).toEqual(['catering-week'])
    expect(real[0]!.fixture.spec.variables.length).toBeGreaterThan(400)
  })

  it('has a fixture where stage 2 alone breaks the score of stage 1 (PRD FR-10)', () => {
    const { spec, expect: expected } = fixtures.find(
      ({ file }) => file === 'stage-lock.json',
    )!.fixture
    const [cost, quality] = spec.objectives
    const keys = spec.groups.map(({ key }) => key)
    expect(solve({ ...spec, objectives: [quality!, cost!] }, keys)).toEqual([36, 800])
    expect(expected).toEqual({ status: 'OPTIMAL', scores: [400, 20] })
  })

  it('has allDifferent in a soft group and in a hard group', () => {
    const kinds = new Set(
      fixtures.flatMap(({ fixture }) =>
        fixture.spec.groups
          .filter(group => group.constraints.some(item => 'allDifferent' in item))
          .map(group => group.hard),
      ),
    )
    expect([...kinds].sort()).toEqual([false, true])
  })
})

function resultOf({ spec }: Fixture): Fixture['expect'] {
  const scores = solve(
    spec,
    spec.groups.map(({ key }) => key),
  )
  return scores
    ? { status: 'OPTIMAL', scores }
    : { status: 'INFEASIBLE', conflicts: conflictSets(spec), relax: relaxations(spec) }
}

// The catering example in TypeScript (PRD WI-10, FR-4). The Ruby example writes the specs of the
// conformance fixtures, so the DSL must write the same JSON.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { validateSpec, type Spec } from '@truss-ts/spec'
import { cateringModel, planOf, type CateringData, type Plan } from '../src/catering.ts'

const ROOT = join(import.meta.dirname, '..')
const read = (...path: string[]): unknown => JSON.parse(readFileSync(join(ROOT, ...path), 'utf8'))

describe('a name that each JavaScript object has', () => {
  // The Ruby example gives the same variables and ratings.
  const event = { key: 'toString', day: 0, start: 10, end: 14, needs: { constructor: 1 } }
  const person = { rate: 20, maxHours: 8, wishes: {} }
  const data: CateringData = {
    budget: 900,
    restHours: 11,
    events: [event],
    staff: [
      { ...person, key: 'ada', roles: { cook: 5 } },
      { ...person, key: 'ben', roles: { constructor: 7 } },
    ],
  }

  it('is a role only of the people who have it, and a wish only when the data has it', () => {
    const { variables, objectives } = cateringModel(data).toSpec()
    expect(variables.map(({ name }) => name)).toEqual(['toString:ben:constructor', 'busiest'])
    expect(objectives.at(-1)!.terms).toEqual([{ var: 'toString:ben:constructor', coeff: 7 }])
  })
})

describe('two events of one person', () => {
  const event = (key: string, day: number, start: number, end: number) => ({
    key,
    day,
    start,
    end,
    needs: { cook: 1 },
  })
  /** The number of rules in a group for a staff of one person. */
  const rulesFor = (group: string, ...events: CateringData['events']) => {
    const ada = { key: 'ada', roles: { cook: 5 }, rate: 20, maxHours: 40, wishes: {} }
    const { groups } = cateringModel({ budget: 9999, restHours: 11, events, staff: [ada] }).toSpec()
    return groups.find(({ key }) => key === group)!.constraints.length
  }

  it('are one job at a time only when they overlap', () => {
    const lunch = event('lunch', 0, 10, 14)
    expect(rulesFor('one-job-at-a-time', lunch, event('tea', 0, 13, 16))).toBe(1)
    expect(rulesFor('one-job-at-a-time', lunch, event('tea', 0, 14, 16))).toBe(0)
    expect(rulesFor('one-job-at-a-time', event('tea', 0, 14, 16), lunch)).toBe(0)
  })

  it('need a rest between them, also when the data has the later day first', () => {
    const party = event('party', 0, 17, 23)
    expect(rulesFor('rest', party, event('breakfast', 1, 7, 10))).toBe(1)
    expect(rulesFor('rest', event('breakfast', 1, 7, 10), party)).toBe(1)
    expect(rulesFor('rest', party, event('brunch', 1, 10, 13))).toBe(0)
    expect(rulesFor('rest', event('brunch', 1, 10, 13), party)).toBe(0)
  })
})

for (const name of ['day', 'week']) {
  describe(`the data set ${name}`, () => {
    const data = read('data', `${name}.json`) as CateringData
    const fixture = read('../../conformance/fixtures', `catering-${name}.json`) as { spec: Spec }

    it('gives a valid spec from the DSL', () => {
      expect(validateSpec(cateringModel(data).toSpec())).toEqual([])
    })

    it('gives the spec of the Ruby example, key for key', () => {
      expect(JSON.stringify(cateringModel(data).toSpec())).toBe(JSON.stringify(fixture.spec))
    })

    it('reads a plan from the values of a solve', () => {
      const { plan } = read('plans', `${name}.json`) as { plan: Plan }
      const values = Object.fromEntries(
        Object.entries(plan).flatMap(([event, roles]) =>
          Object.entries(roles).flatMap(([role, people]) =>
            people.map(person => [`${event}:${person}:${role}`, 1]),
          ),
        ),
      )
      expect(planOf(data, values)).toEqual(plan)
    })
  })
}

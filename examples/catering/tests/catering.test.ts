// The catering example in TypeScript (PRD WI-10, FR-4). The Ruby example writes the specs of the
// conformance fixtures, so the DSL must write the same JSON.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { validateSpec, type Spec } from '@truss-ts/spec'
import { cateringModel, planOf, type CateringData, type Plan } from '../src/catering.ts'

const ROOT = join(import.meta.dirname, '..')
const read = (...path: string[]): unknown => JSON.parse(readFileSync(join(ROOT, ...path), 'utf8'))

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

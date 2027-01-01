// Reads and checks the conformance fixtures (conformance/README.md).
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Spec } from '@truss-ts/spec'
import { checkSchema, type Schema, type SpecError } from '../../packages/spec/src/schema-check.ts'

/** One possible result of Relax (PRD FR-9). */
export interface Relaxation {
  /** The groups that Truss turns off, in order. It is empty when only hard groups conflict. */
  steps: string[]
  status: 'OPTIMAL' | 'INFEASIBLE'
  /** The score of each stage with these groups off. It is empty with no plan. */
  scores: number[]
}

export interface Fixture {
  name: string
  description: string
  /** A fixture of real size has too many plans for a list. The other fixtures are small. */
  size?: 'real'
  spec: Spec
  expect:
    | { status: 'OPTIMAL'; scores: number[] }
    | { status: 'INFEASIBLE'; conflicts: string[][]; relax: Relaxation[] }
}

const ROOT = join(import.meta.dirname, '..')
const read = (...path: string[]): unknown => JSON.parse(readFileSync(join(ROOT, ...path), 'utf8'))
const schema = read('fixture.schema.json') as Schema

export const fixtures = readdirSync(join(ROOT, 'fixtures'))
  .filter(file => file.endsWith('.json'))
  .sort()
  .map(file => ({ file, fixture: read('fixtures', file) as Fixture }))

/** The errors of the format of a fixture. This function does not check the spec in it. */
export function checkFixture(value: unknown): SpecError[] {
  // JSON has no undefined, so a property with that value is not there.
  const json: unknown = JSON.parse(JSON.stringify(value))
  const errors = checkSchema(schema, json)
  if (errors.length > 0) return errors
  const { spec, expect } = json as Fixture
  if (expect.status === 'OPTIMAL') {
    if (expect.scores.length !== spec.objectives.length)
      errors.push({ pointer: '/expect/scores', message: 'must have one score for each stage' })
    return errors
  }
  const soft = spec.groups.filter(({ hard }) => !hard).map(({ key }) => key)
  expect.conflicts.forEach((conflict, i) => {
    const pointer = `/expect/conflicts/${i}`
    if (conflict.some(key => !soft.includes(key)))
      errors.push({ pointer, message: 'names a group that is not a soft group of the spec' })
    if (conflict.join('\n') !== [...conflict].sort().join('\n'))
      errors.push({ pointer, message: 'must be in alphabetical order' })
  })
  expect.relax.forEach(({ steps, status, scores }, i) => {
    const pointer = `/expect/relax/${i}`
    if (steps.some(key => !soft.includes(key)))
      errors.push({ pointer, message: 'names a group that is not a soft group of the spec' })
    if (scores.length !== (status === 'OPTIMAL' ? spec.objectives.length : 0))
      errors.push({ pointer, message: 'must have one score for each stage of a plan' })
  })
  return errors
}

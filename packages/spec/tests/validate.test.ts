import { Ajv2020 } from 'ajv/dist/2020.js'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { assertSpec, InvalidSpecError, schema, validateSpec } from '@truss-ts/spec'
import { applyChange, invalid, valid } from './examples.ts'

describe('validateSpec', () => {
  for (const { name, spec } of valid) {
    it(`accepts: ${name}`, () => {
      expect(validateSpec(spec)).toEqual([])
    })
  }

  for (const { name, spec, errors } of invalid) {
    it(`refuses: ${name}`, () => {
      expect(validateSpec(spec)).toEqual(errors)
    })
  }

  it('does not change the spec', () => {
    const { spec } = valid[1]!
    const before = JSON.stringify(spec)
    validateSpec(spec)
    expect(JSON.stringify(spec)).toBe(before)
  })

  it('refuses a number that JSON cannot hold', () => {
    const variable = { name: 'x', min: 0, max: Infinity }
    expect(validateSpec({ version: 1, variables: [variable], groups: [], objectives: [] })).toEqual(
      [{ pointer: '/variables/0/max', message: 'must be an integer' }],
    )
  })
})

describe('a spec with very many errors', () => {
  it('gives each error', () => {
    const variables = Array.from({ length: 60_000 }, () => ({}))
    const errors = validateSpec({ version: 1, variables, groups: [], objectives: [] })
    expect(errors).toHaveLength(180_000)
    expect(errors.at(-1)).toEqual({ pointer: '/variables/59999', message: 'has no "max"' })
  })

  it('gives each error of a predicate', () => {
    const { spec } = valid[1]!
    const items = Array.from({ length: 130_000 }, () => ({ kind: 'lit', value: 1 }))
    const ast = { kind: 'and', items }
    const errors = validateSpec(applyChange(spec, [{ set: '/rules/0/predicate/ast', value: ast }]))
    expect(errors).toHaveLength(130_000)
    expect(errors.at(-1)!.pointer).toBe('/rules/0/predicate/ast/items/129999')
  })
})

describe('assertSpec', () => {
  it('throws all the errors, with their pointers in the message', () => {
    const { spec, errors } = invalid[0]!
    let thrown: unknown
    try {
      assertSpec(spec)
    } catch (error) {
      thrown = error
    }
    expect(thrown).toBeInstanceOf(InvalidSpecError)
    expect((thrown as InvalidSpecError).errors).toEqual(errors)
    expect((thrown as InvalidSpecError).message).toContain('/groups/0 has no "priority"')
  })

  it('gives nothing for a valid spec', () => {
    expect(() => assertSpec(valid[1]!.spec)).not.toThrow()
  })
})

// The validator reads the schema itself, with a small interpreter that Ruby also has. Ajv is an
// independent reader of the same schema, so it finds an error in the interpreter.
describe('the JSON Schema', () => {
  const ajv = new Ajv2020({ strict: true, allowUnionTypes: true, strictRequired: false })
  ajv.addKeyword({ keyword: 'x-refused', schemaType: 'object' })
  const accepts = ajv.compile(schema)

  /** The errors of these examples come from the checks after the schema, not from the schema. */
  const afterSchema =
    /unique|does not exist|no variant has|never fires|more than its|must give|does not declare|order of strings/

  for (const { name, spec } of valid) {
    it(`Ajv accepts: ${name}`, () => {
      expect(accepts(spec), ajv.errorsText(accepts.errors)).toBe(true)
    })
  }

  for (const { name, spec, errors } of invalid) {
    const ok = errors.every(({ message }) => afterSchema.test(message))
    it(`Ajv ${ok ? 'accepts' : 'refuses'}: ${name}`, () => {
      expect(accepts(spec)).toBe(ok)
    })
  }
})

// CI does not run RSpec before WI-8, so these two tests keep the files of the Ruby gem correct.
describe('the files that the Ruby gem reads', () => {
  const read = (...path: string[]) => readFileSync(join(import.meta.dirname, '..', ...path), 'utf8')

  it('ruby/truss has a copy of the schema', () => {
    expect(read('../../ruby/truss/lib/truss/spec-v1.schema.json')).toBe(
      read('src/spec-v1.schema.json'),
    )
  })

  it('written-by-ts.txt is the text that JSON.stringify gives for the valid examples', () => {
    expect(read('tests/examples/written-by-ts.txt')).toBe(`${JSON.stringify(valid)}\n`)
  })
})

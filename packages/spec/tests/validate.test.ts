import { Ajv2020 } from 'ajv/dist/2020.js'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { assertSpec, InvalidSpecError, schema, validateSpec } from '@truss-ts/spec'
import { checkSchema } from '../src/schema-check.ts'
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

  it('accepts the smallest and the largest integer, and a variable with one value', () => {
    const { MIN_SAFE_INTEGER: min, MAX_SAFE_INTEGER: max } = Number
    const variables = [
      { name: 'x', min, max },
      { name: 'y', min: -0, max: 0 },
    ]
    const groups = [{ key: 'g', priority: 0, hard: true, constraints: [] }]
    expect(validateSpec({ version: 1, variables, groups, objectives: [] })).toEqual([])
  })

  it('accepts a rule with events and no cron, and a rule with a cron and no event', () => {
    const { spec } = valid[1]!
    expect(validateSpec(applyChange(spec, [{ remove: '/rules/0/cron' }]))).toEqual([])
    expect(validateSpec(applyChange(spec, [{ set: '/rules/0/events', value: [] }]))).toEqual([])
  })

  it('accepts a deep predicate', () => {
    const { spec } = valid[1]!
    const deep = (levels: number, wrap: (item: unknown) => unknown) => {
      let ast: unknown = { kind: 'lit', value: true }
      for (let i = 0; i < levels; i++) ast = wrap(ast)
      return validateSpec(applyChange(spec, [{ set: '/rules/0/predicate/ast', value: ast }]))
    }
    expect(deep(700, item => ({ kind: 'not', item }))).toEqual([])
    expect(deep(450, item => ({ kind: 'and', items: [item] }))).toEqual([])
  })
})

// JavaScript code can build a spec with values that JSON does not have.
describe('a spec that is not from JSON', () => {
  const minimal = { version: 1, variables: [], groups: [], objectives: [] }
  const errorsOf = (change: object) => validateSpec({ ...minimal, ...change })

  it('refuses a property with the value undefined', () => {
    expect(errorsOf({ rules: undefined })).toEqual([
      { pointer: '/rules', message: 'must be a list' },
    ])
  })

  it('reads only the own properties of an object', () => {
    const inherits = Object.create({ name: 'x', label: 1, min: 0 }) as object
    expect(errorsOf({ variables: [Object.assign(inherits, { max: 1 })] })).toEqual([
      { pointer: '/variables/0', message: 'has no "name"' },
      { pointer: '/variables/0', message: 'has no "min"' },
    ])
  })

  it('refuses a list with a version, because a list is not a spec', () => {
    expect(validateSpec(Object.assign([], { version: 2 }))).toEqual([
      { pointer: '', message: 'must be an object' },
    ])
  })

  it('skips a hole of a list', () => {
    const variables: unknown[] = []
    variables[1] = { name: 'x', min: 2, max: 1 }
    expect(errorsOf({ variables })).toEqual([
      { pointer: '/variables/1', message: 'has a "min" that is more than its "max"' },
    ])
  })

  it('refuses a literal that is NaN', () => {
    const ast = { kind: 'lit', value: NaN }
    const change = [{ set: '/rules/0/predicate/ast', value: ast }]
    expect(validateSpec(applyChange(valid[1]!.spec, change))).toEqual([
      {
        pointer: '/rules/0/predicate/ast/value',
        message: 'must be a number, a string or a boolean',
      },
    ])
  })
})

// The conformance suite uses the check with its own schema.
describe('checkSchema', () => {
  it('permits other properties with `additionalProperties: true`', () => {
    const root = { properties: { a: { type: 'string' } }, additionalProperties: true }
    expect(checkSchema(root, { a: 1, b: 1 })).toEqual([
      { pointer: '/a', message: 'must be a string' },
    ])
  })

  it('gives the text of `x-refused` only for a string', () => {
    const root = { enum: ['a'], 'x-refused': { b: 'is not in v1' } }
    expect(checkSchema(root, 'b')).toEqual([{ pointer: '', message: 'is not in v1' }])
    expect(checkSchema(root, ['b'])).toEqual([{ pointer: '', message: 'must be one of: "a"' }])
  })

  it('finds an item that is in a list two times', () => {
    const repeats = (value: unknown[]) =>
      checkSchema({ uniqueItems: true }, value).map(({ pointer }) => pointer)
    const item = {}
    expect(repeats(['a', 'b', 'a', 'a'])).toEqual(['/2', '/3'])
    expect(repeats([0, -0, '0', null, undefined, null, undefined])).toEqual(['/1', '/5', '/6'])
    expect(repeats([item, {}, item])).toEqual(['/2'])
    expect(checkSchema({ minItems: 2 }, ['a', 'a'])).toEqual([])
    // NaN is not equal to itself, so no list has it one time.
    expect(repeats([1, NaN, 2, NaN])).toEqual(['/1', '/3'])
  })
})

describe('a very large spec', () => {
  it('gives each error', () => {
    const variables = Array.from({ length: 60_000 }, () => ({}))
    const errors = validateSpec({ version: 1, variables, groups: [], objectives: [] })
    expect(errors).toHaveLength(180_000)
    expect(errors.at(-1)).toEqual({ pointer: '/variables/59999', message: 'has no "max"' })
  })

  it('reads a list of very many names one time', () => {
    const names = Array.from({ length: 200_000 }, (_, i) => `x${i}`)
    const root = { uniqueItems: true }
    expect(checkSchema(root, names)).toEqual([])
    expect(checkSchema(root, [...names, 'x7'])).toHaveLength(1)
  })

  it('gives each error of a predicate', () => {
    const { spec } = valid[1]!
    const items = Array.from({ length: 130_000 }, () => ({ kind: 'lit', value: 1 }))
    const ast = { kind: 'and', items }
    const errors = validateSpec(applyChange(spec, [{ set: '/rules/0/predicate/ast', value: ast }]))
    expect(errors).toHaveLength(130_000)
    expect(errors.at(-1)!.pointer).toBe('/rules/0/predicate/ast/items/129999')
  }, 30_000)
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

  it('calls the spec itself "the spec" in the message', () => {
    expect(() => assertSpec(null)).toThrow('- the spec must be an object')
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

// These two tests find an old copy with no Ruby installed.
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

// The compiler from a spec to a CpModelProto (PRD WI-11, FR-6).
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { create, equals } from '@bufbuild/protobuf'
import { CpModelProtoSchema, fromBinary } from 'cpsat-js/proto'
import { describe, expect, it } from 'vitest'
import { InvalidSpecError, type Spec } from '@truss-ts/spec'
import { compile, encode, type AllDifferentForm, type CpModelProto } from '@truss-ts/compile'

const FIXTURES = join(import.meta.dirname, '../../../conformance/fixtures')
const specOf = (name: string) =>
  (JSON.parse(readFileSync(join(FIXTURES, `${name}.json`), 'utf8')) as { spec: Spec }).spec
const names = readdirSync(FIXTURES).map(file => file.replace('.json', ''))

/** The model in the official schema, which cpsat-js publishes. */
const official = (proto: CpModelProto) =>
  create(CpModelProtoSchema, {
    variables: proto.variables,
    constraints: proto.constraints.map(({ enforcementLiteral, linear, allDiff }) => ({
      enforcementLiteral,
      constraint: linear
        ? { case: 'linear' as const, value: linear }
        : { case: 'allDiff' as const, value: allDiff! },
    })),
    objective: proto.objective,
    solutionHint: proto.solutionHint,
    assumptions: proto.assumptions,
  })

const small = (change: Partial<Spec> = {}): Spec => ({
  version: 1,
  variables: [
    { name: 'x', min: -3, max: 5 },
    { name: 'y', min: 0, max: 5 },
  ],
  groups: [],
  objectives: [],
  ...change,
})
const atMost = (name: string, rhs: number) => ({
  linear: { terms: [{ var: name, coeff: 1 }], op: '<=' as const, rhs },
})

describe('each conformance fixture', () => {
  for (const name of names) {
    describe(name, () => {
      const spec = specOf(name)
      const soft = spec.groups.filter(({ hard }) => !hard)

      it('has one literal for each soft group, and none for a hard group', () => {
        const { proto, groupLiterals } = compile(spec)
        expect([...groupLiterals.keys()]).toEqual(soft.map(({ key }) => key))
        expect(proto.variables).toHaveLength(spec.variables.length + soft.length)
        for (const [key, literal] of groupLiterals)
          expect(proto.variables[literal]!.name).toBe(`group:${key}`)
      })

      it('enforces each constraint of a soft group with the literal of its group', () => {
        const { proto, groupLiterals } = compile(spec)
        expect(proto.constraints.map(item => item.enforcementLiteral)).toEqual(
          spec.groups.flatMap(({ key, hard, constraints }) =>
            constraints.map(() => (hard ? [] : [groupLiterals.get(key)])),
          ),
        )
      })

      it('gives bytes that the official schema reads as the same model', () => {
        for (const allDifferent of ['native', 'pairwise'] satisfies AllDifferentForm[]) {
          for (const explain of [false, true]) {
            const { proto } = compile(spec, { allDifferent, explain })
            const decoded = fromBinary(CpModelProtoSchema, encode(proto))
            expect(equals(CpModelProtoSchema, decoded, official(proto))).toBe(true)
          }
        }
      })
    })
  }
})

describe('allDifferent (PRD DEC-3)', () => {
  const pairs = (count: number) => (count * (count - 1)) / 2

  for (const name of ['distinct-tables', 'distinct-shelves', 'infeasible-tables']) {
    const spec = specOf(name)
    const sizes = spec.groups.flatMap(group =>
      group.constraints.flatMap(item => ('allDifferent' in item ? [item.allDifferent.length] : [])),
    )
    const linears = spec.groups.flatMap(({ constraints }) => constraints).length - sizes.length

    it(`${name}: the native form is one all_diff constraint`, () => {
      const { proto } = compile(spec)
      expect(
        proto.constraints.filter(({ allDiff }) => allDiff).map(c => c.allDiff!.exprs.length),
      ).toEqual(sizes)
      expect(proto.constraints).toHaveLength(linears + sizes.length)
    })

    it(`${name}: the pairwise form is x - y != 0 for each pair`, () => {
      const { proto } = compile(spec, { allDifferent: 'pairwise' })
      expect(proto.constraints.some(({ allDiff }) => allDiff)).toBe(false)
      const notEqual = proto.constraints.filter(({ linear }) => linear!.domain.length === 4)
      expect(notEqual).toHaveLength(sizes.reduce((total, size) => total + pairs(size), 0))
      for (const { linear } of notEqual) {
        expect(linear!.coeffs).toEqual([1n, -1n])
        expect(linear!.domain.slice(1, 3)).toEqual([-1n, 1n])
      }
    })
  }
})

describe('compile', () => {
  it('gives three literals for three soft groups and one hard group (FR-6)', () => {
    const group = (key: string, hard: boolean) => ({
      key,
      hard,
      priority: 1,
      constraints: [atMost('x', 1)],
    })
    const spec = small({
      groups: [group('a', false), group('h', true), group('b', false), group('c', false)],
    })
    const { proto, groupLiterals } = compile(spec)
    expect([...groupLiterals]).toEqual([
      ['a', 2],
      ['b', 3],
      ['c', 4],
    ])
    expect(proto.constraints.map(item => item.enforcementLiteral)).toEqual([[2], [], [3], [4]])
  })

  it('refuses a spec that is not valid', () => {
    expect(() => compile({ ...small(), version: 2 } as unknown as Spec)).toThrow(InvalidSpecError)
  })

  it('turns each soft group on', () => {
    const { proto, groupLiterals } = compile(specOf('two-groups-conflict'))
    for (const literal of groupLiterals.values())
      expect(proto.variables[literal]!.domain).toEqual([1n, 1n])
    expect(proto.assumptions).toEqual([])
  })

  it('assumes each soft group and has no objective with `explain` (FR-8)', () => {
    const { proto, groupLiterals } = compile(specOf('two-groups-conflict'), { explain: true })
    expect(proto.assumptions).toEqual([...groupLiterals.values()])
    for (const literal of groupLiterals.values())
      expect(proto.variables[literal]!.domain).toEqual([0n, 1n])
    expect(proto.objective).toBeUndefined()
  })

  it('negates a maximize stage, so that the objective value is the score', () => {
    const terms = [{ var: 'y', coeff: 7 }]
    const spec = small({ objectives: [{ name: 'high', sense: 'maximize', terms }] })
    expect(compile(spec).proto.objective).toEqual({
      vars: [1],
      coeffs: [-7n],
      offset: 0,
      scalingFactor: -1,
    })
  })

  it('locks the score of each stage that is done, and gives the next stage', () => {
    const spec = small({
      objectives: [
        { name: 'low', sense: 'minimize', terms: [{ var: 'x', coeff: 1 }] },
        { name: 'high', sense: 'maximize', terms: [{ var: 'y', coeff: 1 }] },
        { name: 'last', sense: 'minimize', terms: [{ var: 'y', coeff: 2 }] },
      ],
    })
    const { proto } = compile(spec, { scores: [-3, 5] })
    const [low, high] = proto.constraints.map(({ linear }) => linear!.domain)
    // A stage that is done can get better, but not worse. This is the lock of the Ruby compiler.
    expect(low![1]).toBe(-3n)
    expect(high![0]).toBe(5n)
    expect(proto.objective).toEqual({ vars: [1], coeffs: [2n], offset: 0, scalingFactor: 1 })
    expect(() => compile(spec, { scores: [1, 2, 3, 4] })).toThrow('4 scores for 3 stages')
  })

  it('gives the last plan as the hint of the model (FR-10)', () => {
    expect(compile(small()).proto.solutionHint).toBeUndefined()
    const { proto } = compile(small(), { hint: { y: 4, x: -3 } })
    expect(proto.solutionHint).toEqual({ vars: [1, 0], values: [4n, -3n] })
    const decoded = fromBinary(CpModelProtoSchema, encode(proto))
    expect(equals(CpModelProtoSchema, decoded, official(proto))).toBe(true)
    expect(() => compile(small(), { hint: { z: 1 } })).toThrow(
      'the hint names z, which is not a variable',
    )
  })

  it('gives an explain solve the hint, and no lock for the scores', () => {
    const spec = small({
      groups: [{ key: 'g', hard: false, priority: 1, constraints: [atMost('x', 1)] }],
      objectives: [{ name: 'low', sense: 'minimize', terms: [{ var: 'x', coeff: 1 }] }],
    })
    const { proto } = compile(spec, { explain: true, scores: [4], hint: { x: 2 } })
    expect(proto.solutionHint).toEqual({ vars: [0], values: [2n] })
    expect(proto.constraints).toHaveLength(1)
  })

  it('writes each operator as a domain inside the limits of CP-SAT', () => {
    const limit = 2n ** 62n
    const domains = (['<=', '>=', '=='] as const).map(op => {
      const constraints = [{ linear: { terms: [{ var: 'x', coeff: 1 }], op, rhs: 4 } }]
      const spec = small({ groups: [{ key: 'g', hard: true, priority: 0, constraints }] })
      return compile(spec).proto.constraints[0]!.linear!.domain
    })
    expect(domains).toEqual([
      [-limit, 4n],
      [4n, limit],
      [4n, 4n],
    ])
  })

  it('has no objective for a spec with no stage, and after the last stage', () => {
    expect(compile(small()).proto.objective).toBeUndefined()
    const spec = small({
      objectives: [{ name: 'low', sense: 'minimize', terms: [{ var: 'x', coeff: 1 }] }],
    })
    expect(compile(spec, { scores: [1] }).proto.objective).toBeUndefined()
  })

  it('adds the coefficients of a variable that a sum has two times', () => {
    const terms = [
      { var: 'x', coeff: 2 },
      { var: 'y', coeff: 1 },
      { var: 'x', coeff: 3 },
    ]
    const spec = small({
      groups: [
        {
          key: 'g',
          hard: true,
          priority: 0,
          constraints: [{ linear: { terms, op: '==', rhs: 4 } }],
        },
      ],
      objectives: [{ name: 'low', sense: 'minimize', terms }],
    })
    const { proto } = compile(spec)
    expect(proto.constraints[0]!.linear).toEqual({
      vars: [0, 1],
      coeffs: [5n, 1n],
      domain: [4n, 4n],
    })
    expect(proto.objective).toMatchObject({ vars: [0, 1], coeffs: [5n, 1n] })
  })

  it('keeps the largest and the smallest integer of a spec in the bytes', () => {
    const { MAX_SAFE_INTEGER: max, MIN_SAFE_INTEGER: min } = Number
    const spec = small({ variables: [{ name: 'x', min, max }] })
    const decoded = fromBinary(CpModelProtoSchema, encode(compile(spec).proto))
    expect(decoded.variables[0]!.domain).toEqual([BigInt(min), BigInt(max)])
  })
})

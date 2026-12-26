// The TypeScript DSL (PRD WI-10, FR-5).
import { describe, expect, it } from 'vitest'
import { InvalidSpecError, validateSpec } from '@truss-ts/spec'
import {
  allDifferent,
  createModel,
  sum,
  type ModelConstraint,
  type Variable,
} from '@truss-ts/model'

/** The one constraint that `build` gives, as the spec has it. */
function linear(build: (x: Variable, y: Variable) => ModelConstraint) {
  const model = createModel()
  model.hard('g', [build(model.int('x', 0, 10), model.int('y', 0, 10))])
  return model.toSpec().groups[0]!.constraints[0]
}

describe('toSpec', () => {
  it('writes two variables, a hard group and a soft group with their priorities (FR-5)', () => {
    const model = createModel()
    const staff = model.int('staff', 0, 20, { label: 'Staff' })
    const bar = model.bool('bar')
    model.hard('enough', [staff.minus(bar.times(2)).atLeast(5)], { priority: 9 })
    model.soft('staff-limit', 3, [staff.atMost(8)], { label: 'No more than 8 staff' })
    model.minimize('cost', staff.times(120).plus(bar.times(50)))
    model.maximize('bars', bar)
    const spec = model.toSpec()
    expect(validateSpec(spec)).toEqual([])
    expect(spec).toEqual({
      version: 1,
      variables: [
        { name: 'staff', min: 0, max: 20, label: 'Staff' },
        { name: 'bar', min: 0, max: 1 },
      ],
      groups: [
        {
          key: 'enough',
          priority: 9,
          hard: true,
          constraints: [
            {
              linear: {
                terms: [
                  { var: 'staff', coeff: 1 },
                  { var: 'bar', coeff: -2 },
                ],
                op: '>=',
                rhs: 5,
              },
            },
          ],
        },
        {
          key: 'staff-limit',
          label: 'No more than 8 staff',
          priority: 3,
          hard: false,
          constraints: [{ linear: { terms: [{ var: 'staff', coeff: 1 }], op: '<=', rhs: 8 } }],
        },
      ],
      objectives: [
        {
          name: 'cost',
          sense: 'minimize',
          terms: [
            { var: 'staff', coeff: 120 },
            { var: 'bar', coeff: 50 },
          ],
        },
        { name: 'bars', sense: 'maximize', terms: [{ var: 'bar', coeff: 1 }] },
      ],
    })
  })

  it('throws the errors of the validator, with their JSON pointers', () => {
    const model = createModel()
    const x = model.int('x', 5, 1)
    model.soft('half', 1, [x.times(0.5).atMost(3)])
    expect(() => model.toSpec()).toThrow(InvalidSpecError)
    expect(() => model.toSpec()).toThrow('/groups/0/constraints/0/linear/terms/0/coeff')
  })

  it('writes the label of a boolean variable', () => {
    const model = createModel()
    model.bool('bar', { label: 'The bar is open' })
    expect(model.toSpec().variables).toEqual([
      { name: 'bar', min: 0, max: 1, label: 'The bar is open' },
    ])
  })

  it('writes the language of a group, and 0 as the priority of a hard group', () => {
    const model = createModel()
    const x = model.int('x', 0, 3)
    model.hard('a', [x.atMost(2)], { language: 'cel', label: 'A' })
    model.soft('b', 4, [x.atMost(1)], { language: 'jdm' })
    const [a, b] = model.toSpec().groups
    expect(a).toMatchObject({ key: 'a', label: 'A', priority: 0, hard: true, language: 'cel' })
    expect(b).toMatchObject({ key: 'b', priority: 4, hard: false, language: 'jdm' })
    expect(Object.keys(a!)).toEqual(['key', 'label', 'priority', 'hard', 'language', 'constraints'])
  })

  it('adds no group when one of its rules is wrong', () => {
    const model = createModel()
    const x = model.int('x', 0, 3)
    expect(() => model.hard('g', [x.atMost(2), x.minus(x).atMost(1)])).toThrow(
      'A rule of the group "g" has no variable',
    )
    expect(model.toSpec().groups).toEqual([])
  })

  it('accepts a label that is undefined, for a variable as for a group', () => {
    const model = createModel()
    const x = model.int('x', 0, 3, { label: undefined })
    model.bool('y', { label: undefined })
    model.hard('g', [x.atMost(2)], { label: undefined })
    const spec = model.toSpec()
    expect(spec.variables.map(variable => Object.keys(variable))).toEqual([
      ['name', 'min', 'max'],
      ['name', 'min', 'max'],
    ])
    expect(Object.keys(spec.groups[0]!)).toEqual(['key', 'priority', 'hard', 'constraints'])
  })

  it('gives a new spec each time, so a change to one does not change the model', () => {
    const model = createModel()
    model.hard('g', [model.int('x', 0, 3).atMost(2)])
    const first = model.toSpec()
    first.groups[0]!.constraints.length = 0
    first.variables[0]!.max = 99
    expect(model.toSpec().groups[0]!.constraints).toHaveLength(1)
    expect(model.toSpec().variables[0]!.max).toBe(3)
  })
})

describe('a linear constraint', () => {
  it('moves the variables to the left and the numbers to the right', () => {
    expect(linear((x, y) => x.plus(3).atMost(y.times(2).plus(10)))).toEqual({
      linear: {
        terms: [
          { var: 'x', coeff: 1 },
          { var: 'y', coeff: -2 },
        ],
        op: '<=',
        rhs: 7,
      },
    })
  })

  it('adds the coefficients of one variable, and leaves out a zero', () => {
    expect(linear((x, y) => sum([x, y, x, y.times(-1)]).equals(4))).toEqual({
      linear: { terms: [{ var: 'x', coeff: 2 }], op: '==', rhs: 4 },
    })
  })

  it('has no negative zero', () => {
    const constraint = linear(x => x.atLeast(0)) as { linear: { rhs: number } }
    expect(Object.is(constraint.linear.rhs, 0)).toBe(true)
  })

  it('multiplies a whole sum', () => {
    expect(linear((x, y) => x.plus(y).minus(1).times(3).equals(0))).toEqual({
      linear: {
        terms: [
          { var: 'x', coeff: 3 },
          { var: 'y', coeff: 3 },
        ],
        op: '==',
        rhs: 3,
      },
    })
  })

  it('refuses a constraint or a stage with no variable, and says why', () => {
    expect(() => linear(x => x.minus(x).atMost(1))).toThrow('has no variable')
    const model = createModel()
    expect(() => model.minimize('cost', sum([]))).toThrow('The stage "cost" has no variable')
  })
})

describe('a stage', () => {
  it('refuses a constant, because the spec cannot hold it and the score would be wrong', () => {
    const model = createModel()
    const x = model.int('x', 0, 3)
    expect(() => model.minimize('cost', x.plus(5))).toThrow('The stage "cost" has a constant (5)')
  })
})

describe('allDifferent', () => {
  it('names its variables', () => {
    expect(linear((x, y) => allDifferent([x, y]))).toEqual({ allDifferent: ['x', 'y'] })
  })
})

describe('a variable of another model', () => {
  it('is refused, also when this model has a variable with that name', () => {
    const other = createModel().int('x', 0, 100)
    const model = createModel()
    model.int('x', 0, 3)
    expect(() => model.hard('g', [other.atMost(1)])).toThrow('"x" is a variable of another model')
    expect(() => model.hard('g', [allDifferent([other, model.int('y', 0, 1)])])).toThrow(
      '"x" is a variable of another model',
    )
    expect(() => model.minimize('cost', other)).toThrow('"x" is a variable of another model')
  })
})

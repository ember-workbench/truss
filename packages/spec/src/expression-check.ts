// Checks the types of an expression. Benchdog, CEL and JDM do not agree on a missing input and on
// the order of strings, so spec v1 refuses both (PRD FR-13). With one type for each operand, an
// expression gives the same result in the three languages.
import { child, type SpecError } from './schema-check'
import type { Expression, InputType } from './types'

const NAMES: Record<InputType, string> = {
  number: 'a number',
  string: 'a string',
  boolean: 'a boolean',
}

/** The errors of a predicate: an expression that must give a boolean. */
export function checkPredicate(
  ast: Expression,
  inputs: Map<string, InputType>,
  pointer: string,
): SpecError[] {
  const errors: SpecError[] = []
  const fail = (at: string, message: string) => errors.push({ pointer: at, message })

  /** Checks an expression that must have the type `wanted`. An unknown type is not an error here. */
  const expect = (expr: Expression, at: string, wanted: InputType | undefined) => {
    const type = typeOf(expr, at)
    if (wanted !== undefined && type !== undefined && type !== wanted)
      fail(at, `must give ${NAMES[wanted]}, not ${NAMES[type]}`)
  }

  /** The type of an expression, or undefined when an error hides it. */
  const typeOf = (expr: Expression, at: string): InputType | undefined => {
    switch (expr.kind) {
      case 'lit':
        return typeof expr.value as InputType
      case 'var': {
        const type = inputs.get(expr.name)
        if (type === undefined)
          fail(
            child(at, 'name'),
            `names an input that the rule does not declare: ${JSON.stringify(expr.name)}. A missing input is out of spec v1`,
          )
        return type
      }
      case 'and':
      case 'or':
        expr.items.forEach((item, i) => expect(item, `${at}/items/${i}`, 'boolean'))
        return 'boolean'
      case 'not':
        expect(expr.item, `${at}/item`, 'boolean')
        return 'boolean'
      case 'arith':
        expect(expr.left, `${at}/left`, 'number')
        expect(expr.right, `${at}/right`, 'number')
        return 'number'
      case 'in': {
        const type = typeOf(expr.item, `${at}/item`)
        expr.list.forEach((item, i) => expect(item, `${at}/list/${i}`, type))
        return 'boolean'
      }
      case 'cond': {
        expect(expr.test, `${at}/test`, 'boolean')
        const type = typeOf(expr.then, `${at}/then`)
        expect(expr.else, `${at}/else`, type)
        return type
      }
      case 'cmp': {
        if (expr.op === '==' || expr.op === '!=') {
          expect(expr.right, `${at}/right`, typeOf(expr.left, `${at}/left`))
          return 'boolean'
        }
        const sides = [expr.left, expr.right].map((side, i) => {
          const sideAt = `${at}/${i === 0 ? 'left' : 'right'}`
          return { at: sideAt, type: typeOf(side, sideAt) }
        })
        if (sides.some(({ type }) => type === 'string'))
          fail(at, 'compares the order of strings, which is out of spec v1. Use ==, != or "in"')
        else
          for (const side of sides)
            if (side.type === 'boolean') fail(side.at, 'must give a number, not a boolean')
        return 'boolean'
      }
    }
  }

  expect(ast, pointer, 'boolean')
  return errors
}

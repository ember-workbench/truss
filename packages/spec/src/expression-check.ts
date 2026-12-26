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
  const check = new PredicateCheck(inputs)
  check.expect(ast, pointer, 'boolean')
  return check.errors
}

/** The type of an expression, or undefined when an error hides it. */
type Type = InputType | undefined
type Operator = Extract<Expression, { kind: 'cmp' }>['op']
type Simple = Extract<Expression, { kind: 'lit' | 'var' | 'not' | 'arith' }>

/**
 * Finds the type of each part of a predicate. The recursion of the lists, `cond` and `cmp` is in
 * `#typeOf` and not in a helper, because one more call for each level lowers the depth that the
 * stack permits.
 */
class PredicateCheck {
  readonly errors: SpecError[] = []
  readonly #inputs: Map<string, InputType>

  constructor(inputs: Map<string, InputType>) {
    this.#inputs = inputs
  }

  /** Checks an expression that must have the type `wanted`. An unknown type is not an error here. */
  expect(expr: Expression, at: string, wanted: Type): void {
    this.#match(this.#typeOf(expr, at), at, wanted)
  }

  #fail(pointer: string, message: string): void {
    this.errors.push({ pointer, message })
  }

  #match(type: Type, at: string, wanted: Type): void {
    if (wanted !== undefined && type !== undefined && type !== wanted)
      this.#fail(at, `must give ${NAMES[wanted]}, not ${NAMES[type]}`)
  }

  #typeOf(expr: Expression, at: string): Type {
    switch (expr.kind) {
      case 'and':
      case 'or':
        expr.items.forEach((item, i) => this.expect(item, `${at}/items/${i}`, 'boolean'))
        return 'boolean'
      case 'in': {
        const type = this.#typeOf(expr.item, `${at}/item`)
        expr.list.forEach((item, i) => this.expect(item, `${at}/list/${i}`, type))
        return 'boolean'
      }
      case 'cond': {
        this.expect(expr.test, `${at}/test`, 'boolean')
        const type = this.#typeOf(expr.then, `${at}/then`)
        this.expect(expr.else, `${at}/else`, type)
        return type
      }
      case 'cmp': {
        const left = this.#typeOf(expr.left, `${at}/left`)
        const right = this.#typeOf(expr.right, `${at}/right`)
        this.#matchSides(expr.op, at, left, right)
        return 'boolean'
      }
      default:
        return this.#simpleTypeOf(expr, at)
    }
  }

  #simpleTypeOf(expr: Simple, at: string): Type {
    switch (expr.kind) {
      case 'lit':
        return typeof expr.value as InputType
      case 'var':
        return this.#inputType(expr.name, at)
      case 'not':
        this.#match(this.#typeOf(expr.item, `${at}/item`), `${at}/item`, 'boolean')
        return 'boolean'
      case 'arith':
        this.#match(this.#typeOf(expr.left, `${at}/left`), `${at}/left`, 'number')
        this.#match(this.#typeOf(expr.right, `${at}/right`), `${at}/right`, 'number')
        return 'number'
    }
  }

  #inputType(name: string, at: string): Type {
    const type = this.#inputs.get(name)
    if (type === undefined)
      this.#fail(
        child(at, 'name'),
        `names an input that the rule does not declare: ${JSON.stringify(name)}. A missing input is out of spec v1`,
      )
    return type
  }

  /** The sides of `==` and `!=` have the same type. Only numbers have an order. */
  #matchSides(op: Operator, at: string, left: Type, right: Type): void {
    if (op === '==' || op === '!=') this.#match(right, `${at}/right`, left)
    else this.#checkOrder(at, left, right)
  }

  #checkOrder(at: string, left: Type, right: Type): void {
    if (left === 'string' || right === 'string') {
      this.#fail(at, 'compares the order of strings, which is out of spec v1. Use ==, != or "in"')
      return
    }
    if (left === 'boolean') this.#fail(`${at}/left`, 'must give a number, not a boolean')
    if (right === 'boolean') this.#fail(`${at}/right`, 'must give a number, not a boolean')
  }
}

type Operator = '<=' | '>=' | '=='

/** A rule between variables. `Model.hard` and `Model.soft` put it in a group. */
export type ModelConstraint =
  | { kind: 'linear'; coeffs: ReadonlyMap<Variable, number>; op: Operator; rhs: number }
  | { kind: 'allDifferent'; variables: readonly Variable[] }

/** A number, a variable or a sum. */
export type Operand = number | Linear

/** A sum of variables, each with a coefficient, and a constant. A sum does not change. */
export class Linear {
  readonly #coeffs: ReadonlyMap<Variable, number> | undefined
  readonly #constant: number

  constructor(coeffs?: ReadonlyMap<Variable, number>, constant = 0) {
    this.#coeffs = coeffs
    this.#constant = constant
  }

  /** The coefficient of each variable. */
  get coeffs(): ReadonlyMap<Variable, number> {
    return this.#coeffs ?? new Map()
  }

  get constant(): number {
    return this.#constant
  }

  plus(other: Operand): Linear {
    return sum([this, other])
  }

  minus(other: Operand): Linear {
    return sum([this, typeof other === 'number' ? -other : other.times(-1)])
  }

  times(factor: number): Linear {
    const coeffs = new Map([...this.coeffs].map(([variable, coeff]) => [variable, coeff * factor]))
    return new Linear(coeffs, this.constant * factor)
  }

  atMost(other: Operand): ModelConstraint {
    return compare(this, '<=', other)
  }

  atLeast(other: Operand): ModelConstraint {
    return compare(this, '>=', other)
  }

  equals(other: Operand): ModelConstraint {
    return compare(this, '==', other)
  }
}

/** An integer variable of one model. `Model.int` and `Model.bool` make it. */
export class Variable extends Linear {
  constructor(
    /** The model of the variable. */
    readonly owner: object,
    readonly name: string,
  ) {
    super()
  }

  override get coeffs(): ReadonlyMap<Variable, number> {
    return new Map([[this, 1]])
  }
}

/** The sum of the items. The variables keep the order in which they come first. */
export function sum(items: Iterable<Operand>): Linear {
  const coeffs = new Map<Variable, number>()
  let constant = 0
  for (const item of items) {
    if (typeof item === 'number') {
      constant += item
      continue
    }
    constant += item.constant
    for (const [variable, coeff] of item.coeffs)
      coeffs.set(variable, (coeffs.get(variable) ?? 0) + coeff)
  }
  return new Linear(coeffs, constant)
}

/** Each variable has a different value. */
export const allDifferent = (variables: Iterable<Variable>): ModelConstraint => ({
  kind: 'allDifferent',
  variables: [...variables],
})

/** The spec has the variables on the left and one number on the right. */
function compare(left: Linear, op: Operator, right: Operand): ModelConstraint {
  const { coeffs, constant } = left.minus(right)
  // 0 - constant: a negation gives -0 for the constant 0.
  return { kind: 'linear', coeffs, op, rhs: 0 - constant }
}

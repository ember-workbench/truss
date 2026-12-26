import {
  assertSpec,
  type Constraint,
  type ExpressionLanguage,
  type Group,
  type Sense,
  type Spec,
  type Term,
} from '@truss-ts/spec'
import { Variable, type Linear, type ModelConstraint } from './expression'

export interface GroupOptions {
  label?: string
  /** The syntax in which the editor shows the expressions. */
  language?: ExpressionLanguage
}

export interface HardGroupOptions extends GroupOptions {
  /** The place in the rule list. Truss never relaxes a hard group. The default is 0. */
  priority?: number
}

/** A model that writes a spec. Add the variables first, then the groups and the stages. */
export class Model {
  readonly #spec: Spec = { version: 1, variables: [], groups: [], objectives: [] }

  /** An integer variable from `min` to `max`. */
  int(name: string, min: number, max: number, options: { label?: string } = {}): Variable {
    const variable: Spec['variables'][number] = { name, min, max, ...options }
    // JSON has no undefined, and the validator refuses it.
    if (variable.label === undefined) delete variable.label
    this.#spec.variables.push(variable)
    return new Variable(this, name)
  }

  /** A variable that is 0 or 1. */
  bool(name: string, options: { label?: string } = {}): Variable {
    return this.int(name, 0, 1, options)
  }

  /** A group of rules that each plan must keep. */
  hard(key: string, rules: Iterable<ModelConstraint>, options: HardGroupOptions = {}): this {
    const { priority = 0, ...rest } = options
    return this.#group({ key, priority, hard: true }, rules, rest)
  }

  /** A group of rules that Truss can relax. The group with the lowest priority goes first. */
  soft(
    key: string,
    priority: number,
    rules: Iterable<ModelConstraint>,
    options: GroupOptions = {},
  ): this {
    return this.#group({ key, priority, hard: false }, rules, options)
  }

  /** The next stage: the lowest value of `value`. The stages run in the order of the calls. */
  minimize(name: string, value: Linear): this {
    return this.#stage(name, 'minimize', value)
  }

  /** The next stage: the highest value of `value`. */
  maximize(name: string, value: Linear): this {
    return this.#stage(name, 'maximize', value)
  }

  /** The spec of the model. It throws InvalidSpecError when the spec is not valid. */
  toSpec(): Spec {
    const spec: unknown = structuredClone(this.#spec)
    assertSpec(spec)
    return spec
  }

  #group(
    { key, priority, hard }: Pick<Group, 'key' | 'priority' | 'hard'>,
    rules: Iterable<ModelConstraint>,
    { label, language }: GroupOptions,
  ): this {
    this.#spec.groups.push({
      key,
      ...(label === undefined ? {} : { label }),
      priority,
      hard,
      ...(language === undefined ? {} : { language }),
      constraints: Array.from(rules, rule =>
        this.#constraint(rule, `A rule of the group "${key}"`),
      ),
    })
    return this
  }

  #constraint(rule: ModelConstraint, what: string): Constraint {
    if (rule.kind === 'allDifferent')
      return { allDifferent: rule.variables.map(variable => this.#nameOf(variable)) }
    return { linear: { terms: this.#terms(rule.coeffs, what), op: rule.op, rhs: rule.rhs } }
  }

  #stage(name: string, sense: Sense, value: Linear): this {
    const what = `The stage "${name}"`
    const terms = this.#terms(value.coeffs, what)
    // The score of a stage is the sum of its terms, so a constant would make it wrong.
    if (value.constant !== 0)
      throw new Error(`${what} has a constant (${value.constant}). A stage can have only variables`)
    this.#spec.objectives.push({ name, sense, terms })
    return this
  }

  #terms(coeffs: ReadonlyMap<Variable, number>, what: string): Term[] {
    const terms = [...coeffs]
      .filter(([, coeff]) => coeff !== 0)
      .map(([variable, coeff]) => ({ var: this.#nameOf(variable), coeff }))
    if (terms.length === 0) throw new Error(`${what} has no variable`)
    return terms
  }

  #nameOf(variable: Variable): string {
    if (variable.owner !== this)
      throw new Error(`${JSON.stringify(variable.name)} is a variable of another model`)
    return variable.name
  }
}

/** A new model with no variables. */
export const createModel = () => new Model()

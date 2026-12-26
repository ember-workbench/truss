import {
  assertSpec,
  type Constraint,
  type Objective,
  type Sense,
  type Spec,
  type Term,
} from '@truss-ts/spec'
import type { ConstraintProto, CpModelProto, LinearProto } from './proto'

/**
 * How the compiler writes `allDifferent` (PRD DEC-3).
 *
 * - `native`: one `all_diff` constraint, for or-tools-wasm.
 * - `pairwise`: one constraint `x - y != 0` for each pair, for cpsat-js. cpsat-js 1.6.0 refuses an
 *   `all_diff` constraint with an enforcement literal.
 */
export type AllDifferentForm = 'native' | 'pairwise'

export interface CompileOptions {
  /** The default is `native`. */
  allDifferent?: AllDifferentForm
  /**
   * The best score of each stage that is done. The model locks them, and its objective is the next
   * stage. The default is no score, so the objective is the first stage.
   */
  scores?: readonly number[]
  /** The last plan: values by variable name. The solver starts its search from it (FR-10). */
  hint?: Readonly<Record<string, number>>
  /** An explain solve: the group literals are assumptions, and there is no objective (FR-8). */
  explain?: boolean
}

export interface Compiled {
  proto: CpModelProto
  /** The variable index of the literal of each soft group. A hard group has no literal. */
  groupLiterals: Map<string, number>
}

/** Above the sum of each valid constraint, and inside the 64-bit limits of CP-SAT. */
const LIMIT = 2n ** 62n

/**
 * Compiles one stage of a spec into a CP-SAT model. The variables of the spec come first, in their
 * order, and then the literal of each soft group. ruby/truss/lib/truss/compiler.rb makes the same
 * model for Ruby. It throws InvalidSpecError for a spec that is not valid.
 */
export function compile(spec: Spec, options: CompileOptions = {}): Compiled {
  assertSpec(spec)
  const { allDifferent = 'native', scores = [], hint, explain = false } = options
  if (scores.length > spec.objectives.length)
    throw new Error(`compile: ${scores.length} scores for ${spec.objectives.length} stages`)

  const { variables, groupLiterals } = variablesOf(spec, explain)
  const indexes = new Map(spec.variables.map(({ name }, i) => [name, i]))
  const sum = (terms: Term[]) => linearOf(terms, indexes)
  const constraints = spec.groups.flatMap(({ key, constraints }): ConstraintProto[] => {
    const literal = groupLiterals.get(key)
    const enforcementLiteral = literal === undefined ? [] : [literal]
    return constraints
      .flatMap(item => constraintsOf(item, sum, allDifferent))
      .map(body => ({ enforcementLiteral, ...body }))
  })
  const solutionHint = hintOf(hint, indexes)
  if (explain) {
    const assumptions = [...groupLiterals.values()]
    return { proto: { variables, constraints, solutionHint, assumptions }, groupLiterals }
  }

  scores.forEach((score, i) => {
    const { sense, terms } = spec.objectives[i]!
    constraints.push(lockOf(sense, sum(terms), score))
  })
  const objective = objectiveOf(spec.objectives[scores.length], sum)
  return {
    proto: { variables, constraints, objective, solutionHint, assumptions: [] },
    groupLiterals,
  }
}

/** The variables of the model, and the index of the literal of each soft group. */
function variablesOf(spec: Spec, explain: boolean) {
  const variables = spec.variables.map(({ name, min, max }) => ({
    name,
    domain: [BigInt(min), BigInt(max)],
  }))
  const groupLiterals = new Map<string, number>()
  for (const { key, hard } of spec.groups) {
    if (hard) continue
    groupLiterals.set(key, variables.length)
    // Only an explain solve can turn a group off.
    variables.push({ name: `group:${key}`, domain: [explain ? 0n : 1n, 1n] })
  }
  return { variables, groupLiterals }
}

type Sum = (terms: Term[]) => LinearProto

/** A stage that is done can get better, but not worse (FR-10). */
function lockOf(sense: Sense, sum: LinearProto, score: number): ConstraintProto {
  const domain = domainOf(sense === 'minimize' ? '<=' : '>=', score)
  return { enforcementLiteral: [], linear: { ...sum, domain } }
}

type Body = Pick<ConstraintProto, 'linear' | 'allDiff'>

function constraintsOf(item: Constraint, sum: Sum, form: AllDifferentForm): Body[] {
  if ('linear' in item) {
    const { terms, op, rhs } = item.linear
    return [{ linear: { ...sum(terms), domain: domainOf(op, rhs) } }]
  }
  const names = item.allDifferent
  if (form === 'native')
    return [
      {
        allDiff: { exprs: names.map(name => ({ ...sum([{ var: name, coeff: 1 }]), offset: 0n })) },
      },
    ]
  const domain = [-LIMIT, -1n, 1n, LIMIT]
  return names.flatMap((first, i) =>
    names.slice(i + 1).map(second => {
      const terms = [
        { var: first, coeff: 1 },
        { var: second, coeff: -1 },
      ]
      return { linear: { ...sum(terms), domain } }
    }),
  )
}

/**
 * The objective of the next stage, if there is one. CP-SAT minimizes. The scaling factor makes the
 * objective value the score of a maximize stage.
 */
function objectiveOf(stage: Objective | undefined, sum: Sum) {
  if (!stage) return undefined
  const { vars, coeffs } = sum(stage.terms)
  return stage.sense === 'minimize'
    ? { vars, coeffs, offset: 0, scalingFactor: 1 }
    : { vars, coeffs: coeffs.map(coeff => -coeff), offset: 0, scalingFactor: -1 }
}

/** A sum can have a variable more than one time. The model has it one time. */
function linearOf(terms: Term[], indexes: Map<string, number>): LinearProto {
  const byIndex = new Map<number, bigint>()
  for (const { var: name, coeff } of terms) {
    const index = indexes.get(name)!
    byIndex.set(index, (byIndex.get(index) ?? 0n) + BigInt(coeff))
  }
  return { vars: [...byIndex.keys()], coeffs: [...byIndex.values()] }
}

function hintOf(hint: CompileOptions['hint'], indexes: Map<string, number>) {
  if (!hint) return hint
  const entries = Object.entries(hint)
  const vars = entries.map(([name]) => {
    const index = indexes.get(name)
    if (index === undefined)
      throw new Error(`compile: the hint names ${name}, which is not a variable`)
    return index
  })
  return { vars, values: entries.map(([, value]) => BigInt(value)) }
}

function domainOf(op: '<=' | '>=' | '==', rhs: number): bigint[] {
  const value = BigInt(rhs)
  return [op === '<=' ? -LIMIT : value, op === '>=' ? LIMIT : value]
}

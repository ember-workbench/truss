// Compiles a fixture to CpModelProto bytes, one model for each objective stage.
//
// The variables come first, in fixture order, then one Boolean literal for each group. Each
// constraint of a group is enforced by the literal of that group, and each group literal is an
// assumption. Stage k minimizes (or maximizes) its terms, with the score of each earlier stage
// fixed to the value that the caller gives.
import { create, toBinary, CpModelProtoSchema } from 'cpsat-js/proto'
import type { Fixture, Term } from './fixture.ts'

const big = (value: number) => BigInt(value)

/** The constraint forms that the compiler writes, as protobuf init objects. */
interface ConstraintInit {
  enforcementLiteral: number[]
  constraint:
    | { case: 'linear'; value: { vars: number[]; coeffs: bigint[]; domain: bigint[] } }
    | {
        case: 'allDiff'
        value: { exprs: { vars: number[]; coeffs: bigint[]; offset: bigint }[] }
      }
}

/** The number of solves that the fixture needs: one for each stage, or one with no objective. */
export const stageCount = (fixture: Fixture) => Math.max(1, fixture.objectives.length)

/**
 * The model bytes of stage `stage` (from 0). `fixedScores` holds the best score of each
 * earlier stage, so it has `stage` items.
 */
/**
 * How the compiler writes an `allDifferent` constraint.
 *
 * - `native`: one `all_diff` constraint. cpsat-js 1.6.0 refuses an `all_diff` with an
 *   enforcement literal (MODEL_INVALID); or-tools-wasm 2.2.1 accepts it.
 * - `pairwise`: one linear constraint `x - y != 0` for each pair. Both ports accept an
 *   enforcement literal on a linear constraint.
 */
export type AllDifferentForm = 'native' | 'pairwise'

export interface CompileOptions {
  allDifferent?: AllDifferentForm
  /**
   * The groups whose literals are assumptions. The default is all groups. The literal of a
   * group that is not in the list is free, so the solve can turn that group off.
   */
  assumptions?: string[]
}

export function compileStage(
  fixture: Fixture,
  stage: number,
  fixedScores: number[],
  options: CompileOptions = {},
): Uint8Array {
  const allDifferentForm = options.allDifferent ?? 'native'
  if (fixedScores.length !== stage)
    throw new Error('compileStage: one fixed score for each earlier stage')
  const index = new Map<string, number>()
  const variables = fixture.vars.map((variable, i) => {
    index.set(variable.name, i)
    return { name: variable.name, domain: [big(variable.min), big(variable.max)] }
  })
  const groupLiteral = new Map<string, number>()
  for (const group of fixture.groups) {
    groupLiteral.set(group, variables.length)
    variables.push({ name: `group:${group}`, domain: [0n, 1n] })
  }
  const ref = (name: string) => {
    const i = index.get(name)
    if (i === undefined) throw new Error(`${fixture.name}: no variable ${name}`)
    return i
  }
  const linear = (terms: Term[]) => ({
    vars: terms.map(([name]) => ref(name)),
    coeffs: terms.map(([, coefficient]) => big(coefficient)),
  })
  const MIN = -(2n ** 62n)
  const MAX = 2n ** 62n
  const constraints = fixture.constraints.flatMap((item): ConstraintInit[] => {
    const enforcementLiteral = item.group === undefined ? [] : [groupLiteral.get(item.group)!]
    if ('linear' in item) {
      const { terms, op, rhs } = item.linear
      const domain =
        op === '<=' ? [MIN, big(rhs)] : op === '>=' ? [big(rhs), MAX] : [big(rhs), big(rhs)]
      return [
        {
          enforcementLiteral,
          constraint: { case: 'linear' as const, value: { ...linear(terms), domain } },
        },
      ]
    }
    if (allDifferentForm === 'pairwise') {
      const names = item.allDifferent
      return names.flatMap((first, i) =>
        names.slice(i + 1).map(second => ({
          enforcementLiteral,
          constraint: {
            case: 'linear' as const,
            value: {
              ...linear([
                [first, 1],
                [second, -1],
              ]),
              domain: [MIN, -1n, 1n, MAX],
            },
          },
        })),
      )
    }
    const exprs = item.allDifferent.map(name => ({ vars: [ref(name)], coeffs: [1n], offset: 0n }))
    return [{ enforcementLiteral, constraint: { case: 'allDiff' as const, value: { exprs } } }]
  })
  fixedScores.forEach((score, i) => {
    const { vars, coeffs } = linear(fixture.objectives[i]!.terms)
    constraints.push({
      enforcementLiteral: [],
      constraint: {
        case: 'linear' as const,
        value: { vars, coeffs, domain: [big(score), big(score)] },
      },
    })
  })
  const stageObjective = fixture.objectives[stage]
  let objective
  if (stageObjective !== undefined) {
    // CP-SAT minimizes. A maximize stage negates the terms and the scaling factor, as the
    // official model builders do, so objective_value is the score of the stage.
    const sign = stageObjective.sense === 'maximize' ? -1 : 1
    const { vars, coeffs } = linear(stageObjective.terms)
    objective = { vars, coeffs: coeffs.map(c => c * big(sign)), offset: 0, scalingFactor: sign }
  }
  const hint = fixture.hint
  const model = create(CpModelProtoSchema, {
    name: `${fixture.name}#${stage}`,
    variables,
    constraints,
    objective,
    assumptions: (options.assumptions ?? fixture.groups).map(group => {
      const literal = groupLiteral.get(group)
      if (literal === undefined) throw new Error(`${fixture.name}: no group ${group}`)
      return literal
    }),
    solutionHint: hint
      ? { vars: Object.keys(hint).map(ref), values: Object.values(hint).map(big) }
      : undefined,
  })
  return toBinary(CpModelProtoSchema, model)
}

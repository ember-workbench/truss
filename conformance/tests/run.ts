// Runs a fixture on one solver. The Vitest suite and the page of the browser run use it.
import { compile, encode } from '@truss-ts/compile'
import type { Solver } from '@truss-ts/solve-wasm'
import type { Spec } from '@truss-ts/spec'
import type { Fixture } from './fixtures.ts'

/** Solves each stage in order. Each stage locks the scores of the stages before it. */
async function solveStages({ allDifferent, solve }: Solver, spec: Spec) {
  const scores: number[] = []
  let status
  do {
    const { proto } = compile(spec, { allDifferent, scores })
    const result = await solve(encode(proto), { threads: 1 })
    status = result.status
    const stage = spec.objectives[scores.length]
    if (status !== 'OPTIMAL' || !stage) break
    const names = spec.variables.map(({ name }) => name)
    scores.push(
      stage.terms.reduce(
        (sum, term) => sum + term.coeff * result.values[names.indexOf(term.var)]!,
        0,
      ),
    )
  } while (scores.length < spec.objectives.length)
  return { status, scores }
}

/** The groups of the conflict set, in alphabetical order. */
async function explain({ allDifferent, solve }: Solver, spec: Spec) {
  const { proto, groupLiterals } = compile(spec, { allDifferent, explain: true })
  const { assumptions } = await solve(encode(proto), { threads: 1 })
  return [...groupLiterals]
    .filter(([, literal]) => assumptions.includes(literal))
    .map(([key]) => key)
    .sort()
}

/** The first difference from the expected result as a sentence, or undefined. */
export async function problemOf(
  solver: Solver,
  { spec, expect }: Fixture,
): Promise<string | undefined> {
  const { status, scores } = await solveStages(solver, spec)
  if (status !== expect.status)
    return `the status is ${status}, and the fixture expects ${expect.status}`
  if (expect.status === 'OPTIMAL')
    return isSame(scores, expect.scores)
      ? undefined
      : `the scores are ${JSON.stringify(scores)}, and the fixture expects ${JSON.stringify(expect.scores)}`
  const conflict = await explain(solver, spec)
  return expect.conflicts.some(expected => isSame(conflict, expected))
    ? undefined
    : `the conflict set is ${JSON.stringify(conflict)}, and the fixture expects one of ${JSON.stringify(expect.conflicts)}`
}

const isSame = (a: unknown[], b: unknown[]) => JSON.stringify(a) === JSON.stringify(b)

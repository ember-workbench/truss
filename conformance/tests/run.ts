// Runs a fixture on one solver. The Vitest suite and the page of the browser run use it.
import { compile, encode } from '@truss-ts/compile'
import { solve, type Solver } from '@truss-ts/solve-wasm'
import type { Spec } from '@truss-ts/spec'
import type { Fixture } from './fixtures.ts'

/** The groups of the conflict set, in alphabetical order. */
async function explain(solver: Solver, spec: Spec) {
  const { proto, groupLiterals } = compile(spec, {
    allDifferent: solver.allDifferent,
    explain: true,
  })
  const { assumptions } = await solver.solve(encode(proto), { threads: 1 })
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
  // The solve machine runs all the stages.
  const machine = solve(spec, { solver })
  await machine.done
  const status = machine.state.value.toUpperCase()
  const scores = machine.solution?.scores ?? []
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

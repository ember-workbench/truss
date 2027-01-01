// Runs a fixture on one solver. The Vitest suite and the page of the browser run use it.
import { solve, type Solver } from '@truss-ts/solve-wasm'
import type { Fixture } from './fixtures.ts'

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
  const conflict = await machine.explain()
  if (!expect.conflicts.some(expected => isSame(conflict, expected)))
    return `the conflict set is ${JSON.stringify(conflict)}, and the fixture expects one of ${JSON.stringify(expect.conflicts)}`
  await machine.relax()
  const relaxed = {
    steps: machine.relaxed,
    status: machine.state.value.toUpperCase(),
    scores: machine.solution?.scores ?? [],
  }
  return expect.relax.some(({ steps, status, scores }) =>
    isSame(relaxed, { steps, status, scores }),
  )
    ? undefined
    : `Relax gives ${JSON.stringify(relaxed)}, and the fixture expects one of ${JSON.stringify(expect.relax)}`
}

const isSame = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

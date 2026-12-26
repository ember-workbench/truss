// Solves each conformance fixture on the two WASM ports, with both forms of allDifferent (PRD
// DEC-3). It uses the adapters of spike FW-2 until WI-12 gives the real ones.
import { beforeAll, describe, expect, it } from 'vitest'
import { compile, encode, type AllDifferentForm } from '@truss-ts/compile'
import type { Spec } from '@truss-ts/spec'
import { createCpsatJsPort } from '../../spikes/fw-2/src/adapters/cpsat-js.ts'
import { createOrToolsWasmPort } from '../../spikes/fw-2/src/adapters/or-tools-wasm.ts'
import type { Port } from '../../spikes/fw-2/src/port.ts'
import { fixtures } from './fixtures.ts'

const RUNS: { port: string; form: AllDifferentForm }[] = [
  { port: 'or-tools-wasm', form: 'native' },
  { port: 'or-tools-wasm', form: 'pairwise' },
  { port: 'cpsat-js', form: 'pairwise' },
]
const ports = new Map<string, Port>()

/** Solves each stage in order. Each stage locks the scores of the stages before it. */
async function solveStages(port: Port, spec: Spec, allDifferent: AllDifferentForm) {
  const scores: number[] = []
  let status
  do {
    const { proto } = compile(spec, { allDifferent, scores })
    const result = await port.solve(encode(proto))
    status = result.status
    if (status !== 'OPTIMAL') break
    // A maximize stage with the score 0 gives -0 on both ports. `+ 0` makes it 0.
    if (spec.objectives.length > 0) scores.push(result.objective + 0)
  } while (scores.length < spec.objectives.length)
  return { status, scores }
}

/** The groups of the conflict set, in alphabetical order. */
async function explain(port: Port, spec: Spec, allDifferent: AllDifferentForm) {
  const { proto, groupLiterals } = compile(spec, { allDifferent, explain: true })
  const { assumptions } = await port.solve(encode(proto))
  return [...groupLiterals]
    .filter(([, literal]) => assumptions.includes(literal))
    .map(([key]) => key)
    .sort()
}

beforeAll(async () => {
  for (const port of [await createOrToolsWasmPort(), await createCpsatJsPort()])
    ports.set(port.name, port)
}, 60_000)

for (const { port: name, form } of RUNS) {
  describe(`${name}, ${form} allDifferent`, () => {
    for (const { fixture } of fixtures) {
      it(
        fixture.name,
        async () => {
          const port = ports.get(name)!
          const { status, scores } = await solveStages(port, fixture.spec, form)
          expect(status).toBe(fixture.expect.status)
          if (fixture.expect.status === 'OPTIMAL') {
            expect(scores).toEqual(fixture.expect.scores)
            return
          }
          expect(fixture.expect.conflicts).toContainEqual(await explain(port, fixture.spec, form))
        },
        30_000,
      )
    }
  })
}

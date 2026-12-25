// Solves each conformance fixture on the two WASM ports, with both forms of allDifferent (PRD
// DEC-3). It uses the compiler and the adapters of spike FW-2 until WI-11 and WI-12 give the real
// ones.
import { beforeAll, describe, expect, it } from 'vitest'
import type { Spec } from '@truss-ts/spec'
import { createCpsatJsPort } from '../../spikes/fw-2/src/adapters/cpsat-js.ts'
import { createOrToolsWasmPort } from '../../spikes/fw-2/src/adapters/or-tools-wasm.ts'
import { compileStage, type AllDifferentForm } from '../../spikes/fw-2/src/compile.ts'
import type { Fixture as SpikeFixture } from '../../spikes/fw-2/src/fixture.ts'
import type { Port } from '../../spikes/fw-2/src/port.ts'
import { solveFixture } from '../../spikes/fw-2/src/run.ts'
import { fixtures } from './fixtures.ts'

/** The spec in the form of the spike. A constraint of a hard group has no group there. */
function toSpike(name: string, spec: Spec): SpikeFixture {
  const terms = (list: { var: string; coeff: number }[]) =>
    list.map((term): [string, number] => [term.var, term.coeff])
  return {
    name,
    description: '',
    vars: spec.variables,
    groups: spec.groups.filter(({ hard }) => !hard).map(({ key }) => key),
    constraints: spec.groups.flatMap(({ key, hard, constraints }) =>
      constraints.map(item => ({
        ...(hard ? {} : { group: key }),
        ...('linear' in item
          ? { linear: { ...item.linear, terms: terms(item.linear.terms) } }
          : item),
      })),
    ),
    objectives: spec.objectives.map(stage => ({ ...stage, terms: terms(stage.terms) })),
    expect: { status: 'UNKNOWN' },
  }
}

const RUNS: { port: string; form: AllDifferentForm }[] = [
  { port: 'or-tools-wasm', form: 'native' },
  { port: 'or-tools-wasm', form: 'pairwise' },
  { port: 'cpsat-js', form: 'pairwise' },
]
const ports = new Map<string, Port>()

beforeAll(async () => {
  for (const port of [await createOrToolsWasmPort(), await createCpsatJsPort()])
    ports.set(port.name, port)
}, 60_000)

for (const { port, form } of RUNS) {
  describe(`${port}, ${form} allDifferent`, () => {
    for (const { fixture } of fixtures) {
      it(
        fixture.name,
        async () => {
          const model = toSpike(fixture.name, fixture.spec)
          const run = await solveFixture(ports.get(port)!, model, { allDifferent: form })
          expect(run.status).toBe(fixture.expect.status)
          if (fixture.expect.status === 'OPTIMAL') {
            // A maximize stage with the score 0 gives -0 on both ports. `+ 0` makes it 0.
            expect(run.scores.map(score => score + 0)).toEqual(fixture.expect.scores)
            return
          }
          const explain = { ...model, objectives: [] }
          const bytes = compileStage(explain, 0, [], { allDifferent: form })
          const { assumptions } = await ports.get(port)!.solve(bytes)
          const conflict = assumptions.map(i => model.groups[i - model.vars.length]!).sort()
          expect(fixture.expect.conflicts).toContainEqual(conflict)
        },
        30_000,
      )
    }
  })
}

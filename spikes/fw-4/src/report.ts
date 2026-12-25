// Writes results/conflicts.json: the conflict set of each infeasible fixture on each port.
//   node spikes/fw-4/src/report.ts
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createCpsatJsPort } from '../../fw-2/src/adapters/cpsat-js.ts'
import { createOrToolsWasmPort } from '../../fw-2/src/adapters/or-tools-wasm.ts'
import { loadFixtures } from '../../fw-2/src/load-fixtures.ts'
import { reportConflict, type ConflictReport, type Explainer } from './explain.ts'

const orTools = await createOrToolsWasmPort()
const cpsat = await createCpsatJsPort()
const explainers: [string, Explainer, 'native' | 'pairwise'][] = [
  ['or-tools-wasm', bytes => orTools.solve(bytes), 'native'],
  ['cpsat-js (pairwise)', bytes => cpsat.solve(bytes), 'pairwise'],
]
const rows: ConflictReport[] = []
for (const fixture of loadFixtures().filter(f => f.expect.status === 'INFEASIBLE'))
  for (const [port, explain, form] of explainers)
    rows.push(await reportConflict(port, explain, fixture, form))
const out = join(import.meta.dirname, '..', 'results')
mkdirSync(out, { recursive: true })
writeFileSync(join(out, 'conflicts.json'), JSON.stringify(rows, null, 2) + '\n')
console.table(
  rows.map(({ fixture, port, size, set, expected, irreducible }) => ({
    fixture,
    port,
    size,
    set: set.join(' '),
    expected,
    irreducible,
  })),
)

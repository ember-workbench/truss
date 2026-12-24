// Runs the FW-2 bench in Node and writes results/node.json.
//   node spikes/fw-2/bench/node.ts
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createCpsatJsPort } from '../src/adapters/cpsat-js.ts'
import { createOrToolsWasmPort } from '../src/adapters/or-tools-wasm.ts'
import { bench } from '../src/bench.ts'
import { loadFixtures } from '../src/load-fixtures.ts'

const rows = await bench([await createOrToolsWasmPort(), await createCpsatJsPort()], loadFixtures())
const out = join(import.meta.dirname, '..', 'results')
mkdirSync(out, { recursive: true })
const result = { runtime: `node ${process.versions.node}`, rows }
writeFileSync(join(out, 'node.json'), JSON.stringify(result, null, 2) + '\n')
console.table(
  rows.map(({ fixture, port, status, medianMs }) => ({ fixture, port, status, medianMs })),
)

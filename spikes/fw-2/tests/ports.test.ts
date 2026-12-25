// Spike FW-2 (PRD WI-2): or-tools-wasm and cpsat-js get the same CpModelProto bytes, on one
// worker, and must give the same status and the same score for each stage.
import { beforeAll, describe, expect, it } from 'vitest'
import { createCpsatJsPort } from '../src/adapters/cpsat-js.ts'
import { createOrToolsWasmPort } from '../src/adapters/or-tools-wasm.ts'
import { loadFixtures } from '../src/load-fixtures.ts'
import type { Port } from '../src/port.ts'
import { solveFixture } from '../src/run.ts'

const fixtures = loadFixtures()
const usesAllDifferent = (name: string) =>
  fixtures
    .find(fixture => fixture.name === name)!
    .constraints.some(item => 'allDifferent' in item && item.group !== undefined)
let orToolsWasm: Port
let cpsatJs: Port

beforeAll(async () => {
  ;[orToolsWasm, cpsatJs] = [await createOrToolsWasmPort(), await createCpsatJsPort()]
}, 60_000)

describe('FW-2: two WASM ports solve the same CpModelProto (pairwise allDifferent)', () => {
  it('has fixtures', () => {
    expect(fixtures.length).toBeGreaterThanOrEqual(5)
  })

  for (const fixture of fixtures) {
    it(`${fixture.name}: same status and stage scores on both ports`, async () => {
      const options = { allDifferent: 'pairwise' as const }
      const orTools = await solveFixture(orToolsWasm, fixture, options)
      const cpsat = await solveFixture(cpsatJs, fixture, options)
      expect(orTools.models).toEqual(cpsat.models)
      expect(orTools.status).toBe(cpsat.status)
      expect(orTools.scores).toEqual(cpsat.scores)
      expect(orTools.status).toBe(fixture.expect.status)
      if (fixture.expect.scores) expect(orTools.scores).toEqual(fixture.expect.scores)
    }, 30_000)
  }
})

describe('FW-2: the native all_diff with an enforcement literal', () => {
  for (const fixture of fixtures) {
    const differs = usesAllDifferent(fixture.name)
    it(`${fixture.name}: ${differs ? 'cpsat-js refuses the model' : 'same result on both ports'}`, async () => {
      const orTools = await solveFixture(orToolsWasm, fixture)
      const cpsat = await solveFixture(cpsatJs, fixture)
      expect(orTools.status).toBe(fixture.expect.status)
      if (differs) {
        // The recorded difference of FW-2. See spikes/REPORT.md.
        expect(cpsat.status).toBe('MODEL_INVALID')
      } else {
        expect(cpsat.status).toBe(orTools.status)
        expect(cpsat.scores).toEqual(orTools.scores)
      }
    }, 30_000)
  }
})

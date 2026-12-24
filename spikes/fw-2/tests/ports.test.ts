// Spike FW-2 (PRD WI-2): or-tools-wasm and cpsat-js get the same CpModelProto bytes, on one
// worker, and must give the same status and the same score for each stage.
import { beforeAll, describe, expect, it } from 'vitest'
import { createCpsatJsPort } from '../src/adapters/cpsat-js.ts'
import { createOrToolsWasmPort } from '../src/adapters/or-tools-wasm.ts'
import { loadFixtures } from '../src/load-fixtures.ts'
import type { Port } from '../src/port.ts'
import { solveFixture } from '../src/run.ts'

const fixtures = loadFixtures()
let ports: Port[] = []

beforeAll(async () => {
  ports = [await createOrToolsWasmPort(), await createCpsatJsPort()]
}, 60_000)

describe('FW-2: two WASM ports solve the same CpModelProto', () => {
  it('has fixtures', () => {
    expect(fixtures.length).toBeGreaterThanOrEqual(5)
  })

  for (const fixture of fixtures) {
    it(`${fixture.name}: same status and stage scores on both ports`, async () => {
      const [orTools, cpsat] = await Promise.all(ports.map(port => solveFixture(port, fixture)))
      expect(orTools!.models).toEqual(cpsat!.models)
      expect(orTools!.status).toBe(cpsat!.status)
      expect(orTools!.scores).toEqual(cpsat!.scores)
      expect(orTools!.status).toBe(fixture.expect.status)
      if (fixture.expect.scores) expect(orTools!.scores).toEqual(fixture.expect.scores)
    }, 30_000)
  }
})

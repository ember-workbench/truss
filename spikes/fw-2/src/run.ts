// Solves a fixture on one port: each stage in order, with the scores of the earlier stages
// fixed. The result is the last status and the score of each stage.
import { compileStage, stageCount, type CompileOptions } from './compile.ts'
import type { Fixture, Status } from './fixture.ts'
import type { Port } from './port.ts'

export interface FixtureRun {
  status: Status
  scores: number[]
  /** The model bytes of each stage, for a check that both ports got the same bytes. */
  models: Uint8Array[]
}

export async function solveFixture(
  port: Port,
  fixture: Fixture,
  options: CompileOptions = {},
): Promise<FixtureRun> {
  const scores: number[] = []
  const models: Uint8Array[] = []
  let status: Status = 'UNKNOWN'
  for (let stage = 0; stage < stageCount(fixture); stage++) {
    const bytes = compileStage(fixture, stage, scores, options)
    models.push(bytes)
    const result = await port.solve(bytes)
    status = result.status
    if (status !== 'OPTIMAL' && status !== 'FEASIBLE') break
    if (fixture.objectives[stage] !== undefined) scores.push(result.objective)
  }
  return { status, scores, models }
}

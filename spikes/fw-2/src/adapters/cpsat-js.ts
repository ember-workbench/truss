// The cpsat-js port. The portable build has no threads, so the solve uses one worker.
// CpSolver.solve() takes a model object, so the adapter gives it one whose proto is the
// decoded bytes. cpsat-js encodes that proto again, with the same schema.
import { CpSolver } from 'cpsat-js/portable'
import type { CpModel } from 'cpsat-js'
import { fromBinary, CpModelProtoSchema } from 'cpsat-js/proto'
import { statusName } from '../fixture.ts'
import type { Port } from '../port.ts'

export const CPSAT_JS_VERSION = '1.6.0'

export async function createCpsatJsPort(): Promise<Port> {
  const solver = await CpSolver.create()
  return {
    name: 'cpsat-js',
    version: CPSAT_JS_VERSION,
    solve(bytes) {
      const proto = fromBinary(CpModelProtoSchema, bytes)
      const model = { toProto: () => proto } as unknown as CpModel
      const result = solver.solve(model, { numWorkers: 1 })
      return Promise.resolve({
        status: statusName(result.status),
        objective: result.objectiveValue,
        assumptions: result.response.sufficientAssumptionsForInfeasibility.map(Number),
      })
    },
  }
}

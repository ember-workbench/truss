// The or-tools-wasm port. The executor is `direct`, so the solve stays in this process: no
// worker, no server and no cloud call. The solve uses one worker.
import { CpSat } from 'or-tools-wasm/cp-sat'
import { statusName } from '../fixture.ts'
import type { Port } from '../port.ts'

export const OR_TOOLS_WASM_VERSION = '2.2.1'

export async function createOrToolsWasmPort(): Promise<Port> {
  return {
    name: 'or-tools-wasm',
    version: OR_TOOLS_WASM_VERSION,
    async solve(bytes) {
      const { response } = await CpSat.solveProto(bytes, { executor: 'direct', numWorkers: 1 })
      if (response === null) throw new Error('or-tools-wasm: the solve gave no response')
      return {
        status: statusName(response.status as number | string | undefined),
        objective: Number(response.objectiveValue ?? 0),
        assumptions: (response.sufficientAssumptionsForInfeasibility ?? []).map(Number),
      }
    },
  }
}

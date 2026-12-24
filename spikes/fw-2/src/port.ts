// The shape of one WASM port, as the spike uses it.
import type { Status } from './fixture.ts'

export interface PortResult {
  status: Status
  /** The objective value of the response. 0 when the model has no objective. */
  objective: number
  /** sufficient_assumptions_for_infeasibility: variable indexes of the group literals. */
  assumptions: number[]
}

export interface Port {
  name: string
  version: string
  /** Solves the bytes of one CpModelProto on one worker. */
  solve(bytes: Uint8Array): Promise<PortResult>
}

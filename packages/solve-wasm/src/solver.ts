import type { AllDifferentForm } from '@truss-ts/compile'

/** The CP-SAT status of a solve. */
export type SolverStatus = 'UNKNOWN' | 'MODEL_INVALID' | 'FEASIBLE' | 'INFEASIBLE' | 'OPTIMAL'

/** The names in the order of the numbers of the CpSolverStatus enum. */
const STATUSES: SolverStatus[] = ['UNKNOWN', 'MODEL_INVALID', 'FEASIBLE', 'INFEASIBLE', 'OPTIMAL']

/** A port gives a status as its name or as its number. */
export function statusOf(status: number | string | undefined): SolverStatus {
  const name = STATUSES.find((name, number) => status === name || status === number)
  if (name === undefined) throw new Error(`${status} is not a CP-SAT status`)
  return name
}

export interface SolverOptions {
  /** More than one thread needs the COOP and COEP headers in a browser (PRD NFR-1). */
  threads: number
  /** The solver stops after this time and gives its best solution. The default is no limit. */
  timeLimitMs?: number
  /** Each better solution: the value of each variable of the model, by its index. */
  onSolution?: (values: number[]) => void
  /** Stops the solve. The promise can then reject. */
  signal?: AbortSignal
}

export interface SolverResult {
  status: SolverStatus
  /** The value of each variable of the model, by its index. It is empty with no solution. */
  values: number[]
  /** For INFEASIBLE: the literals of the conflict set (sufficient_assumptions_for_infeasibility). */
  assumptions: number[]
  /** The time of the solver, with no time to load it. */
  timeMs: number
}

/** One build of CP-SAT. It solves the bytes of a CpModelProto. */
export interface Solver {
  readonly name: string
  readonly version: string
  /** The form of `allDifferent` that this build accepts (PRD DEC-3). */
  readonly allDifferent: AllDifferentForm
  solve(model: Uint8Array, options: SolverOptions): Promise<SolverResult>
}

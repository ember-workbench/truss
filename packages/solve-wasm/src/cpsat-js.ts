import type { CpModel, CpSolver } from 'cpsat-js'
import { statusOf, type Solver } from './solver'

/** One WASM instance for all the solves. */
let instance: Promise<CpSolver> | undefined

/**
 * The second solver, cpsat-js (PRD DEC-3). Install `cpsat-js` to use it.
 *
 * It solves on the thread of the caller, on one worker, so it blocks a page. `threads` has no effect.
 * `signal` has an effect only before the solve starts, for example during the load.
 */
export const cpsatJs = (): Solver => ({
  name: 'cpsat-js',
  version: '1.6.0',
  allDifferent: 'pairwise',
  async solve(model, { timeLimitMs, onSolution, signal }) {
    const [port, { CpModelProtoSchema, fromBinary }] = await Promise.all([
      import('cpsat-js/portable'),
      import('cpsat-js/proto'),
    ])
    instance ??= port.CpSolver.create().catch((error: unknown) => {
      // The next solve loads the WASM file again.
      instance = undefined
      throw error
    })
    // The port takes a model object and reads only its proto.
    const proto = fromBinary(CpModelProtoSchema, model)
    const solver = await instance
    signal?.throwIfAborted()
    const { status, response } = solver.solve({ toProto: () => proto } as unknown as CpModel, {
      numWorkers: 1,
      ...(timeLimitMs === undefined ? {} : { maxTimeInSeconds: timeLimitMs / 1000 }),
      ...(onSolution && {
        onSolution: ({ response }) => onSolution(response.solution.map(Number)),
      }),
    })
    return {
      status: statusOf(status),
      values: response.solution.map(Number),
      assumptions: response.sufficientAssumptionsForInfeasibility.map(Number),
      timeMs: response.wallTime * 1000,
    }
  },
})

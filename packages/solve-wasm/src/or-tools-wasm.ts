import { statusOf, type Solver } from './solver'

/** The end of the last solve. The package has one worker, and it refuses a second solve. */
let last: Promise<unknown> = Promise.resolve()

/** Runs `job` when each job before it has ended, with a result or with an error. */
function inTurn<T>(job: () => Promise<T>): Promise<T> {
  const result = last.then(job)
  last = result.catch(() => {})
  return result
}

/**
 * The default solver, or-tools-wasm (PRD DEC-3). The first solve loads the WASM file. Solves at the
 * same time run one after the other.
 *
 * It solves in a worker. In the page itself, a solve blocks the page, and each solution arrives
 * only at the end. The worker needs no COOP and COEP headers.
 */
export const orToolsWasm = (): Solver => ({
  name: 'or-tools-wasm',
  version: '2.2.1',
  allDifferent: 'native',
  async solve(model, { threads, timeLimitMs, onSolution, signal }) {
    const { CpSat, setCloudNoticeEnabled } = await import('or-tools-wasm/cp-sat')
    // The package prints an advertisement for its cloud service in the console.
    setCloudNoticeEnabled(false)
    const { response } = await inTurn(() =>
      CpSat.solveProto(model, {
        executor: 'worker',
        numWorkers: threads,
        ...(timeLimitMs === undefined ? {} : { maxTimeInSeconds: timeLimitMs / 1000 }),
        ...(signal && { signal }),
        ...(onSolution && {
          eventMask: { solution: true },
          onEvent: event => {
            if (event.type === 'solution') onSolution(numbers(event.response.solution))
          },
        }),
      }),
    )
    if (response === null) throw new Error('or-tools-wasm gave no response')
    return {
      status: statusOf(response.status),
      values: numbers(response.solution),
      assumptions: numbers(response.sufficientAssumptionsForInfeasibility),
      timeMs: (response.wallTime ?? 0) * 1000,
    }
  },
})

/** The port gives an int64 as a bigint. A value of a valid spec fits in a number. */
const numbers = (values: Iterable<unknown> | null | undefined) => Array.from(values ?? [], Number)

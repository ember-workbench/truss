import { statusOf, type Solver } from './solver'

/** The end of each solve until now. The package has one worker, and it refuses a second solve. */
let last: Promise<unknown> = Promise.resolve()

/**
 * Runs `job` when each job before it has ended, with a result or with an error. An abort during the
 * wait rejects at once, and the jobs after it keep their place.
 */
function inTurn<T>(job: () => Promise<T>, signal: AbortSignal | undefined): Promise<T> {
  const result = waitFor(last, signal).then(job)
  last = last.then(() => result).catch(() => {})
  return result
}

/** Waits for `turn`. It rejects with the reason of the signal when that one aborts first. */
async function waitFor(turn: Promise<unknown>, signal: AbortSignal | undefined): Promise<void> {
  signal?.throwIfAborted()
  let onAbort!: () => void
  const aborted = new Promise<never>((_, reject) => {
    onAbort = () => reject(signal?.reason)
  })
  signal?.addEventListener('abort', onAbort)
  try {
    await Promise.race([turn, aborted])
  } finally {
    signal?.removeEventListener('abort', onAbort)
  }
}

/**
 * The default solver, or-tools-wasm (PRD DEC-3). The first solve loads the WASM file.
 *
 * Solves at the same time take turns. Each stage of a machine is one solve, so a later machine can
 * also hold back the first one between two stages, also past its `timeLimitMs`.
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
    const solveModel = () =>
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
      })
    const { response } = await inTurn(solveModel, signal)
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

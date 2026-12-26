import { Machine, State, transition } from '@switchyard-ts/core'
import { compile, encode } from '@truss-ts/compile'
import type { Spec } from '@truss-ts/spec'
import type { Solver, SolverResult } from './solver'

/** The states of a solve (PRD FR-7). */
export class SolveState extends State {
  declare private readonly brand: never
  static Idle = SolveState.of('idle')
  static Solving = SolveState.of('solving')
  static Improving = SolveState.of('improving')
  static Optimal = SolveState.of('optimal')
  static Infeasible = SolveState.of('infeasible')
  static Timeout = SolveState.of('timeout')
}

const RUNNING = [SolveState.Solving, SolveState.Improving]
const DONE = [SolveState.Optimal, SolveState.Infeasible, SolveState.Timeout]

export interface Solution {
  /** The value of each variable of the spec, by its name. */
  values: Record<string, number>
  /** The score of each stage. A spec with no stage has an empty list. */
  scores: number[]
}

export interface MachineOptions {
  /** The solver stops after this time. The time to load the solver does not count. */
  timeLimitMs?: number
  /** The default is 1. More threads need the COOP and COEP headers in a browser (PRD NFR-1). */
  threads?: number
}

/**
 * One solve at a time. `solve` starts it, `edit` goes back to idle, and `stop` ends the machine. The
 * solver sends the other events. A machine runs one stage: PRD WI-13 adds the next stages.
 */
export class SolveMachine extends Machine<SolveState> {
  readonly #solver: Solver
  #abort = new AbortController()
  #done: Promise<void> = Promise.resolve()

  /** Each solution of the last solve. Each one is better than the one before it. */
  solutions: Solution[] = []
  /** The error that ended the last solve. */
  error: Error | undefined

  constructor(solver: Solver) {
    super()
    this.#solver = solver
  }

  /** The best solution of the last solve. */
  get solution(): Solution | undefined {
    return this.solutions.at(-1)
  }

  /** Resolves when the last solve has a result, and rejects when an error ends it. */
  get done(): Promise<void> {
    return this.#done
  }

  @transition({ from: SolveState.Idle, to: SolveState.Solving })
  solve(spec: Spec, options: MachineOptions = {}): void {
    this.solutions = []
    this.error = undefined
    this.#abort = new AbortController()
    this.#done = this.#run(spec, options, this.#abort.signal)
    // A caller that does not read `done` gets the error from `error`.
    this.#done.catch(() => {})
  }

  /** The solver found a solution that is better than the last one. */
  @transition({ from: RUNNING, to: SolveState.Improving })
  improve(solution: Solution): void {
    this.solutions = [...this.solutions, solution]
  }

  /** The solver proved that the last solution is the best one. */
  @transition({ from: SolveState.Improving, to: SolveState.Optimal })
  prove(): void {}

  /** The solver proved that there is no solution. */
  @transition({ from: SolveState.Solving, to: SolveState.Infeasible })
  refute(): void {}

  /** The time limit ended the solve. The last solution stays. */
  @transition({ from: RUNNING, to: SolveState.Timeout })
  expire(): void {}

  @transition({ from: RUNNING, to: SolveState.Idle })
  fail(error: Error): void {
    this.error = error
  }

  /** The spec changed, so the result is out of date. */
  @transition({ from: DONE, to: SolveState.Idle })
  edit(): void {}

  /** Ends the machine and its solve. */
  override stop(): this {
    this.#abort.abort()
    return super.stop()
  }

  async #run(spec: Spec, options: MachineOptions, signal: AbortSignal): Promise<void> {
    // The machine is in the transition to `solving` until the next microtask.
    await Promise.resolve()
    try {
      const result = await this.#solver.solve(this.#modelOf(spec), {
        threads: options.threads ?? 1,
        timeLimitMs: options.timeLimitMs,
        signal,
        onSolution: values => {
          if (!signal.aborted) this.improve(solutionOf(spec, values))
        },
      })
      if (!signal.aborted) this.#finish(spec, result)
    } catch (cause) {
      if (signal.aborted) return
      const error = cause instanceof Error ? cause : new Error(String(cause))
      this.fail(error)
      throw error
    }
  }

  #modelOf(spec: Spec): Uint8Array {
    const { proto } = compile(spec, { allDifferent: this.#solver.allDifferent })
    const stages = spec.objectives.length
    // The first stage alone is not the best plan of the spec, so it must not look like one.
    if (stages > 1) throw new Error(`The solve machine runs one stage, and the spec has ${stages}`)
    return encode(proto)
  }

  #finish(spec: Spec, { status, values }: SolverResult): void {
    if (status === 'MODEL_INVALID') throw new Error(`${this.#solver.name} refused the model`)
    if (status === 'INFEASIBLE') return this.refute()
    // A solver can prove its first solution before it streams one.
    if (status !== 'UNKNOWN') {
      const last = solutionOf(spec, values)
      if (!isSame(this.solution, last)) this.improve(last)
    }
    if (status === 'OPTIMAL') this.prove()
    else this.expire()
  }
}

/** The variables of the spec come first in the model, in the same order (see `compile`). */
function solutionOf(spec: Spec, values: number[]): Solution {
  const byName = Object.fromEntries(spec.variables.map(({ name }, i) => [name, values[i]!]))
  return {
    values: byName,
    // From the values, not from the objective value of the solver, because that one is a float. The
    // sum starts with 0, so a score is never -0.
    scores: spec.objectives.map(({ terms }) =>
      terms.reduce((total, term) => total + term.coeff * byName[term.var]!, 0),
    ),
  }
}

const isSame = (a: Solution | undefined, b: Solution) =>
  a !== undefined && Object.entries(b.values).every(([name, value]) => a.values[name] === value)

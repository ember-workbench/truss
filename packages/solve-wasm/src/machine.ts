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
  /**
   * The time limit of all the stages. It is the time of the solver only. The time to load it does not
   * count, and the time in which a stage waits for the solve of a different machine does not count.
   */
  timeLimitMs?: number
  /** The default is 1. More threads need the COOP and COEP headers in a browser (PRD NFR-1). */
  threads?: number
}

/**
 * One solve at a time. `solve` starts it, `edit` goes back to idle, and `stop` ends the machine. The
 * solver sends the other events. The machine solves each stage of the spec in order. Each stage locks
 * the scores of the stages before it, and gets the last plan as its hint (PRD FR-10).
 */
export class SolveMachine extends Machine<SolveState> {
  readonly #solver: Solver
  #abort = new AbortController()
  /** False while the solver can still send a solution of the last solve, also after an error. */
  #ended = true
  #done: Promise<void> = Promise.resolve()

  /**
   * Each solution of the last solve. Each one is better than the one before it: the first stage with
   * a different score decides.
   */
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
    // A late solution of the last solve must not get into this one.
    if (!this.#ended) this.#abort.abort()
    this.#ended = false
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

  /** The solver proved that the last solution is the best one in each stage. */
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
    if (signal.aborted) return
    try {
      const state = await this.#runStages(spec, options, signal)
      if (signal.aborted) return
      this.#ended = true
      this.#finish(state)
    } catch (cause) {
      if (signal.aborted) return
      const error = cause instanceof Error ? cause : new Error(String(cause))
      this.fail(error)
      throw error
    }
  }

  #finish(state: SolveState): void {
    if (state === SolveState.Optimal) this.prove()
    else if (state === SolveState.Infeasible) this.refute()
    else this.expire()
  }

  /** Solves each stage in order, and gives the last state of the machine. */
  async #runStages(spec: Spec, options: MachineOptions, signal: AbortSignal): Promise<SolveState> {
    const add = (values: number[]) => {
      const next = solutionOf(spec, values)
      if (!signal.aborted && isBetter(spec, next, this.solution)) this.improve(next)
    }
    let timeLimitMs = options.timeLimitMs
    for (let stage = 0; ; stage++) {
      const result = await this.#solver.solve(this.#modelOf(spec, stage), {
        threads: options.threads ?? 1,
        timeLimitMs,
        signal,
        onSolution: add,
      })
      if (signal.aborted) return SolveState.Idle
      const end = this.#endOf(result, add)
      if (end) return end
      if (stage + 1 >= spec.objectives.length) return SolveState.Optimal
      timeLimitMs = timeLeft(timeLimitMs, result)
      // 0 is no limit for some solvers, so a stage with no time does not start.
      if (isOver(timeLimitMs)) return SolveState.Timeout
    }
  }

  /** The bytes of the model of a stage. */
  #modelOf(spec: Spec, stage: number): Uint8Array {
    const { proto } = compile(spec, {
      allDifferent: this.#solver.allDifferent,
      scores: this.solution?.scores.slice(0, stage),
      hint: this.solution?.values,
    })
    return encode(proto)
  }

  /** The state in which a result ends the solve, or undefined when the next stage can start. */
  #endOf(
    { status, values }: SolverResult,
    add: (values: number[]) => void,
  ): SolveState | undefined {
    const { name } = this.#solver
    if (status === 'MODEL_INVALID') throw new Error(`${name} refused the model`)
    if (status === 'INFEASIBLE') {
      // The last plan keeps each lock, so a later stage always has a plan.
      if (this.solution) throw new Error(`${name} found a solution, and then no solution`)
      return SolveState.Infeasible
    }
    // A solver can prove its first solution before it streams one.
    if (status !== 'UNKNOWN') add(values)
    return status === 'OPTIMAL' ? undefined : SolveState.Timeout
  }
}

const timeLeft = (limitMs: number | undefined, { timeMs }: SolverResult) =>
  limitMs === undefined ? undefined : limitMs - timeMs

const isOver = (limitMs: number | undefined) => limitMs !== undefined && limitMs <= 0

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

/** The first stage with a different score decides. A plan with the same scores is not better. */
function isBetter({ objectives }: Spec, next: Solution, last: Solution | undefined): boolean {
  if (last === undefined) return true
  const stage = next.scores.findIndex((score, i) => score !== last.scores[i])
  if (stage === -1) return false
  const less = next.scores[stage]! < last.scores[stage]!
  return objectives[stage]!.sense === 'minimize' ? less : !less
}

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
   * The time limit of all the stages. An explain solve, and each solve of a relax, gets all of it
   * again. It is the time of the solver only. The time to load it does not
   * count, and the time in which a stage waits for the solve of a different machine does not count.
   */
  timeLimitMs?: number
  /**
   * The default is 1. More threads need the COOP and COEP headers in a browser (PRD NFR-1). An
   * explain solve always has 1 (PRD FR-8).
   */
  threads?: number
}

/**
 * One solve at a time. `solve` starts it, `edit` goes back to idle, and `stop` ends the machine. The
 * solver sends the other events. The machine solves each stage of the spec in order. Each stage locks
 * the scores of the stages before it, and gets the last plan as its hint (PRD FR-10).
 *
 * After an infeasible solve, `explain` names the groups that conflict (PRD FR-8), and `relax` turns
 * off groups by priority until a plan exists (PRD FR-9).
 */
export class SolveMachine extends Machine<SolveState> {
  readonly #solver: Solver
  #abort = new AbortController()
  /** False while the solver can still send a solution of the last solve, also after an error. */
  #ended = true
  #done: Promise<void> = Promise.resolve()
  /** The spec of the last solve, with no relaxed group. */
  #spec!: Spec
  #options: MachineOptions = {}
  /** The solve that `turnOff` started. */
  #solving: Promise<void> = Promise.resolve()
  /** The explain solve of the last infeasible solve, also after its result. */
  #explaining: Promise<string[] | undefined> | undefined
  #relaxing: Promise<void> | undefined

  /**
   * Each solution of the last solve. Each one is better than the one before it: the first stage with
   * a different score decides.
   */
  solutions: Solution[] = []
  /** The error that ended the last solve or the last explain solve. */
  error: Error | undefined
  /**
   * The soft groups that conflict, in alphabetical order. It is empty when only hard groups conflict,
   * and undefined when no explain solve has a result.
   */
  conflict: string[] | undefined
  /** The groups that `relax` turned off, in order. The next `solve` turns them on again. */
  relaxed: string[] = []

  constructor(solver: Solver) {
    super()
    this.#solver = solver
  }

  /** The best solution of the last solve. */
  get solution(): Solution | undefined {
    return this.solutions.at(-1)
  }

  /** Resolves when the last solve or relax has a result, and rejects when an error ends it. */
  get done(): Promise<void> {
    return this.#done
  }

  @transition({ from: SolveState.Idle, to: SolveState.Solving })
  solve(spec: Spec, options: MachineOptions = {}): void {
    this.solutions = []
    this.relaxed = []
    this.#relaxing = undefined
    this.#options = options
    this.#done = this.#start(spec)
  }

  /**
   * Names the soft groups that conflict: it solves again on one thread, with no objective and with
   * the group literals as assumptions (PRD FR-8). The state stays `infeasible`. It gives undefined
   * when `edit` or `stop` ends it. It rejects when the solve is not infeasible, or for an error.
   */
  explain(): Promise<string[] | undefined> {
    if (this.status === 'stopped') return Promise.resolve(undefined)
    if (this.state !== SolveState.Infeasible) return this.#notInfeasible('explain')
    if (!this.#explaining) {
      this.error = undefined
      this.#explaining = handled(this.#explain(this.#newSignal()))
    }
    return this.#explaining
  }

  /**
   * Turns off the group of the conflict set with the lowest priority, and solves again, until a plan
   * exists or only hard groups conflict (PRD FR-9). It explains each infeasible solve first. When two
   * groups have the same priority, the first one in the spec goes first. `done` waits for the end.
   */
  relax(): Promise<void> {
    if (this.#relaxing) return this.#relaxing
    if (this.state !== SolveState.Infeasible) return this.#notInfeasible('relax')
    const relaxing = handled(
      this.#relaxAll().finally(() => {
        if (this.#relaxing === relaxing) this.#relaxing = undefined
      }),
    )
    this.#relaxing = relaxing
    this.#done = relaxing
    return relaxing
  }

  /** A step of `relax`: solves again with no group `key`. */
  @transition({ from: SolveState.Infeasible, to: SolveState.Solving })
  turnOff(key: string): void {
    this.relaxed = [...this.relaxed, key]
    const groups = this.#spec.groups.filter(group => group.key !== key)
    this.#solving = this.#start({ ...this.#spec, groups })
  }

  /** The explain solve found the conflict set. */
  @transition({ from: SolveState.Infeasible })
  nameConflict(conflict: string[]): void {
    this.conflict = conflict
  }

  /** An error ended the explain solve. The spec is still infeasible. */
  @transition({ from: SolveState.Infeasible })
  failExplain(error: Error): void {
    this.error = error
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
  edit(): void {
    // An explain solve can still run.
    if (!this.#ended) this.#abort.abort()
  }

  /** Ends the machine and its solve. */
  override stop(): this {
    this.#abort.abort()
    return super.stop()
  }

  /** Starts all the stages of a spec. */
  #start(spec: Spec): Promise<void> {
    this.#spec = spec
    this.error = undefined
    this.conflict = undefined
    this.#explaining = undefined
    return handled(this.#run(spec, this.#options, this.#newSignal()))
  }

  /** The signal of the next solve. A late solution of the last solve must not get into it. */
  #newSignal(): AbortSignal {
    if (!this.#ended) this.#abort.abort()
    this.#ended = false
    this.#abort = new AbortController()
    return this.#abort.signal
  }

  #notInfeasible(action: string): Promise<never> {
    return Promise.reject(new Error(`${action}: the state is ${this.state.value}, not infeasible`))
  }

  async #relaxAll(): Promise<void> {
    while (this.state === SolveState.Infeasible) {
      const conflict = await this.explain()
      // An edit or a stop can come between the result and this line.
      if (!conflict || this.#abort.signal.aborted || this.state !== SolveState.Infeasible) return
      const lowest = lowestOf(this.#spec, conflict)
      if (lowest === undefined) return
      this.turnOff(lowest)
      const { signal } = this.#abort
      await this.#solving
      if (signal.aborted) return
    }
  }

  async #explain(signal: AbortSignal): Promise<string[] | undefined> {
    // A subscriber can call `explain` during the transition to `infeasible`.
    await Promise.resolve()
    if (signal.aborted) return undefined
    try {
      const conflict = await this.#conflictOf(this.#spec, signal)
      if (signal.aborted) return undefined
      this.#ended = true
      this.nameConflict(conflict)
      return conflict
    } catch (cause) {
      if (signal.aborted) return undefined
      this.#explaining = undefined
      const error = errorOf(cause)
      this.failExplain(error)
      throw error
    }
  }

  /** The conflict set of an infeasible spec, in alphabetical order. */
  async #conflictOf(spec: Spec, signal: AbortSignal): Promise<string[]> {
    const { name, allDifferent } = this.#solver
    const { proto, groupLiterals } = compile(spec, { allDifferent, explain: true })
    const { status, assumptions } = await this.#solver.solve(encode(proto), {
      threads: 1,
      timeLimitMs: this.#options.timeLimitMs,
      signal,
    })
    if (status === 'MODEL_INVALID') throw new Error(`${name} refused the model`)
    if (status === 'UNKNOWN') throw new Error(`${name} found no conflict set in the time limit`)
    if (status !== 'INFEASIBLE') throw new Error(`${name} found no solution, and then a solution`)
    return [...groupLiterals.keys()]
      .filter(key => assumptions.includes(groupLiterals.get(key)!))
      .sort()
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
      const error = errorOf(cause)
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

const errorOf = (cause: unknown) => (cause instanceof Error ? cause : new Error(String(cause)))

/** A caller that does not read the promise gets the error from `error`. */
function handled<T>(promise: Promise<T>): Promise<T> {
  promise.catch(() => {})
  return promise
}

/** The group with the lowest priority, or undefined for an empty conflict set. */
function lowestOf({ groups }: Spec, conflict: string[]): string | undefined {
  const [lowest] = groups
    .filter(({ key }) => conflict.includes(key))
    .sort((a, b) => a.priority - b.priority)
  return lowest?.key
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

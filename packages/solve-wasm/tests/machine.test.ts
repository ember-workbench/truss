// The solve machine (PRD WI-12, FR-7): one test for each transition of the state diagram. The relax
// transition is WI-14. A fake solver gives the solutions and the result.
import { describe, expect, it } from 'vitest'
import { compile, encode } from '@truss-ts/compile'
import type { Spec } from '@truss-ts/spec'
import {
  SolveMachine,
  SolveState,
  type Solver,
  type SolverOptions,
  type SolverResult,
} from '@truss-ts/solve-wasm'

const spec = (change: Partial<Spec> = {}): Spec => ({
  version: 1,
  variables: [
    { name: 'x', min: 0, max: 9 },
    { name: 'y', min: 0, max: 9 },
  ],
  groups: [{ key: 'limit', priority: 1, hard: false, constraints: [] }],
  objectives: [
    {
      name: 'cost',
      sense: 'minimize',
      terms: [
        { var: 'x', coeff: 10 },
        { var: 'y', coeff: 1 },
      ],
    },
  ],
  ...change,
})

/** A solver that the test controls. The values have the group literal at the end. */
function fakeSolver() {
  interface End {
    resolve(result: SolverResult): void
    reject(error: Error): void
  }
  const calls: { model: Uint8Array; options: SolverOptions; end: End }[] = []
  const solver: Solver = {
    name: 'fake',
    version: '0',
    allDifferent: 'native',
    solve: (model, options) =>
      new Promise((resolve, reject) => {
        calls.push({ model, options, end: { resolve, reject } })
      }),
  }
  return {
    solver,
    calls,
    solution: (x: number, y: number) => calls.at(-1)!.options.onSolution!([x, y, 1]),
    finish: (status: SolverResult['status'], values: number[] = [], timeMs = 0) =>
      calls.at(-1)!.end.resolve({ status, values, assumptions: [], timeMs }),
    crash: (message: string) => calls.at(-1)!.end.reject(new Error(message)),
  }
}

/** A machine that solves, after the fake solver got the model. */
async function solving(options = {}, model = spec()) {
  const fake = fakeSolver()
  const machine = new SolveMachine(fake.solver)
  machine.solve(model, options)
  await expect.poll(() => fake.calls.length).toBe(1)
  return { ...fake, machine }
}

describe('the transitions of the solve machine', () => {
  it('starts in idle', () => {
    const machine = new SolveMachine(fakeSolver().solver)
    expect(machine.state).toBe(SolveState.Idle)
    expect(machine.solution).toBeUndefined()
  })

  it('idle -> solving: solve', async () => {
    const { machine, calls } = await solving({ timeLimitMs: 2000 })
    expect(machine.state).toBe(SolveState.Solving)
    expect(calls[0]!.options).toMatchObject({ timeLimitMs: 2000, threads: 1 })
    expect(calls[0]!.model.length).toBeGreaterThan(0)
  })

  it('gives the threads of the options to the solver, and no time limit by default', async () => {
    const { calls } = await solving({ threads: 4 })
    expect(calls[0]!.options).toMatchObject({ threads: 4, timeLimitMs: undefined })
  })

  it('solving -> improving: the first solution, with its score (FR-7)', async () => {
    const { machine, solution } = await solving()
    solution(3, 4)
    expect(machine.state).toBe(SolveState.Improving)
    expect(machine.solution).toEqual({ values: { x: 3, y: 4 }, scores: [34] })
  })

  it('improving -> improving: a better solution', async () => {
    const { machine, solution } = await solving()
    const seen: unknown[] = []
    machine.subscribe(({ solution }) => seen.push(solution?.scores))
    solution(3, 4)
    solution(1, 0)
    expect(machine.state).toBe(SolveState.Improving)
    expect(machine.solutions.map(({ scores }) => scores)).toEqual([[34], [10]])
    expect(seen.slice(-2)).toEqual([[34], [10]])
  })

  it('improving -> optimal: a proof of optimality', async () => {
    const { machine, solution, finish } = await solving()
    solution(1, 0)
    finish('OPTIMAL', [1, 0, 1])
    await machine.done
    expect(machine.state).toBe(SolveState.Optimal)
    expect(machine.solutions).toHaveLength(1)
  })

  it('goes through improving when the solver streams nothing before the proof', async () => {
    const { machine, finish } = await solving()
    const states: string[] = []
    machine.subscribe(({ state }) => states.push(state.value))
    finish('OPTIMAL', [2, 0, 1])
    await machine.done
    expect(states.slice(-2)).toEqual(['improving', 'optimal'])
    expect(machine.solution).toEqual({ values: { x: 2, y: 0 }, scores: [20] })
  })

  it('solving -> infeasible: a proof of no solution', async () => {
    const { machine, finish } = await solving()
    finish('INFEASIBLE')
    await machine.done
    expect(machine.state).toBe(SolveState.Infeasible)
    expect(machine.solution).toBeUndefined()
  })

  it('solving -> timeout: the time limit with no solution', async () => {
    const { machine, finish } = await solving({ timeLimitMs: 1 })
    finish('UNKNOWN')
    await machine.done
    expect(machine.state).toBe(SolveState.Timeout)
    expect(machine.solution).toBeUndefined()
  })

  it('improving -> timeout: the time limit, and the last solution stays (FR-7)', async () => {
    const { machine, solution, finish } = await solving({ timeLimitMs: 1 })
    solution(3, 4)
    finish('FEASIBLE', [3, 4, 1])
    await machine.done
    expect(machine.state).toBe(SolveState.Timeout)
    expect(machine.solution!.scores).toEqual([34])
  })

  for (const [status, state] of [
    ['OPTIMAL', SolveState.Optimal],
    ['INFEASIBLE', SolveState.Infeasible],
    ['UNKNOWN', SolveState.Timeout],
  ] as const) {
    it(`${state.value} -> idle: an edit of the spec, and then a new solve`, async () => {
      const { machine, calls, finish } = await solving()
      finish(status, status === 'OPTIMAL' ? [0, 0, 1] : [])
      await machine.done
      expect(machine.state).toBe(state)
      machine.edit()
      expect(machine.state).toBe(SolveState.Idle)
      machine.solve(spec())
      expect(machine.solutions).toEqual([])
      await expect.poll(() => calls.length).toBe(2)
    })
  }
})

describe('a spec with two stages (PRD FR-10)', () => {
  const stages = spec({
    objectives: [
      { name: 'cost', sense: 'minimize', terms: [{ var: 'x', coeff: 100 }] },
      { name: 'quality', sense: 'maximize', terms: [{ var: 'y', coeff: 1 }] },
    ],
  })

  it('solves stage 2 with the locked score and the plan of stage 1 as its hint', async () => {
    const { machine, calls, finish } = await solving({}, stages)
    finish('OPTIMAL', [4, 2, 1])
    await expect.poll(() => calls.length).toBe(2)
    expect(machine.state).toBe(SolveState.Improving)
    expect(machine.solution!.scores).toEqual([400, 2])
    expect(calls[1]!.model).toEqual(
      encode(compile(stages, { scores: [400], hint: { x: 4, y: 2 } }).proto),
    )
    finish('OPTIMAL', [4, 9, 1])
    await machine.done
    expect(machine.state).toBe(SolveState.Optimal)
    expect(machine.solutions.map(({ scores }) => scores)).toEqual([
      [400, 2],
      [400, 9],
    ])
    expect(calls).toHaveLength(2)
  })

  it('adds a solution only when it is better, so the hint does not show two times', async () => {
    const { machine, calls, solution, finish } = await solving({}, stages)
    finish('OPTIMAL', [4, 5, 1])
    await expect.poll(() => calls.length).toBe(2)
    solution(4, 5)
    solution(4, 3)
    expect(machine.solutions).toHaveLength(1)
    solution(4, 6)
    expect(machine.solutions.map(({ scores }) => scores)).toEqual([
      [400, 5],
      [400, 6],
    ])
  })

  it('gives stage 2 the time that stage 1 did not use', async () => {
    const { calls, finish } = await solving({ timeLimitMs: 2000 }, stages)
    finish('OPTIMAL', [4, 2, 1], 1500)
    await expect.poll(() => calls.length).toBe(2)
    expect(calls[1]!.options.timeLimitMs).toBe(500)
  })

  it('goes to timeout with no stage 2 when stage 1 used all the time', async () => {
    const { machine, calls, finish } = await solving({ timeLimitMs: 2000 }, stages)
    finish('OPTIMAL', [4, 2, 1], 2001)
    await machine.done
    expect(machine.state).toBe(SolveState.Timeout)
    expect(machine.solution!.scores).toEqual([400, 2])
    expect(calls).toHaveLength(1)
  })

  it('goes to timeout with no stage 2 when no time is left', async () => {
    const { machine, calls, finish } = await solving({ timeLimitMs: 2000 }, stages)
    finish('OPTIMAL', [4, 2, 1], 2000)
    await machine.done
    expect(machine.state).toBe(SolveState.Timeout)
    expect(calls).toHaveLength(1)
  })

  it('is optimal when the last stage has a proof, also with no time left', async () => {
    const { machine, calls, finish } = await solving({ timeLimitMs: 2000 }, stages)
    finish('OPTIMAL', [4, 2, 1], 1000)
    await expect.poll(() => calls.length).toBe(2)
    finish('OPTIMAL', [4, 9, 1], 1500)
    await machine.done
    expect(machine.state).toBe(SolveState.Optimal)
  })

  it('goes to timeout with no stage 2 when stage 1 has no proof', async () => {
    const { machine, calls, finish } = await solving({ timeLimitMs: 2000 }, stages)
    finish('FEASIBLE', [4, 2, 1], 2000)
    await machine.done
    expect(machine.state).toBe(SolveState.Timeout)
    expect(calls).toHaveLength(1)
  })

  it('keeps the plan of stage 1 when the time ends in stage 2', async () => {
    const { machine, calls, finish } = await solving({ timeLimitMs: 2000 }, stages)
    finish('OPTIMAL', [4, 2, 1], 10)
    await expect.poll(() => calls.length).toBe(2)
    finish('UNKNOWN')
    await machine.done
    expect(machine.state).toBe(SolveState.Timeout)
    expect(machine.solution!.values).toEqual({ x: 4, y: 2 })
  })

  it('does not start stage 2 after a stop', async () => {
    const { machine, calls, finish } = await solving({}, stages)
    machine.stop()
    finish('OPTIMAL', [4, 2, 1])
    await machine.done
    expect(calls).toHaveLength(1)
  })
})

describe('the score', () => {
  it('is 0 and not -0 for a maximize stage', async () => {
    const terms = [{ var: 'x', coeff: -1 }]
    const { machine, solution } = await solving(
      {},
      spec({ objectives: [{ name: 'high', sense: 'maximize', terms }] }),
    )
    solution(0, 0)
    expect(Object.is(machine.solution!.scores[0], 0)).toBe(true)
  })

  it('is an empty list for a spec with no stage', async () => {
    const { machine, solution } = await solving({}, spec({ objectives: [] }))
    solution(1, 2)
    expect(machine.solution).toEqual({ values: { x: 1, y: 2 }, scores: [] })
  })
})

describe('an error', () => {
  const failed = async (machine: SolveMachine, message: string) => {
    await expect(machine.done).rejects.toThrow(message)
    expect(machine.state).toBe(SolveState.Idle)
    expect(machine.error!.message).toContain(message)
  }

  it('of the solver goes to idle, and done rejects', async () => {
    const { machine, crash } = await solving()
    crash('the WASM file did not load')
    await failed(machine, 'the WASM file did not load')
  })

  it('has the text of a rejection that is not an Error', async () => {
    const machine = new SolveMachine({
      ...fakeSolver().solver,
      solve: () => Promise.reject('no WASM'),
    })
    machine.solve(spec())
    await failed(machine, 'no WASM')
    expect(machine.error).toBeInstanceOf(Error)
  })

  it('is a model that the solver refuses', async () => {
    const { machine, finish } = await solving()
    finish('MODEL_INVALID')
    await failed(machine, 'fake refused the model')
  })

  it('is a spec that is not valid', async () => {
    const machine = new SolveMachine(fakeSolver().solver)
    machine.solve({ ...spec(), version: 2 } as unknown as Spec)
    await failed(machine, '/version')
  })

  it('names the part that the spec does not have', async () => {
    const machine = new SolveMachine(fakeSolver().solver)
    const { objectives: _, ...incomplete } = spec()
    machine.solve(incomplete as Spec)
    await failed(machine, 'the spec has no "objectives"')
  })

  it('is a proof of no solution after a solution', async () => {
    const { machine, solution, finish } = await solving()
    solution(1, 0)
    finish('INFEASIBLE')
    await failed(machine, 'fake found a solution, and then no solution')
  })

  it('goes away with the next solve', async () => {
    const { machine, calls, crash } = await solving()
    crash('once')
    await failed(machine, 'once')
    machine.solve(spec())
    expect(machine.error).toBeUndefined()
    await expect.poll(() => calls.length).toBe(2)
  })
})

describe('the next solve', () => {
  it('does not abort the signal of a solve that ended with a result', async () => {
    for (const status of ['OPTIMAL', 'INFEASIBLE', 'UNKNOWN'] as const) {
      const { machine, calls, finish } = await solving()
      finish(status, status === 'OPTIMAL' ? [0, 0, 1] : [])
      await machine.done
      machine.edit()
      machine.solve(spec())
      await expect.poll(() => calls.length).toBe(2)
      expect(calls[0]!.options.signal!.aborted).toBe(false)
    }
  })

  it('ignores a solution that the solver sends after its error', async () => {
    const { machine, calls, crash } = await solving()
    crash('the connection stopped')
    await expect(machine.done).rejects.toThrow('the connection stopped')
    machine.solve(spec())
    await expect.poll(() => calls.length).toBe(2)
    calls[0]!.options.onSolution!([0, 0, 1])
    expect(machine.state).toBe(SolveState.Solving)
    expect(machine.solutions).toEqual([])
    expect(calls[0]!.options.signal!.aborted).toBe(true)
  })

  it('ignores a solve that the host app ended, but the solver did not', async () => {
    const { machine, calls } = await solving()
    machine.expire()
    machine.edit()
    machine.solve(spec())
    await expect.poll(() => calls.length).toBe(2)
    calls[0]!.options.onSolution!([0, 0, 1])
    calls[0]!.end.resolve({ status: 'OPTIMAL', values: [0, 0, 1], assumptions: [], timeMs: 0 })
    await new Promise(resolve => setTimeout(resolve))
    expect(machine.state).toBe(SolveState.Solving)
    expect(machine.solutions).toEqual([])
    expect(calls[0]!.options.signal!.aborted).toBe(true)
  })
})

describe('stop', () => {
  it('before the solve starts calls no solver', async () => {
    const fake = fakeSolver()
    const machine = new SolveMachine(fake.solver)
    machine.solve(spec())
    machine.stop()
    await new Promise(resolve => setTimeout(resolve))
    expect(fake.calls).toEqual([])
    await machine.done
  })

  it('ends the solve with no error when the solver rejects', async () => {
    const { machine, crash } = await solving()
    machine.stop()
    crash('aborted')
    await machine.done
    expect(machine.error).toBeUndefined()
  })

  it('aborts the solver, and a late solution changes nothing', async () => {
    const { machine, calls, solution } = await solving()
    machine.stop()
    expect(calls[0]!.options.signal!.aborted).toBe(true)
    solution(1, 1)
    expect(machine.solutions).toEqual([])
  })
})

// Explain and relax by priority (PRD WI-14, FR-8 and FR-9). A fake solver gives each result. The
// conformance suite does the same on the two WASM solvers.
import { describe, expect, it, vi } from 'vitest'
import { compile, encode } from '@truss-ts/compile'
import type { Group, Spec } from '@truss-ts/spec'
import {
  SolveMachine,
  SolveState,
  type MachineOptions,
  type Solver,
  type SolverOptions,
  type SolverResult,
} from '@truss-ts/solve-wasm'

const group = (key: string, priority: number, hard = false): Group => ({
  key,
  priority,
  hard,
  constraints: [],
})

/** The literals are the variables 1 (low), 2 (high) and 3 (other). */
const spec: Spec = {
  version: 1,
  variables: [{ name: 'x', min: 0, max: 9 }],
  groups: [group('low', 3), group('must', 0, true), group('high', 7), group('other', 1)],
  objectives: [{ name: 'cost', sense: 'minimize', terms: [{ var: 'x', coeff: 1 }] }],
}
const without = (...keys: string[]): Spec => ({
  ...spec,
  groups: spec.groups.filter(({ key }) => !keys.includes(key)),
})
const modelOf = (spec: Spec, options = {}) => encode(compile(spec, options).proto)

function fakeSolver() {
  const calls: {
    model: Uint8Array
    options: SolverOptions
    end: (result: Partial<SolverResult>) => void
    crash: (error: Error) => void
  }[] = []
  const solver: Solver = {
    name: 'fake',
    version: '0',
    allDifferent: 'native',
    solve: (model, options) =>
      new Promise((resolve, crash) => {
        const end = (result: Partial<SolverResult>) =>
          resolve({ status: 'INFEASIBLE', values: [], assumptions: [], timeMs: 0, ...result })
        calls.push({ model, options, end, crash })
      }),
  }
  /** Waits for the call with this number, from 1. */
  const call = async (count: number) => {
    await expect.poll(() => calls.length).toBe(count)
    return calls[count - 1]!
  }
  return { solver, calls, call }
}

/** A machine after an infeasible solve, which is call 1. */
async function infeasible(options: MachineOptions = {}, model = spec) {
  const fake = fakeSolver()
  const machine = new SolveMachine(fake.solver)
  machine.solve(model, options)
  ;(await fake.call(1)).end({})
  await machine.done
  expect(machine.state).toBe(SolveState.Infeasible)
  return { ...fake, machine }
}

/** Two turns of the timers: enough for each promise that can continue. */
const settle = () => new Promise(resolve => setTimeout(resolve, 5))

describe('explain (PRD FR-8)', () => {
  it('solves again on one thread, with no objective and the group literals as assumptions', async () => {
    const { machine, call } = await infeasible({ threads: 4, timeLimitMs: 2000 })
    const result = machine.explain()
    const { model, options, end } = await call(2)
    expect(model).toEqual(modelOf(spec, { explain: true }))
    expect(options).toMatchObject({ threads: 1, timeLimitMs: 2000 })
    end({ assumptions: [1, 2] })
    expect(await result).toEqual(['high', 'low'])
    expect(machine.conflict).toEqual(['high', 'low'])
    expect(machine.state).toBe(SolveState.Infeasible)
  })

  it('tells the subscribers, so a panel can show the conflict set', async () => {
    const { machine, call } = await infeasible()
    const seen: unknown[] = []
    machine.subscribe(({ conflict }) => seen.push(conflict))
    const result = machine.explain()
    ;(await call(2)).end({ assumptions: [1] })
    await result
    expect(seen.at(-1)).toEqual(['low'])
  })

  it('gives an empty conflict set when only hard groups conflict', async () => {
    const { machine, call } = await infeasible()
    expect(machine.conflict).toBeUndefined()
    const result = machine.explain()
    ;(await call(2)).end({})
    expect(await result).toEqual([])
    expect(machine.conflict).toEqual([])
  })

  it('solves one time for two calls', async () => {
    const { machine, calls, call } = await infeasible()
    const results = [machine.explain(), machine.explain()]
    ;(await call(2)).end({ assumptions: [1] })
    expect(await Promise.all(results)).toEqual([['low'], ['low']])
    expect(await machine.explain()).toEqual(['low'])
    expect(calls).toHaveLength(2)
  })

  it('rejects when the solve is not infeasible', async () => {
    const { solver, calls } = fakeSolver()
    const machine = new SolveMachine(solver)
    await expect(machine.explain()).rejects.toThrow('explain: the state is idle, not infeasible')
    expect(calls).toEqual([])
  })

  for (const [status, message] of [
    ['UNKNOWN', 'fake found no conflict set in the time limit'],
    ['MODEL_INVALID', 'fake refused the model'],
    ['OPTIMAL', 'fake found no solution, and then a solution'],
  ] as const)
    it(`rejects for ${status}, stays infeasible, and can start again`, async () => {
      const { machine, call } = await infeasible()
      const errors: unknown[] = []
      machine.subscribe(({ error }) => errors.push(error?.message))
      const result = machine.explain()
      ;(await call(2)).end({ status })
      await expect(result).rejects.toThrow(message)
      expect(machine.state).toBe(SolveState.Infeasible)
      expect(machine.error!.message).toBe(message)
      expect(errors.at(-1)).toBe(message)
      const again = machine.explain()
      expect(machine.error).toBeUndefined()
      ;(await call(3)).end({ assumptions: [2] })
      expect(await again).toEqual(['high'])
    })

  it('ends with no result after an edit, and does not get into the next solve', async () => {
    const { machine, call } = await infeasible()
    const result = machine.explain()
    const explain = await call(2)
    machine.edit()
    expect(explain.options.signal!.aborted).toBe(true)
    machine.solve(spec)
    ;(await call(3)).end({})
    await machine.done
    explain.end({ assumptions: [1] })
    expect(await result).toBeUndefined()
    expect(machine.conflict).toBeUndefined()
  })

  it('ends with no result and no error after a stop', async () => {
    const { machine, call } = await infeasible()
    const result = machine.explain()
    const explain = await call(2)
    machine.stop()
    explain.crash(new Error('aborted'))
    expect(await result).toBeUndefined()
    expect(machine.error).toBeUndefined()
  })
})

describe('relax (PRD FR-9)', () => {
  it('turns off the group of the conflict set with the lowest priority, and solves again', async () => {
    const { machine, call } = await infeasible({ threads: 2, timeLimitMs: 2000 })
    await Promise.all([machine.explain(), call(2).then(({ end }) => end({ assumptions: [1, 2] }))])
    const result = machine.relax()
    // `other` has a lower priority, but it is not in the conflict set.
    const { model, options, end } = await call(3)
    expect(machine.state).toBe(SolveState.Solving)
    expect(machine.relaxed).toEqual(['low'])
    expect(machine.conflict).toBeUndefined()
    expect(model).toEqual(modelOf(without('low')))
    expect(options).toMatchObject({ threads: 2, timeLimitMs: 2000 })
    end({ status: 'OPTIMAL', values: [4, 1, 1] })
    await result
    expect(machine.state).toBe(SolveState.Optimal)
    expect(machine.solution).toEqual({ values: { x: 4 }, scores: [4] })
    expect(machine.relaxed).toEqual(['low'])
  })

  it('explains first when there is no conflict set', async () => {
    const { machine, call } = await infeasible()
    const result = machine.relax()
    const explain = await call(2)
    expect(explain.model).toEqual(modelOf(spec, { explain: true }))
    explain.end({ assumptions: [1, 2] })
    ;(await call(3)).end({ status: 'OPTIMAL', values: [4, 1, 1] })
    await result
    expect(machine.relaxed).toEqual(['low'])
  })

  it('relaxes nothing when only hard groups conflict', async () => {
    const { machine, calls, call } = await infeasible()
    const result = machine.relax()
    ;(await call(2)).end({})
    await result
    expect(machine.state).toBe(SolveState.Infeasible)
    expect(machine.conflict).toEqual([])
    expect(machine.relaxed).toEqual([])
    await machine.relax()
    expect(calls).toHaveLength(2)
  })

  it('continues until only hard groups conflict, and done waits for the end', async () => {
    const { machine, calls, call } = await infeasible()
    machine.relax()
    ;(await call(2)).end({ assumptions: [1, 2] })
    ;(await call(3)).end({})
    const second = await call(4)
    expect(second.model).toEqual(modelOf(without('low'), { explain: true }))
    // With `low` off, the literals are the variables 1 (high) and 2 (other).
    second.end({ assumptions: [1] })
    ;(await call(5)).end({})
    ;(await call(6)).end({})
    await machine.done
    expect(calls).toHaveLength(6)
    expect(machine.state).toBe(SolveState.Infeasible)
    expect(machine.relaxed).toEqual(['low', 'high'])
    expect(machine.conflict).toEqual([])
  })

  it('stops at a time limit with no plan', async () => {
    const { machine, calls, call } = await infeasible()
    const result = machine.relax()
    ;(await call(2)).end({ assumptions: [1] })
    ;(await call(3)).end({ status: 'UNKNOWN' })
    await result
    expect(machine.state).toBe(SolveState.Timeout)
    expect(calls).toHaveLength(3)
  })

  it('takes the first group of the spec when two groups have the same priority', async () => {
    const model = { ...spec, groups: [group('z', 5), group('a', 5)] }
    const { machine, call } = await infeasible({}, model)
    machine.relax()
    ;(await call(2)).end({ assumptions: [1, 2] })
    await call(3)
    expect(machine.relaxed).toEqual(['z'])
  })

  it('is one relax for two calls', async () => {
    const { machine, calls, call } = await infeasible()
    const results = [machine.relax(), machine.relax()]
    ;(await call(2)).end({ assumptions: [1, 2] })
    ;(await call(3)).end({ status: 'OPTIMAL', values: [4, 1, 1] })
    await Promise.all(results)
    await settle()
    expect(calls).toHaveLength(3)
    expect(machine.relaxed).toEqual(['low'])
  })

  it('waits for an explain that runs', async () => {
    const { machine, calls, call } = await infeasible()
    const conflict = machine.explain()
    const result = machine.relax()
    ;(await call(2)).end({ assumptions: [1] })
    ;(await call(3)).end({ status: 'OPTIMAL', values: [4, 1, 1] })
    await result
    expect(await conflict).toEqual(['low'])
    expect(calls).toHaveLength(3)
  })

  it('rejects when the solve is not infeasible', async () => {
    const machine = new SolveMachine(fakeSolver().solver)
    await expect(machine.relax()).rejects.toThrow('relax: the state is idle, not infeasible')
  })

  it('rejects when the explain solve has an error, and stays infeasible', async () => {
    const { machine, call } = await infeasible()
    const result = machine.relax()
    ;(await call(2)).crash(new Error('no WASM'))
    await expect(result).rejects.toThrow('no WASM')
    await expect(machine.done).rejects.toThrow('no WASM')
    expect(machine.state).toBe(SolveState.Infeasible)
    expect(machine.error!.message).toBe('no WASM')
  })

  it('goes to idle when the solve after the relax has an error', async () => {
    const { machine, call } = await infeasible()
    const result = machine.relax()
    ;(await call(2)).end({ assumptions: [1] })
    ;(await call(3)).crash(new Error('no WASM'))
    await expect(result).rejects.toThrow('no WASM')
    expect(machine.state).toBe(SolveState.Idle)
  })

  it('has no unhandled rejection when the host app reads only the error', async () => {
    const unhandled = vi.fn()
    process.on('unhandledRejection', unhandled)
    const { machine, call } = await infeasible()
    machine.relax()
    ;(await call(2)).crash(new Error('no WASM'))
    await expect.poll(() => machine.error?.message).toBe('no WASM')
    machine.explain()
    ;(await call(3)).crash(new Error('again'))
    await expect.poll(() => machine.error?.message).toBe('again')
    await settle()
    process.off('unhandledRejection', unhandled)
    expect(unhandled).not.toHaveBeenCalled()
  })

  for (const end of ['edit', 'stop'] as const)
    it(`relaxes no more groups after ${end} during its explain solve`, async () => {
      const { machine, calls, call } = await infeasible()
      const result = machine.relax()
      const explain = await call(2)
      machine[end]()
      explain.end({ assumptions: [1] })
      await result
      await settle()
      expect(calls).toHaveLength(2)
      expect(machine.relaxed).toEqual([])
      expect(machine.error).toBeUndefined()
    })

  it('relaxes no more groups when a subscriber edits between two steps', async () => {
    const { machine, calls, call } = await infeasible()
    const result = machine.relax()
    ;(await call(2)).end({ assumptions: [1] })
    const step = await call(3)
    machine.subscribe(({ state }) => {
      if (state === SolveState.Infeasible) queueMicrotask(() => machine.edit())
    })
    step.end({})
    await result
    await settle()
    expect(machine.state).toBe(SolveState.Idle)
    expect(calls.slice(3).every(({ options }) => options.signal!.aborted)).toBe(true)
  })

  it('starts the next solve with each group on', async () => {
    const { machine, call } = await infeasible()
    const result = machine.relax()
    ;(await call(2)).end({ assumptions: [1] })
    ;(await call(3)).end({ status: 'OPTIMAL', values: [4, 1, 1] })
    await result
    machine.edit()
    machine.solve(spec)
    expect(machine.relaxed).toEqual([])
    expect((await call(4)).model).toEqual(modelOf(spec))
  })
})

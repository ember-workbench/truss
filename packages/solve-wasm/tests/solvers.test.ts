// The two WASM solvers behind the one Solver interface, and `solve` on the default one (PRD WI-12).
import { getEventListeners } from 'node:events'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import type { Spec } from '@truss-ts/spec'
import { compile, encode } from '@truss-ts/compile'
import { orToolsWasm, solve, SolveState, type Solver } from '@truss-ts/solve-wasm'
import { cpsatJs } from '@truss-ts/solve-wasm/cpsat-js'

const FIXTURES = join(import.meta.dirname, '../../../conformance/fixtures')
const specOf = (name: string) =>
  (JSON.parse(readFileSync(join(FIXTURES, `${name}.json`), 'utf8')) as { spec: Spec }).spec

/** The last stage of the fixture of real size: the solver finds many solutions for it. */
const week = specOf('catering-week')
const longStage: Spec = { ...week, objectives: week.objectives.slice(2) }

for (const solver of [orToolsWasm(), cpsatJs()]) {
  describe(solver.name, () => {
    const run = (spec: Spec, options = {}) => {
      const { proto } = compile(spec, { allDifferent: solver.allDifferent, ...options })
      return encode(proto)
    }

    it('gives the values of the best solution', async () => {
      const result = await solver.solve(run(specOf('knapsack')), { threads: 1 })
      expect(result.status).toBe('OPTIMAL')
      expect(result.values.length).toBeGreaterThanOrEqual(specOf('knapsack').variables.length)
      expect(result.values.every(Number.isInteger)).toBe(true)
      expect(result.timeMs).toBeGreaterThan(0)
      expect(result.timeMs).toBeLessThan(10_000)
    }, 30_000)

    it('gives the literals of the conflict set in an explain solve', async () => {
      const spec = specOf('two-groups-conflict')
      const { groupLiterals } = compile(spec)
      const result = await solver.solve(run(spec, { explain: true }), { threads: 1 })
      expect(result.status).toBe('INFEASIBLE')
      expect(result.assumptions.sort()).toEqual(
        ['min-servers', 'staff-limit'].map(key => groupLiterals.get(key)).sort(),
      )
    }, 30_000)

    it('streams each better solution, and the last one is the result', async () => {
      const seen: number[][] = []
      const onSolution = (values: number[]) => seen.push(values)
      const result = await solver.solve(run(longStage), { threads: 1, onSolution })
      expect(result.status).toBe('OPTIMAL')
      expect(seen.length).toBeGreaterThan(1)
      expect(seen.at(-1)).toEqual(result.values)
    }, 30_000)

    it('stops at the time limit', async () => {
      const result = await solver.solve(run(longStage), { threads: 1, timeLimitMs: 20 })
      expect(['UNKNOWN', 'FEASIBLE']).toContain(result.status)
    }, 30_000)
  })
}

describe('or-tools-wasm', () => {
  it('does not block the thread of the page, so a solution shows during the solve (FR-7)', async () => {
    let ticks = 0
    const timer = setInterval(() => ticks++, 5)
    const machine = solve(longStage)
    const states: string[] = []
    machine.subscribe(({ state }) => states.push(`${state.value}@${ticks}`))
    await machine.done
    clearInterval(timer)
    const first = states.find(state => state.startsWith('improving'))!
    expect(Number(first.split('@')[1])).toBeLessThan(ticks)
    expect(ticks).toBeGreaterThan(10)
  }, 30_000)

  it('solves two specs at the same time, one after the other', async () => {
    const machines = ['stage-lock', 'knapsack'].map(name => solve(specOf(name)))
    await Promise.all(machines.map(machine => machine.done))
    expect(machines.map(({ solution }) => solution!.scores)).toEqual([[400, 20], [51]])
  }, 30_000)

  it('gives a turn to each stage, so the stages of two machines take turns', async () => {
    const order: string[] = []
    const solver = (name: string) => {
      const wasm = orToolsWasm()
      let stage = 0
      return {
        ...wasm,
        solve: (...args: Parameters<typeof wasm.solve>) => {
          const call = `${name}${++stage}`
          return wasm.solve(...args).finally(() => order.push(call))
        },
      }
    }
    // Each spec has two stages.
    const machines = ['a', 'b'].map(name => solve(specOf('stage-lock'), { solver: solver(name) }))
    await Promise.all(machines.map(machine => machine.done))
    expect(order).toEqual(['a1', 'b1', 'a2', 'b2'])
    expect(machines.map(({ solution }) => solution!.scores)).toEqual([
      [400, 20],
      [400, 20],
    ])
  }, 30_000)

  it('solves a spec directly after the stop of a different solve', async () => {
    const long = solve(longStage)
    await expect.poll(() => long.state, { timeout: 20_000 }).toBe(SolveState.Improving)
    long.stop()
    const waits = solve(week)
    const next = solve(specOf('knapsack'))
    waits.stop()
    await next.done
    expect(next.solution!.scores).toEqual([51])
    await Promise.all([long.done, waits.done])
  }, 30_000)

  it('ends the wait of a solve that stops, and keeps the order of the others', async () => {
    const solver = orToolsWasm()
    const ended: string[] = []
    const start = (name: string, spec: Spec, options = {}) =>
      solver
        .solve(encode(compile(spec).proto), { threads: 1, ...options })
        .finally(() => ended.push(name))
    const { signal } = new AbortController()
    const stops = new AbortController()
    let solutions = 0
    const first = start('first', longStage, { onSolution: () => solutions++ })
    const second = start('second', specOf('knapsack'), { signal: stops.signal })
    const third = start('third', specOf('knapsack'), { signal })
    await expect.poll(() => solutions, { timeout: 20_000 }).toBeGreaterThan(0)
    stops.abort()
    await expect(second).rejects.toBe(stops.signal.reason)
    expect(ended).toEqual(['second'])
    // An abort before the call does not wait either.
    await expect(start('fourth', week, { signal: stops.signal })).rejects.toBe(stops.signal.reason)
    expect((await third).status).toBe('OPTIMAL')
    await first
    expect(ended).toEqual(['second', 'fourth', 'first', 'third'])
    expect(getEventListeners(stops.signal, 'abort')).toEqual([])
    expect(getEventListeners(signal, 'abort')).toEqual([])
  }, 30_000)

  it('stops when the machine stops', async () => {
    const wasm = orToolsWasm()
    /** The end of the solve in the worker: its status, or the reason of the stop. */
    let end: Promise<unknown> | undefined
    const solver: Solver = {
      ...wasm,
      solve: (...args) => {
        const result = wasm.solve(...args)
        end = result.then(
          ({ status }) => status,
          (reason: unknown) => reason,
        )
        return result
      },
    }
    const machine = solve(longStage, { solver })
    await expect.poll(() => machine.state, { timeout: 20_000 }).toBe(SolveState.Improving)
    machine.stop()
    // A solve that does not stop goes on to its proof.
    expect(await end).toMatchObject({ name: 'AbortError' })
  }, 30_000)
})

describe('cpsat-js', () => {
  const model = encode(compile(specOf('knapsack'), { allDifferent: 'pairwise' }).proto)

  it('does not start a solve that stops during the load', async () => {
    const controller = new AbortController()
    const { signal } = controller
    const result = cpsatJs().solve(model, { threads: 1, signal })
    controller.abort()
    await expect(result).rejects.toBe(signal.reason)
  }, 30_000)

  it('loads the WASM file again after a load that failed', async () => {
    // A new copy of the module has no WASM instance yet.
    vi.resetModules()
    const { cpsatJs } = await import('@truss-ts/solve-wasm/cpsat-js')
    const { CpSolver } = await import('cpsat-js/portable')
    const create = vi.spyOn(CpSolver, 'create')
    create.mockRejectedValueOnce(new Error('the WASM file did not load'))
    const run = () => cpsatJs().solve(model, { threads: 1 })
    await expect(run()).rejects.toThrow('the WASM file did not load')
    expect((await run()).status).toBe('OPTIMAL')
    expect((await run()).status).toBe('OPTIMAL')
    expect(create).toHaveBeenCalledTimes(2)
    create.mockRestore()
  }, 30_000)
})

describe('solve', () => {
  it('starts a solve on or-tools-wasm', async () => {
    const machine = solve(specOf('knapsack'))
    expect(machine.state).toBe(SolveState.Solving)
    await machine.done
    expect(machine.state).toBe(SolveState.Optimal)
    expect(machine.solution!.scores).toEqual([51])
  }, 30_000)

  /** A solver that also records the time limit and the time of each solve. */
  function recorded(solver: Solver) {
    const solves: { limitMs?: number; timeMs: number }[] = []
    return {
      solves,
      solver: {
        ...solver,
        solve: async (...[model, options]: Parameters<Solver['solve']>) => {
          const result = await solver.solve(model, options)
          solves.push({ limitMs: options.timeLimitMs, timeMs: result.timeMs })
          return result
        },
      },
    }
  }

  it('runs all the stages in the time limit', async () => {
    // The limit is too short for the first stage.
    const machine = solve(week, { timeLimitMs: 100 })
    await machine.done
    expect(machine.state).toBe(SolveState.Timeout)
    // The second stage gets only the time that the first one did not use.
    const { solver, solves } = recorded(orToolsWasm())
    await solve(specOf('stage-lock'), { solver, timeLimitMs: 20_000 }).done
    expect(solves).toHaveLength(2)
    expect(solves[0]).toMatchObject({ limitMs: 20_000, timeMs: expect.any(Number) as number })
    expect(solves[0]!.timeMs).toBeGreaterThan(0)
    expect(solves[1]!.limitMs).toBe(20_000 - solves[0]!.timeMs)
  }, 30_000)

  it('uses the solver of the options, with its form of allDifferent', async () => {
    const { solver, solves } = recorded(cpsatJs())
    const machine = solve(specOf('infeasible-tables'), { solver })
    await machine.done
    expect(machine.state).toBe(SolveState.Infeasible)
    // Each solver gives this result, so the test also checks which one ran.
    expect(solves).toHaveLength(1)
  }, 30_000)
})

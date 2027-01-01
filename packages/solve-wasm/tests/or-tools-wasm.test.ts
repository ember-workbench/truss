// What `orToolsWasm` tells the host, and what it makes of each answer of the package. The solves of
// a real model are in solvers.test.ts. This file has its own process state, so the first test sees
// the first solve of the package.
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Spec } from '@truss-ts/spec'
import { compile, encode } from '@truss-ts/compile'
import { orToolsWasm, solve, SolveState } from '@truss-ts/solve-wasm'
import { CpSat } from 'or-tools-wasm/cp-sat'

/** Two variables with different values. */
const pair: Spec = {
  version: 1,
  variables: ['a', 'b'].map(name => ({ name, min: 1, max: 2 })),
  groups: [
    { key: 'different', priority: 1, hard: true, constraints: [{ allDifferent: ['a', 'b'] }] },
  ],
  objectives: [],
}

type Answer = Awaited<ReturnType<typeof CpSat.solveProto>>

/** The next solve of the package gives `response`. */
const answer = (response: Partial<NonNullable<Answer['response']>> | null) =>
  vi.spyOn(CpSat, 'solveProto').mockResolvedValueOnce({ response } as Answer)

const solvePair = () => orToolsWasm().solve(encode(compile(pair).proto), { threads: 1 })

afterEach(() => {
  vi.restoreAllMocks()
})

describe('orToolsWasm', () => {
  it('prints no advertisement in the console of the host', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {})
    expect((await solvePair()).status).toBe('OPTIMAL')
    expect(info).not.toHaveBeenCalled()
  }, 30_000)

  it('names itself in the error of a machine', async () => {
    answer({ status: 'MODEL_INVALID' })
    const machine = solve(pair)
    await machine.done.catch(() => {})
    expect(machine.state).toBe(SolveState.Idle)
    expect(machine.error?.message).toBe('or-tools-wasm refused the model')
  }, 30_000)

  it('gets one native constraint for an allDifferent', async () => {
    const solveProto = vi.spyOn(CpSat, 'solveProto')
    await solve(pair).done
    const native = encode(compile(pair, { allDifferent: 'native' }).proto)
    expect(solveProto.mock.calls[0]![0]).toEqual(native)
    expect(native).not.toEqual(encode(compile(pair, { allDifferent: 'pairwise' }).proto))
  }, 30_000)

  it('gives the time of the solver in milliseconds', async () => {
    answer({ status: 'OPTIMAL', wallTime: 1.5 })
    expect((await solvePair()).timeMs).toBe(1500)
  }, 30_000)

  it('gives no values and no time for an answer that has none', async () => {
    answer({ status: 'UNKNOWN' })
    expect(await solvePair()).toEqual({ status: 'UNKNOWN', values: [], assumptions: [], timeMs: 0 })
  }, 30_000)

  it('says so when the package gives no response', async () => {
    answer(null)
    await expect(solvePair()).rejects.toThrow('or-tools-wasm gave no response')
  }, 30_000)
})

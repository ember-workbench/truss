import type { Spec } from '@truss-ts/spec'
import { SolveMachine, type MachineOptions } from './machine'
import { orToolsWasm } from './or-tools-wasm'
import type { Solver } from './solver'

export interface SolveOptions extends MachineOptions {
  /** The default is `orToolsWasm()`. */
  solver?: Solver
}

/** Starts a solve, and gives its machine. */
export function solve(spec: Spec, { solver, ...options }: SolveOptions = {}): SolveMachine {
  const machine = new SolveMachine(solver ?? orToolsWasm())
  machine.solve(spec, options)
  return machine
}

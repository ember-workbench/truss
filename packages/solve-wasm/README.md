# @truss-ts/solve-wasm

Solves a Truss spec in the browser or on Node, with the WASM build of OR-Tools CP-SAT. No server is
necessary.

Status: the API can change until Truss 1.0.

```ts
import { solve, SolveState } from '@truss-ts/solve-wasm'

const machine = solve(spec, { timeLimitMs: 2000 })
machine.subscribe(({ state, solution }) => console.log(state.value, solution?.scores))

await machine.done
if (machine.state === SolveState.Optimal) machine.solution!.values // { servers: 6, cooks: 2 }
```

## The solve machine

`SolveMachine` is a Switchyard machine with these states:

| State        | What it says                                                     |
| ------------ | ---------------------------------------------------------------- |
| `idle`       | No solve, or an edit after a solve (`edit()`)                    |
| `solving`    | The solver has no solution yet                                   |
| `improving`  | There is a solution, and the solver looks for a better one       |
| `optimal`    | The last solution is the best one                                |
| `infeasible` | There is no solution                                             |
| `timeout`    | The time limit came first. The last solution stays, if it exists |

- `solutions` has each solution, and `solution` has the last one: its `values` and its `scores`.
- An error goes back to `idle`. `error` has it, and `done` rejects.
- `stop()` ends the solve and the machine.
- The machine runs one stage now. It refuses a spec with more stages, because the first stage alone
  does not give the best plan.

## Threads

The solve uses one thread by default, in a worker, so it does not block the page. It needs no COOP
and COEP headers. With these headers, `threads` can be more than 1.

## The solvers

`orToolsWasm()` is the default. To use the second one, install `cpsat-js` and give it to `solve`:

```ts
import { cpsatJs } from '@truss-ts/solve-wasm/cpsat-js'

solve(spec, { solver: cpsatJs() })
```

`cpsatJs()` solves on the thread of the caller, so it blocks a page.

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

- `solutions` has each better solution, and `solution` has the last one: its `values` and its `scores`.
- An error goes back to `idle`. `error` has it, and `done` rejects.
- `stop()` ends the solve and the machine.

## The stages

The machine solves each objective stage in order. Each stage locks the scores of the stages before
it, and starts its search from the last plan.

- The state is `improving` from the first solution to the end of the last stage. `optimal` says that
  each stage has its best score.
- A solution has a score for each stage. `solutions` gets a solution only when it is better: the
  first stage with a different score decides.
- `timeLimitMs` is the limit of all the stages. When the time ends in stage 2, the last plan stays,
  and the state is `timeout`.
- The machine reads the spec at the start of each stage. Do not change the spec during a solve.

## Explain and relax

After an infeasible solve, the machine can name the groups that conflict, and turn off groups by
priority:

```ts
await machine.done
if (machine.state === SolveState.Infeasible) {
  await machine.explain() // ['min-servers', 'staff-limit']
  await machine.relax()
  machine.relaxed // ['staff-limit']
  machine.solution // The plan with no staff limit
}
```

- `explain()` solves again on one thread, with no objective. It gives the soft groups that conflict,
  in alphabetical order, and `conflict` keeps them. The state stays `infeasible`.
- An empty conflict set says that only hard groups conflict.
- `relax()` turns off the group of the conflict set with the lowest priority, and solves again. It
  continues until a plan exists, or until only hard groups conflict. It never turns off a hard group.
  When two groups have the same priority, the first one in the spec goes first.
- `relaxed` has the groups that are off, in order. The spec does not change, and the next `solve`
  turns the groups on again.
- `relax()` calls `explain()` when it is necessary. During a relax, the machine goes through
  `infeasible` and `solving` for each group, and `done` waits for the end.
- The explain solve, and each solve of a relax, gets all of `timeLimitMs` again. When an explain
  solve has no result in this time, `explain()` and `relax()` reject, and the state stays
  `infeasible`.
- `edit()` and `stop()` end an explain solve. Then `explain()` gives `undefined`.

Set `timeLimitMs`. On a large model, an explain solve can be much slower than the solve that found no
solution, and with no limit it can run for a very long time.

## Threads

The solve uses one thread by default, in a worker, so it does not block the page. It needs no COOP
and COEP headers. With these headers, `threads` can be more than 1.

## The solvers

`orToolsWasm()` is the default. It has one worker, so solves at the same time take turns. Each stage
is one solve. Thus the stages of two machines take turns, and a later machine can also hold back the
first one, also past its `timeLimitMs`: the wait does not count. `stop()` ends the wait.

To use the second one, install `cpsat-js` and give it to `solve`:

```ts
import { cpsatJs } from '@truss-ts/solve-wasm/cpsat-js'

solve(spec, { solver: cpsatJs() })
```

`cpsatJs()` solves on the thread of the caller, so it blocks a page.

# @truss-ts/solve-wasm

## 0.2.0

### Minor Changes

- 3794995: The new `@truss-ts/solve-wasm` package solves a spec in the browser or on Node. `solve` starts a
  Switchyard machine that streams each better solution. The machine solves the objective stages in
  order: each stage locks the scores of the stages before it and gets the last plan as its hint. The solve runs on one thread in a worker, and
  it needs no COOP and COEP headers. The default solver is `or-tools-wasm`. `cpsat-js` is optional.

### Patch Changes

- 5115cd2: Two solves at the same time work on `or-tools-wasm`: they take turns. Before, the second one failed
  with "CP-SAT executor already has an active job", also directly after a `stop()`. Each stage is one
  solve, so a later machine can also hold back the first one between two stages, also past its
  `timeLimitMs`. `stop()` ends the wait.

  When you stop a machine before its solve starts, it does not call the solver, and `cpsat-js` does
  not start a solve that stopped during the load. `cpsat-js` loads again after a load that failed. A
  late solution of a solve that ended with an error does not get into the next solve.

- Updated dependencies [fc53295]
- Updated dependencies [b1261ca]
- Updated dependencies [a35088a]
  - @truss-ts/compile@0.2.0
  - @truss-ts/spec@0.2.0

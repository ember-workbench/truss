---
'@truss-ts/solve-wasm': patch
---

Two solves at the same time work on `or-tools-wasm`: they take turns. Before, the second one failed
with "CP-SAT executor already has an active job", also directly after a `stop()`. Each stage is one
solve, so a later machine can also hold back the first one between two stages, also past its
`timeLimitMs`. `stop()` ends the wait.

When you stop a machine before its solve starts, it does not call the solver, and `cpsat-js` does
not start a solve that stopped during the load. `cpsat-js` loads again after a load that failed. A
late solution of a solve that ended with an error does not get into the next solve.

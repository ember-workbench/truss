---
'@truss-ts/solve-wasm': patch
---

Two solves at the same time work on `or-tools-wasm`: the second one waits for the first. Before, it
failed with "CP-SAT executor already has an active job", also directly after a `stop()`. When you
stop a machine before its solve starts, it does not call the solver, and `cpsat-js` does not start
a solve that stopped during the load. `cpsat-js` loads again after a load that failed. A late
solution of a solve that ended with an error does not get into the next solve.

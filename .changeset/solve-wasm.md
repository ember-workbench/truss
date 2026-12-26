---
'@truss-ts/solve-wasm': minor
---

The new `@truss-ts/solve-wasm` package solves a spec in the browser or on Node. `solve` starts a
Switchyard machine that streams each better solution. The machine solves the objective stages in
order: each stage locks the scores of the stages before it and gets the last plan as its hint. The solve runs on one thread in a worker, and
it needs no COOP and COEP headers. The default solver is `or-tools-wasm`. `cpsat-js` is optional.

---
'@truss-ts/solve-wasm': minor
---

The solve machine explains an infeasible solve and relaxes it. `explain()` names the soft groups that
conflict. `relax()` turns off the group of the conflict set with the lowest priority and solves
again, until a plan exists or only hard groups conflict. `conflict` and `relaxed` have the groups.

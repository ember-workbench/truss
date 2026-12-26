---
'@truss-ts/compile': minor
---

The new `@truss-ts/compile` package compiles a spec into a CP-SAT model. `compile` gives each soft
group one enforcement literal. The options `scores` and `hint` give the model of a later stage, and `encode` gives the protobuf bytes for a solver.

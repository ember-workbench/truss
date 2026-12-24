# Spike fixtures

The spikes FW-1, FW-2 and FW-4 use these fixtures. Each fixture is a small CP-SAT model in a
spike-only JSON form. This form is not the Truss spec. WI-5 writes the spec v1 JSON Schema.

All names and numbers are fake.

## The form

- `vars`: integer variables, each with `name`, `min` and `max`. A Boolean is `0..1`.
- `groups`: the names of the rule groups. Each group has one Boolean literal. The solve
  enforces the constraints of a group only when its literal is true.
- `constraints`: each item has one of these keys, and an optional `group`:
  - `linear`: `{ "terms": [["x", 2], ["y", 1]], "op": "<=" | ">=" | "==", "rhs": 10 }`
  - `allDifferent`: `["x", "y", "z"]`
- `objectives`: the stages, in order. Each stage is `{ "name", "sense": "minimize" |
"maximize", "terms" }`. After a stage, the next stage keeps the score of that stage fixed.
- `hint`: an optional solution hint, `{ "x": 3 }`.
- `expect`: the expected result.
  - `status`: `"OPTIMAL"`, `"FEASIBLE"` or `"INFEASIBLE"`.
  - `scores`: for a feasible fixture, the score of each stage, in order.
  - `conflicts`: for an infeasible fixture, each irreducible conflict set of the fixture, as
    sorted group names. A correct conflict set is equal to one of these sets.

## How to solve a fixture

1. Make one Boolean literal for each group, and enforce each grouped constraint with it.
2. Add each group literal as an assumption.
3. Solve each objective stage in order. Before the next stage, add a constraint that keeps the
   score of the last stage equal to its best value.
4. For an infeasible fixture, solve with no objective, on one worker, and read
   `sufficient_assumptions_for_infeasibility`.

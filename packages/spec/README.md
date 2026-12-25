# @truss-ts/spec

The JSON spec of a Truss model. The spec is the boundary between the TypeScript runtimes and
the Ruby runtime. This package has the JSON Schema of spec v1, a validator and the TypeScript
types. It has no dependencies.

Status: spec v1 can change until Truss 1.0. The plan is in
[the Truss PRD](https://github.com/ember-workbench/truss/tree/main/docs/prd/2026-12-08-truss).

```ts
import { assertSpec, validateSpec } from '@truss-ts/spec'

validateSpec({
  version: 1,
  variables: [],
  groups: [{ key: 'a', hard: true, constraints: [] }],
  objectives: [],
})
// [{ pointer: '/groups/0', message: 'has no "priority"' }]

assertSpec(json) // throws InvalidSpecError, and `json` is a Spec after it
```

Each error has the JSON pointer of the value. The Ruby gem gives the same pointers and the same
messages.

## The spec

| Property     | What it is                                                                           |
| ------------ | ------------------------------------------------------------------------------------ |
| `version`    | `1`.                                                                                 |
| `variables`  | Integer variables with `name`, `min` and `max`. A boolean is a variable from 0 to 1. |
| `groups`     | Rule groups with `key`, `priority`, `hard` and `constraints`.                        |
| `objectives` | The stages, in order. Each one has `name`, `sense` and `terms`.                      |
| `rules`      | Optional. Reactive rules: events, a cron, inputs, a predicate and actions.           |
| `pipelines`  | Optional. Step graphs: steps with variants, edges, budgets and objectives.           |

A constraint is `{ "linear": { "terms", "op", "rhs" } }` or `{ "allDifferent": [names] }`.

The JSON Schema (draft 2020-12) is in `@truss-ts/spec/spec-v1.schema.json`. The validator also
checks what a schema cannot write: unique names, names that must exist, and the types in an
expression.

## Out of spec v1

Benchdog, CEL and JDM do not agree on three constructs, so the validator refuses them:

- Whole-number arithmetic. Each number of an expression is a decimal number.
- A missing input. A rule declares each input of its predicate.
- The order of strings: `<`, `<=`, `>` and `>=` between two strings.

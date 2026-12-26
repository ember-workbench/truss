# Introduction

**Status: In progress.** Truss is not released. The spec, the TypeScript DSL, the compiler, the
browser solver and the Ruby solver are built. The control plane is not built yet. The plan can
change before the first release.

Truss is the Ember Workbench library for constraints, reactive rules and step pipelines. Google
OR-Tools CP-SAT solves a Truss model in the browser, on Node or in Ruby. A control plane lets
people build the model visibly. Each solve explains its result, and each failed solve tells
which rules conflict.

## Why Truss

Apps write constraint and rules logic by hand today. A solve step relaxes rules in a fixed
order, with retries. It runs objective stages one by one, and it writes its failure reasons as
strings. A rules engine has facts, predicates, actions, events and run logs, with no link to the
solver. Truss makes each of these a feature of one model.

## The packages

`spec`, `model`, `compile` and `solve-wasm` are built, and so is the solver of the Ruby gem. The
other parts are planned.

| Package                   | What it is                                                                        |
| ------------------------- | --------------------------------------------------------------------------------- |
| `@truss-ts/spec`          | The JSON spec of a model: the JSON Schema, the validator and the types.           |
| `@truss-ts/model`         | The TypeScript DSL.                                                               |
| `@truss-ts/compile`       | The compiler from the spec to a CP-SAT model.                                     |
| `@truss-ts/solve-wasm`    | The browser solver, on `or-tools-wasm` by default.                                |
| `@truss-ts/solve-http`    | The adapter for a solve on a server.                                              |
| `@truss-ts/expr-*`        | The Benchdog, CEL and JDM front ends of the one expression AST.                   |
| `@truss-ts/rules`         | The reactive rules engine.                                                        |
| `@truss-ts/pipeline`      | The step graph of a pipeline.                                                     |
| `@truss-ts/fleet`         | The agent fleet model and its replan loop.                                        |
| `@truss-ts/ember`         | The control plane components.                                                     |
| `@truss-ts/test-support`  | The Harnessed harnesses. Now it has only `TrussHarness`.                          |
| `@truss-ts/cli`           | The `truss` CLI. It copies the source into your app. Now it copies only the spec. |
| `truss-solver` (Ruby gem) | The spec compiler on the `or-tools` gem, rules and a Rack endpoint.               |

## Where to start

- To read the plan, see [The plan](the-plan.md).
- To learn one planned feature, open its page in the Features section, for example
  [rule priorities](../features/rule-priorities.md).
- To own the source in your app, see [Copy the source](copy.md).

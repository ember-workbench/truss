# JSON spec

**Status: In progress.** The schema and the validator are built, but they are not released yet.

A JSON spec is the boundary of Truss. The `or-tools` gem cannot load a CP-SAT model proto, so
TypeScript and Ruby each compile the one JSON spec. Shared fixtures keep the two runtimes equal.

A spec has a version, variables, rule groups, objectives, rules and pipelines.
`@truss-ts/spec` has the JSON Schema of version 1 of the spec, a validator and the TypeScript types.
The validator gives the JSON pointer of each error. Version 1 of the spec can change until Truss
1.0.

The plan has the details: [the Truss one-pager](https://github.com/ember-workbench/truss/tree/main/docs/one-pagers/2026-12-07-truss-control-plane).

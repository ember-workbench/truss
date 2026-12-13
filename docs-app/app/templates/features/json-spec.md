# JSON spec

**Status: Planned.** This feature is not built yet.

A JSON spec is the boundary of Truss. The `or-tools` gem cannot load a CP-SAT model proto, so
TypeScript and Ruby each compile the one JSON spec. Shared fixtures keep the two runtimes equal.

A spec has a version, variables, rule groups, objectives, rules and pipelines.
`@truss-ts/spec` will have the JSON Schema of the spec. Now it has only `SPEC_VERSION`.

The plan has the details: [the Truss one-pager](https://github.com/ember-workbench/truss/tree/main/docs/one-pagers/2026-12-07-truss-control-plane).

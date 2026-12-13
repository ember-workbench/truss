# The plan

**Status: Planned.** The plan is a feature one-pager. Its status is "In review".

The one-pager has the purpose of Truss, the UI mock-ups in delivery order, the parts of the
codebase, the release steps and the risks. Read it on GitHub:
[the Truss one-pager](https://github.com/ember-workbench/truss/tree/main/docs/one-pagers/2026-12-07-truss-control-plane).

## The release steps

All 0.x releases go out under `@truss-ts`. The control plane and the Ruby gem ship together at
1.0.

1. The spec, the conformance fixtures and the Ruby proof.
2. The compile and solve adapters.
3. The model builder.
4. Decision tables and expressions.
5. Reactive rules and runs.
6. Pipelines.
7. The configurator and "why not?".
8. Agent change requests.
9. The agent fleet scheduler.
10. 1.0, the site and the guide.

Version 1.0 freezes version 1 of the spec. After that, a change to the spec needs a new spec
version and a migration.

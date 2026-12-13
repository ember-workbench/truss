# Agent change requests

**Status: Planned.** This feature is not built yet.

A planner asks for a rule in plain words. The Foreman agent writes a change to the spec or to
the DSL. It cannot publish.

- Truss solves each recorded fixture with the old spec and the new spec, in TypeScript and in
  Ruby, and compares the plans.
- A person approves the request.
- An approved request becomes the next spec version. The audit log keeps who approved it.

The plan has the details: [the Truss one-pager](https://github.com/ember-workbench/truss/tree/main/docs/one-pagers/2026-12-07-truss-control-plane).

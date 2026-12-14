# Fleet scheduler

**Status: Planned.** This feature is not built yet.

A lead plans a run of coding agents. The solver puts each work item on an agent and a model
variant.

- Each file is a resource with no overlap, so two agents do not change one file at the same
  time.
- Provider rate limits, tokens and CI runners are cumulative resources.
- Dependencies between work items are precedences.
- Stage 1 makes the run short. Stage 2 makes it cheap.
- When an item ends, fails or runs late, Truss solves again from the last plan.

Foreman starts the agents. Estimates and pass rates come from the traces of earlier runs in
Benchdog.

The plan has the details: [the Truss one-pager](https://github.com/ember-workbench/truss/tree/main/docs/one-pagers/2026-12-07-truss-control-plane).

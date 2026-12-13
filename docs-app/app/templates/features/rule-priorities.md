# Rule priorities

**Status: Planned.** This feature is not built yet.

Each rule group has a priority. A group that is not hard gets an enforcement literal.

- When a solve is infeasible, Truss solves again with the group literals as assumptions. The
  result names the groups that conflict.
- Truss then turns off the group with the lowest priority in the conflict set, and solves again.
  It stops when a plan exists, or when only hard groups remain.

The solve panel shows the solve states: idle, solving, improving, then optimal, infeasible or
timeout. Each better solution streams to the page.

The plan has the details: [the Truss one-pager](https://github.com/ember-workbench/truss/tree/main/docs/one-pagers/2026-12-07-truss-control-plane).

# Pipelines

**Status: Planned.** This feature is not built yet.

A builder draws the steps of a pipeline on a Spline graph. Each step has variants, with a time,
a cost, a quality and needs. The solver picks one variant for each step.

- Budgets are linear sums along the graph.
- The quality floor is a constraint.
- The chosen variant shows on each node. A conflict marks its edges and nodes.

A render pipeline is the demo. The pipeline model is generic.

The plan has the details: [the Truss one-pager](https://github.com/ember-workbench/truss/tree/main/docs/one-pagers/2026-12-07-truss-control-plane).

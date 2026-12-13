# Control plane

**Status: Planned.** This feature is not built yet.

The control plane lets people build a model visibly. It uses Joinery components in the Benchdog
dashboard shell, Lattice for tables, Spline for graphs, Formwright for forms and Switchyard for
the solve states.

The planned components:

| Component             | Use                                                           |
| --------------------- | ------------------------------------------------------------- |
| `TrussModelBuilder`   | The rule ladder, the variables and the objective stages.      |
| `TrussSolvePanel`     | The solve states, the solutions, explain and relax.           |
| `TrussDecisionTable`  | Rows, hit policy, language switch and gap and overlap checks. |
| `TrussPipelineEditor` | Steps, variants, budgets and conflicts on the graph.          |
| `TrussConfigurator`   | A form that closes the options that cannot work.              |
| `TrussWhyNot`         | The conflict set as plain sentences.                          |
| `TrussRuleRuns`       | The run log of the reactive rules.                            |
| `TrussChangeRequest`  | Agent changes, their impact and the approval.                 |
| `TrussFleetPlan`      | Agents as lanes, locks, resources and replan.                 |

The plan has the details: [the Truss one-pager](https://github.com/ember-workbench/truss/tree/main/docs/one-pagers/2026-12-07-truss-control-plane).

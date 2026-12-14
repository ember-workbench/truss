# Decision tables

**Status: Planned.** This feature is not built yet.

A rules author edits the rows of a decision table. Each cell is an expression in Benchdog, CEL
or JDM syntax. A table has inputs, outputs and a hit policy, as in DMN.

- The author can test one row.
- The solver finds overlaps: an input that matches two rows.
- The solver finds gaps: an input that matches no row.
- Each finding has a counterexample.

The rows show in a Lattice grid in the spreadsheet mode, with the clash rows marked.

The plan has the details: [the Truss one-pager](https://github.com/ember-workbench/truss/tree/main/docs/one-pagers/2026-12-07-truss-control-plane).

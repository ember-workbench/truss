# Expressions

**Status: Planned.** This feature is not built yet.

A rule can use one of three expression languages: Benchdog expressions, CEL or GoRules JDM.
Each language parses into one AST. A switch of language prints the same AST in the other
syntax.

The three languages differ in edge cases. Round-trip tests on real rules keep them equal.

The plan has the details: [the Truss one-pager](https://github.com/ember-workbench/truss/tree/main/docs/one-pagers/2026-12-07-truss-control-plane).

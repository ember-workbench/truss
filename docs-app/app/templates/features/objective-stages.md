# Objective stages

**Status: In progress.** The browser solver and the Ruby solver run the stages, but they are not
released yet.

A model can have more than one objective. The objectives run in stages.

Each stage locks the scores of the stages before it. Each stage also uses the last plan as a hint.
For example, stage 1 makes a run short, and stage 2 makes it cheap with the length of stage 1
locked.

The plan has the details: [the Truss one-pager](https://github.com/ember-workbench/truss/tree/main/docs/one-pagers/2026-12-07-truss-control-plane).

# Reactive rules

**Status: Planned.** This feature is not built yet.

A constraint tells what must be true. A reactive rule tells what to do when an event or a
schedule fires. One editor holds both kinds of rule.

- An event or a schedule fires the rule for each record in its scopes.
- The run log keeps the value and the result of each fact of the predicate.
- An action is a function of the host app, or a solve of a model. A failed action retries with
  backoff.

An operator reads each run on the rule runs page: the trigger, each fact and the result of each
action.

The plan has the details: [the Truss one-pager](https://github.com/ember-workbench/truss/tree/main/docs/one-pagers/2026-12-07-truss-control-plane).

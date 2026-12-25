# Spec check examples

The TypeScript validator and the Ruby validator (`ruby/truss/`, WI-7) each read these files, so
the two validators give the same pointers and the same messages. All names and numbers are fake.

- `valid.json`: a list of `{ "name", "spec" }`. Each spec has no errors.
- `invalid.json`: a list of `{ "name", "from", "change", "errors" }`. `from` is the name of a
  valid example. `change` is a list of edits: `{ "set": "<pointer>", "value": … }` or
  `{ "remove": "<pointer>" }`. `errors` is the full list of errors of the changed spec, in order.
- `written-by-ts.txt`: `valid.json` as `JSON.stringify` writes it. Ruby must write the same text.

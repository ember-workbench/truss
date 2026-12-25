---
'@truss-ts/spec': minor
---

The spec has a JSON Schema and a validator. `validateSpec` returns each error of a spec with its
JSON pointer, and `assertSpec` throws them. The schema is in `@truss-ts/spec/spec-v1.schema.json`.
The validator refuses three constructs on which Benchdog, CEL and JDM do not agree: whole-number
arithmetic, a missing input and the order of strings.

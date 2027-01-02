# @truss-ts/spec

## 0.2.0

### Minor Changes

- a35088a: The spec has a JSON Schema and a validator. `validateSpec` returns each error of a spec with its
  JSON pointer, and `assertSpec` throws them. The schema is in `@truss-ts/spec/spec-v1.schema.json`.
  The validator refuses three constructs on which Benchdog, CEL and JDM do not agree: whole-number
  arithmetic, a missing input and the order of strings.

### Patch Changes

- b1261ca: A spec with more than about 120,000 errors gives each error. Before, `validateSpec` threw a
  `RangeError`. A long list of names, for example in `allDifferent`, takes much less time, and a
  predicate can be deeper.

## 0.1.0

### Minor Changes

- ff20bbb: The first release of Truss: the spec version (`SPEC_VERSION`) and the base harness for the Truss components. The solver, the rules and the control plane come in later releases.

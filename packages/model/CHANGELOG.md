# @truss-ts/model

## 0.2.0

### Minor Changes

- 480a4c7: The new `@truss-ts/model` package is the TypeScript DSL of Truss. `createModel` makes a model with
  variables, hard and soft rule groups and objective stages. `toSpec` writes a valid JSON spec, or it
  throws the errors with their JSON pointers.

### Patch Changes

- 440da35: `int` and `bool` accept `{ label: undefined }`, as `hard` and `soft` do. Before, `toSpec` threw an
  error for it.
- Updated dependencies [b1261ca]
- Updated dependencies [a35088a]
  - @truss-ts/spec@0.2.0

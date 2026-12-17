# @truss-ts/cli

## 0.2.0

### Minor Changes

- 90337ce: The new `@truss-ts/cli` package has the `truss` command. It copies the source of Truss into your
  Ember app, as the `add` command of shadcn/ui does: `npx @truss-ts/cli add spec`. `list` shows the
  packages that it can copy. `add` again updates a copy that you did not change, and `--dry-run`,
  `--diff` and `--view` show the changes first. Now it copies only `@truss-ts/spec`. The model
  builder and the rules packages join it when they land.

# Copy the source

**Status: New.** The CLI publishes with the next release of Truss. Now it copies only the spec.

Use the packages of Truss from npm, or copy their source into your app and own it. The `truss`
CLI (`@truss-ts/cli`) copies a package, as the `add` command of shadcn/ui does.

```bash
npx @truss-ts/cli add spec
```

```text
Created app/truss/spec/index.ts
```

The CLI writes the source of `@truss-ts/spec` into `app/truss/spec/`. It also writes each file
that the source imports. The copies keep the folder layout of the package, so a relative import
in a copy finds the other copies. Then the CLI installs the npm packages that the copies import,
with the package manager of your lockfile. The spec imports no npm package.

`npx @truss-ts/cli list` shows the names. `--all` copies all the packages.

Import the copy from your app by its path:

```ts
import { SPEC_VERSION } from 'my-app/truss/spec/index.ts'
```

## What the CLI copies

The registry of the CLI has one package now:

| Name   | Source           | What it is                                                              |
| ------ | ---------------- | ----------------------------------------------------------------------- |
| `spec` | `@truss-ts/spec` | The JSON spec of a model: the JSON Schema, the validator and the types. |

The registry gets the model builder and the rules packages when they land. Each new package adds
a source to `copy.config.json` of the CLI. `@truss-ts/test-support` is not in the registry: it
has the [harnesses](../testing/harnesses.md) for your tests. Install it from npm.

## What you get

- **The source of this version.** Each release of Truss publishes a release of the CLI with the
  same version. The CLI has the source of that release.
- **`truss.json`.** The first `add` writes it: the folder of the copies, and a hash of each file
  that it wrote. Commit it with the copies.
- **TypeScript.** The copies are `.ts` files. Your app needs TypeScript and
  `@babel/plugin-transform-typescript`.
- **The spec version.** `SPEC_VERSION` is the version of the [JSON spec](../features/json-spec.md).
  A change of the format of the spec needs a new version and a migration.

```json
{
  "path": "app/truss",
  "files": {
    "spec/index.ts": "e876…"
  }
}
```

## Update a copy

Run `add` again with the new version. The CLI updates each copy that you did not change. It
does not overwrite a copy that you changed: it asks, or it keeps your file and tells you.

```bash
npx @truss-ts/cli@latest add spec --dry-run               # the files that change
npx @truss-ts/cli@latest add spec --diff spec/index.ts    # the change to one file
npx @truss-ts/cli@latest add spec --overwrite             # use the new version
```

| Option          | What it does                                                       |
| --------------- | ------------------------------------------------------------------ |
| `--path <path>` | The folder of the copies. The default is `app/truss`.              |
| `--cwd <cwd>`   | The folder of your app. The default is the current folder.         |
| `--yes`         | Do not ask. Files that you changed stay as they are.               |
| `--overwrite`   | Overwrite the files that exist.                                    |
| `--dry-run`     | Show the changes, and write nothing.                               |
| `--diff [file]` | Show the diffs: the first five changed files, or the named file.   |
| `--view [file]` | Show the files of this version: the first five, or the named file. |

# @truss-ts/cli

Copy the source of [Truss](https://ember-workbench.dev/truss/) into your Ember app, and update it:
the `add` command of shadcn/ui, for Truss. The command is `truss`.

```bash
npx @truss-ts/cli add spec
```

This command writes the source of `@truss-ts/spec` into `app/truss/spec/`. You own the copy.
Change it as necessary. The copy is TypeScript. Your app needs TypeScript and
`@babel/plugin-transform-typescript`.

## What the CLI copies

Truss has no product code yet. Thus the registry of the CLI has one package now:

| Name   | Source           | What it is                                                      |
| ------ | ---------------- | --------------------------------------------------------------- |
| `spec` | `@truss-ts/spec` | The JSON spec of a Truss model. Now it has only `SPEC_VERSION`. |

The registry gets the model builder and the rules packages when they land. Each new package
adds a source to `copy.config.json`. `truss list` shows the packages of your version.

`@truss-ts/test-support` is not in the registry. It has the harnesses for your tests, not code
for your app. Install it from npm.

## Commands

```bash
truss add [packages...] [options]
truss list
```

| Option          | Short | What it does                                                                      |
| --------------- | ----- | --------------------------------------------------------------------------------- |
| `--yes`         | `-y`  | Do not ask. Files that you changed stay as they are.                              |
| `--overwrite`   | `-o`  | Overwrite the files that exist                                                    |
| `--cwd <cwd>`   | `-c`  | The folder of your app (default: the current folder)                              |
| `--all`         | `-a`  | Add all the packages                                                              |
| `--path <path>` | `-p`  | The folder of the copies (default: the path in `truss.json`, or `app/truss`)      |
| `--silent`      | `-s`  | Show no output                                                                    |
| `--dry-run`     |       | Show the changes, and write nothing                                               |
| `--diff [path]` |       | Show the diffs: the first five changed files, or the named file. Writes nothing   |
| `--view [path]` |       | Show the files of this version: the first five, or the named file. Writes nothing |

The first `add` writes `truss.json`: the path of the copies, and a hash of each file that it
wrote. Later commands read it. Commit it with the copies.

`truss --version` shows the version. `truss --help` shows the usage.

## Update the copies

Run `add` again with the version that you want. A copy that you did not change gets the new
version. The CLI never overwrites a copy that you changed without a question:

```bash
npx @truss-ts/cli@latest add spec --dry-run               # the files that change
npx @truss-ts/cli@latest add spec --diff spec/index.ts    # the change to one file
npx @truss-ts/cli@latest add spec --overwrite             # use the new version
```

Each release of Truss publishes a release of the CLI with the same version. The CLI has the
source of that release.

The guide page [Copy the source](https://ember-workbench.dev/truss/guide/getting-started/copy.md) has
the details.

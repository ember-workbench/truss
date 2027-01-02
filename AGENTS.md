# Truss

Truss (`@truss-ts`) is an Ember Workbench library for constraints, reactive rules and step
pipelines. It uses Google OR-Tools CP-SAT in the browser (WASM), on Node, and in Ruby (the
`or-tools` gem). A control plane lets people build a model visibly, and each solve explains
its result.

## Skillsaw

When working in this repository, use the Skillsaw skills that apply to your task.

## Status

- The plan is the feature one-pager `docs/one-pagers/2026-12-07-truss-control-plane/index.html`.
  Its status is **Approved** (2026-12-08).
- The PRD is `docs/prd/2026-12-08-truss/index.html`. Its status is **Draft**. Its work items
  start with the four feasibility spikes FW-1 to FW-4.
- The model builder uses layout A (rule list and solve panel) for all users: PRD DEC-5,
  chosen on 2026-12-08. The design review `docs/design-reviews/2026-12-08-model-builder-design/`
  is closed with this result.
- The conformance suite pins the or-tools gem 0.18.2: PRD DEC-6. FW-1 tests it.
- The packages `@truss-ts/spec`, `@truss-ts/model` (the TypeScript DSL),
  `@truss-ts/compile` (the compiler to a `CpModelProto`), `@truss-ts/solve-wasm` (the solve machine)
  and `@truss-ts/test-support` exist. The spec has the JSON
  Schema of spec v1 and its validator (PRD WI-5). See "The gate".
- Published copies (private artifacts):
  - One-pager: https://claude.ai/artifact/97XK9rDNrUpttGTvdBSVjg
  - Knowledge base: https://claude.ai/artifact/MSb6FGR4Jjbz1wxnCsRy46

## The gate

Use Node 24. The default Node 22 of this machine stops ESLint.

```bash
volta run --node 24.11.1 pnpm install
volta run --node 24.11.1 pnpm gate
```

`pnpm gate` runs each check that CI runs, in the same order: privacy, format, build, lint (ESLint,
RuboCop, and Ruff with pipx), typecheck, unit tests (Vitest and `node --test scripts/*.test.mjs`),
browser (the conformance fixtures in headless Chrome, with the time target of NFR-1), Ruby (RSpec
and the conformance runner), guide tests (`docs-app`, headless Chrome) and the site build (`pnpm
site:gate`, as `pages.yml` builds it). CI runs `pnpm gate` and nothing else. To start at one step,
use `pnpm gate --from <step>`.

`ruby/truss/` is the Ruby runtime: the validator, the compiler and the solver on the `or-tools` gem
(PRD WI-7), and the conformance runner (PRD WI-8). The `lint-ruby` and `ruby` steps of the gate need
Ruby 3.2 or later and the gems. Install the gems one time:

```bash
cd ruby/truss && bundle install
```

The `privacy` step stops a name of the private reference app (PRD NFR-5). The list of names is not
in the repo: CI reads it from the secret `TRUSS_PRIVATE_NAMES`, and a local run reads the file in
`TRUSS_PRIVATE_NAMES_FILE`. With no list, the step checks nothing and says so.

`examples/catering/` is the catering example, with fake data only.

Do not run `pnpm format` on the whole repo. `.prettierignore` keeps `docs/` (the one-pager, the
mock-ups and the design files) out of Prettier.

The packages are in `packages/`. `@truss-ts/cli` copies the spec. The
release workflow in `.github/workflows/release.yml` pins the Workbench release kit.
The footer kit (`scripts/workbench-footer/`, `workbench-footer.json`) is a copy.
Change the source in joegaudet.github.io, then copy the footer kit again.

## Decisions of the owner (2026-12-07)

Do not reopen a decision without a question to the owner. The interview table of the
one-pager records each decision and its source.

- Name: Truss, npm scope `@truss-ts`.
- Flagships: a generic step-pipeline configurator (a render pipeline is the demo), a rules
  configurator with "why not?", and an agent fleet scheduler for Foreman.
- Runtimes: browser WASM (default `or-tools-wasm`), a Node server, and Ruby on the
  `or-tools` gem. A JSON spec is the boundary, because the gem cannot load a `CpModelProto`.
  Shared conformance fixtures keep TS and Ruby equal.
- Authoring: TypeScript DSL, decision tables, visual graph, and agent-written changes.
- Expression languages: Benchdog expressions, CEL and GoRules JDM, all three.
- Rule kinds: constraints and reactive (event, condition, action) rules.
- v1 scope: everything.
- Design references: the Benchdog dashboard, Kiln and Lumberyard.
- The reference is a private catering planner and rules engine. Its code never goes into
  this repo. The catering example uses only generic logic and fake data. Do not name the
  reference app or its files in this repo.

## The design files

- `docs/_design/chrome.html`: the Truss chrome, made from the Benchdog dashboard chrome.
- `docs/_design/dashboard-used.css` and `docs/_design/truss.css`: the tokens (Joinery and the
  Benchdog dashboard, with the Truss accent: rust `#9a3412`, dark `#fdba74`).
- `docs/_design/mockup-src/`: the source of the mock-ups. Each page is a Python dict in
  `truss_pages*.py`. To make the mock-ups again:

```sh
python3 docs/_design/mockup-src/gen.py docs/_design/mockup-src docs/one-pagers/2026-12-07-truss-control-plane
npx @skillsaw/cli one-pager build docs/one-pagers/2026-12-07-truss-control-plane
npx @skillsaw/cli one-pager check docs/one-pagers/2026-12-07-truss-control-plane
```

Known problem: `npx @skillsaw/cli design check` passes on the mock-ups after `gen.py`, but
fails after `one-pager build`, because the build rewrites the runtime blocks in the chrome.
This is probably a skillsaw bug. It is not fixed.

After a change to a page, publish it again (the skillsaw publish procedure), then run
`npx @skillsaw/cli tree stale` until it prints `None`.

## Rules

- Before a change to the site (`docs/site/`) or the guide (`docs-app/`), read the brand rules:
  https://ember-workbench.dev/BRAND.md. When the headline changes, render the share
  image again: `node scripts/workbench-footer/card.mjs docs/site/index.html docs/site/social-card.png`.
- Write the test first, and see it fail.
- Use the Ember Workbench libraries: Joinery, Lattice, Spline, Formwright, Switchyard,
  Harnessed and Jig. Each component gets a harness test and a Jig story.
- Write all prose in ASD-STE100 Simplified Technical English.
- The repo is public. Never add details of the private reference app.

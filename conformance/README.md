# Conformance fixtures

A fixture is a spec and its expected result. Each runtime (TypeScript on WASM and Node, and Ruby)
must give the same result for each fixture. All names and numbers are fake.

The format is in `fixture.schema.json`:

- `name`: the name of the file, with no extension.
- `description`: what the fixture shows.
- `size`: optional. `real` is a fixture of real size.
- `spec`: a spec v1 (`packages/spec/src/spec-v1.schema.json`).
- `expect`: the expected result.
  - `status`: `OPTIMAL` or `INFEASIBLE`.
  - `scores`: for `OPTIMAL`, the score of each stage, in order. A spec with no objective has an
    empty list.
  - `conflicts`: for `INFEASIBLE`, each irreducible conflict set, as group keys in alphabetical
    order. A runtime must give one of these sets. A hard group has no literal, so it is not in a
    set. The set `[]` says that only hard groups conflict.
  - `relax`: for `INFEASIBLE`, each possible result of Relax. A runtime that can relax must give one
    of them. The Ruby gem cannot relax yet, so its runner does not read this list.
    - `steps`: the groups that Truss turns off, in order. Each step is the group with the lowest
      priority of a conflict set. The list is empty when only hard groups conflict.
    - `status` and `scores`: the result with these groups off.

## The tests

`pnpm vitest run conformance` runs these tests:

- `tests/fixtures.test.ts` checks the format and the spec of each fixture. It also finds the
  expected result again with no solver: it reads each plan. Thus a fixture must be small. A fixture
  with the size `real` has no such check: `examples/catering/` has the proof of `catering-week`.
- `tests/ports.test.ts` solves each fixture on `or-tools-wasm` with the native and the pairwise form
  of `allDifferent`, and on `cpsat-js` with the pairwise form (PRD DEC-3). It runs the solve machine
  of `@truss-ts/solve-wasm`, and for each infeasible fixture it calls `explain` and `relax`.

## The browser run

`pnpm test:browser` solves each fixture on both ports in headless Chromium, on one thread, in a page
with no COOP and COEP headers. It fails when the median of 5 runs of a small fixture is more than
100 ms, or when the median of `catering-week` is more than 5 seconds (PRD NFR-1). One run is all the
stages of the fixture. It uses the Chrome of `CHROME_BIN`, or the installed one.

## The Ruby runner

`cd ruby/truss && bundle exec ruby conformance/run.rb` solves each fixture with the Ruby gem. For a
different result, it prints the fixture, the runtime and the two values, and it fails.

## Add a fixture

1. Write `fixtures/<name>.json`. Use fake data only.
2. Run the tests. If your expected result is wrong, the test shows the correct one.

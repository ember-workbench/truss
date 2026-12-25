# Spike report: FW-1 to FW-4

The PRD (`docs/prd/2026-12-08-truss/`) gives each spike a pass or fail rule. This report
gives the result, the verdict and the open decisions of the owner. All fixtures are in
`spikes/fixtures/`. All names and numbers in them are fake.

Date: 2026-12-24. Machine: a Linux cloud container, Node 24.24.0, Ruby 3.3.6, headless
Chromium 159.

| Spike | Verdict                      | Waits for the owner                    |
| ----- | ---------------------------- | -------------------------------------- |
| FW-1  | Pass                         | Nothing. DEC-6 (gem 0.18.2) stays.     |
| FW-2  | Pass, with two decisions     | Nothing. See "Decisions of the owner". |
| FW-3  | Pass, with 3 recorded losses | Nothing. The 3 losses are out of v1.   |
| FW-4  | Pass                         | Nothing.                               |

## Decisions of the owner (2026-12-25)

1. `all_diff`: the compiler writes the native form for or-tools-wasm and the Ruby gem, and the
   pairwise form for cpsat-js only. DEC-3 stays. The conformance suite tests both forms.
2. NFR-1: each small fixture solves in 100 ms or less on one thread in headless Chromium, as the
   median of 5 runs. The slowest median in the table below is 13 ms. The catering example (WI-9)
   adds a fixture of real size, and the owner sets its target then.
3. The 3 losses of FW-3 are out of v1 in all three languages. The spec check refuses them with a
   clear message.

With decisions 1 and 2, FW-2 passes. The sections below are the report before the decisions.

## FW-1: the or-tools gem 0.18.2 (WI-1)

Run: `cd spikes/fw-1 && bundle install && bundle exec rspec`. Result: 38 examples, 0
failures. The gem 0.18.2 uses OR-Tools 9.15.

`lib/fw1.rb` compiles each fixture with one Boolean literal for each group, on one worker.
For each of the 6 fixtures, the examples check:

1. The status and the stage scores are the expected values.
2. Enforcement literal: each grouped constraint has the literal of its group
   (`only_enforce_if`). With each literal false, the model is feasible.
3. Assumptions: for each infeasible fixture, `sufficient_assumptions_for_infeasibility`
   gives an expected conflict set. For each feasible fixture, the solve with all literals
   assumed is feasible.
4. Solution hint: the model has the hint (`add_hint`). With
   `fix_variables_to_their_hinted_value`, the solve gives the hint values. Only 2 fixtures
   (catering-staff, knapsack) have a hint.
5. Solution callback: a `CpSolverSolutionCallback` sees at least one solution, and its last
   objective is the objective of the result.

The gem also accepts an `all_different` constraint with an enforcement literal.

Verdict: **pass**. All four features work on all fixtures.

Not checked: CI does not run the RSpec examples. WI-8 adds the Ruby runner to CI.

## FW-2: or-tools-wasm 2.2.1 and cpsat-js 1.6.0 (WI-2)

Run: `pnpm vitest run spikes/fw-2`, then `node spikes/fw-2/bench/node.ts`, and
`NODE_PATH=<a node_modules folder with playwright> node spikes/fw-2/bench/chromium.ts`.
Result: 13 tests pass.

Both ports get the same CpModelProto bytes, on one worker. or-tools-wasm uses the `direct`
executor, so the solve stays in the process. cpsat-js uses its portable build.

### The difference

cpsat-js 1.6.0 refuses an `all_diff` constraint with an enforcement literal. The status is
`MODEL_INVALID`, with the message "Enforcement literal not supported in constraint". The
fixtures distinct-tables and infeasible-tables have such a constraint. or-tools-wasm 2.2.1
and the Ruby gem accept it.

The compiler of the spike has a second form, `pairwise`: one linear constraint
`x - y != 0` for each pair, with the enforcement literal. With this form, both ports give
the same status and the same stage scores on all 6 fixtures. The test records both
results.

### Time (median of 5 runs, ms)

One run is all the stages of a fixture, with the pairwise form. Each port has one warm-up
run first. The raw times are in `spikes/fw-2/results/`.

| Fixture              | Port          | Status     | Scores | Node  | Chromium |
| -------------------- | ------------- | ---------- | ------ | ----- | -------- |
| catering-staff       | or-tools-wasm | OPTIMAL    | 48, 2  | 8.87  | 13       |
| catering-staff       | cpsat-js      | OPTIMAL    | 48, 2  | 15.06 | 6.5      |
| distinct-tables      | or-tools-wasm | OPTIMAL    | 5      | 7.19  | 3.6      |
| distinct-tables      | cpsat-js      | OPTIMAL    | 5      | 6.29  | 2.2      |
| infeasible-budget    | or-tools-wasm | INFEASIBLE |        | 1.53  | 1.8      |
| infeasible-budget    | cpsat-js      | INFEASIBLE |        | 1.07  | 1        |
| infeasible-tables    | or-tools-wasm | INFEASIBLE |        | 5.96  | 2.2      |
| infeasible-tables    | cpsat-js      | INFEASIBLE |        | 1.65  | 2        |
| infeasible-two-cores | or-tools-wasm | INFEASIBLE |        | 1.12  | 1.2      |
| infeasible-two-cores | cpsat-js      | INFEASIBLE |        | 1.01  | 0.9      |
| knapsack             | or-tools-wasm | OPTIMAL    | 51     | 2.13  | 2.8      |
| knapsack             | cpsat-js      | OPTIMAL    | 51     | 1.99  | 2.7      |

All fixtures are small. Each solve takes less than 16 ms. These times do not predict the
time of a real model.

Verdict: **not passed**. By the rule of the PRD, one difference is a fail. FW-2 also does
not pass until NFR-1 has a time target.

Decisions for the owner:

1. The `all_diff` difference. Options: (a) the compiler always writes the pairwise form,
   (b) the compiler writes the pairwise form only for cpsat-js, or (c) revisit the default
   port (DEC-3). The default port or-tools-wasm accepts the native form.
2. The NFR-1 time target, from the table above.

## FW-3: one expression AST for Benchdog, CEL and JDM (WI-3)

Run: `pnpm vitest run spikes/fw-3`. Result: 111 tests pass.

The AST (`src/ast.ts`) has literals, names, `and`, `or`, `not`, comparisons, `+ - * /`,
`x in [..]` and `a ? b : c`. Each language has a parser and a printer. The engines are
`@benchdog-ts/core` 0.9.0 (through an expression gate), `@marcbachmann/cel-js` 8.0.0 and
`@gorules/zen-engine` 2.1.12. JDM has no JS parser, so the spike has a small parser for the
ZEN expression subset.

The corpus (`src/corpus.ts`) has 11 rules with sample inputs. For each rule and each pair
of languages, the test parses, prints in the other syntax, parses again, and compares the
AST. It then runs the printed rule on each sample in the engine of that language.

### Constructs that a language cannot write

| Construct            | Benchdog | CEL | JDM |
| -------------------- | -------- | --- | --- |
| `not`                | No       | Yes | Yes |
| arithmetic `+ - * /` | No       | Yes | Yes |
| `x in [..]`          | No       | Yes | Yes |
| `a ? b : c`          | No       | Yes | Yes |

Benchdog has `All`, `Any`, the six comparisons and `Property`. A Benchdog rule gives
true or false only.

### Recorded losses of meaning

The test records each of these. A change in an engine makes the test fail.

1. CEL numbers: cel-js reads a JS number as a CEL `double`. `guests + 1` has no overload
   for a double and an int. The CEL printer writes each number as a double (`1.0`). A
   CEL rule that needs int arithmetic (for example, integer division) cannot round-trip.
2. A missing input: Benchdog gives false. CEL and JDM give an error.
3. The order of strings: Benchdog and CEL compare strings with `<`. JDM gives an error.

Verdict: **pass** for the corpus: each round trip gives an equal AST, and each AST gives
the same result on each sample. The 3 losses are outside the corpus.

Decisions for the owner: for each loss, is the construct one-language-only, or out of v1?

## FW-4: the conflict set is irreducible (WI-4)

Run: `pnpm vitest run spikes/fw-4`, then `node spikes/fw-4/src/report.ts`. Result: 10
tests pass.

Each infeasible fixture is solved with no objective, on one worker, with the group
literals as assumptions. The test then solves with the set less each member.

| Fixture              | Groups | Conflict set                 | Size | Irreducible |
| -------------------- | ------ | ---------------------------- | ---- | ----------- |
| infeasible-budget    | 3      | budget, min-guests           | 2    | Yes         |
| infeasible-tables    | 4      | a-b-front, c-front, distinct | 3    | Yes         |
| infeasible-two-cores | 5      | early, late                  | 2    | Yes         |

or-tools-wasm (native `all_diff`) and cpsat-js (pairwise form) give the same sets. The
results are in `spikes/fw-4/results/conflicts.json`.

Verdict: **pass**. Each set is irreducible. Only 3 fixtures are infeasible, and all are
small. A larger model can give a set that is not minimal; the PRD risk table keeps the
deletion pass as the mitigation.

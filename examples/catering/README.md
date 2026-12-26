# The catering example

A catering planner. It gives staff to the events of a week. All names and numbers are fake.

- `data/day.json`: 3 events and 7 staff. The conformance suite reads each possible plan of it.
- `data/week.json`: 14 events and 30 staff, a model of real size.
- `lib/catering.rb`: writes a Truss spec from the data, and reads the plan from the solve.
- `src/catering.ts`: the same planner in the TypeScript DSL, `@truss-ts/model`. It writes the same
  JSON as the Ruby planner, key for key.
- `plans/`: the recorded plan and the stage scores of each data set.

## The rules

| Group               | Hard or priority | What it says                                          |
| ------------------- | ---------------- | ----------------------------------------------------- |
| `staff-each-event`  | Hard             | Each event has the staff that it needs, for each role |
| `one-job-at-a-time` | Hard             | One role at an event, and no two events at one time   |
| `busiest-person`    | Hard             | `busiest` is the number of jobs of the busiest person |
| `weekly-hours`      | 60               | No person works more than their weekly hours          |
| `rest`              | 40               | 11 free hours between events on two different days    |
| `budget`            | 20               | The cost stays in the budget                          |

The stages: the lowest cost, then the fewest jobs for the busiest person, then the best rating.
The rating of a job is the skill of the person in the role plus their wish for the event.

## Run it in Ruby

```sh
cd ruby/truss && bundle install
bundle exec rspec ../../examples/catering/spec
```

The specs of the two data sets are also conformance fixtures: `catering-day` and `catering-week`.

## Run it in TypeScript

```sh
pnpm vitest run examples
```

## The recorded plans

Truss made the recorded plans. They are not plans of the private reference planner, because its
plans and its code never go into this repo. Three checks stand in for it:

- For `day`, the conformance suite finds the scores again with no solver: it reads each plan.
- For each data set, an RSpec example reads the recorded plan and the data, and checks each rule and
  the first two scores with no solver.
- Each recorded plan is the only best plan, so TypeScript and Ruby must find the same plan.

## The solve time of `week`

One thread, median of 5 runs, in headless Chromium on a cloud container (Intel Xeon, 2.1 GHz), on
2026-12-25:

| Port          | All 3 stages |
| ------------- | ------------ |
| or-tools-wasm | 1720 ms      |
| cpsat-js      | 1383 ms      |

`pnpm test:browser` of PRD WI-12 gives these times. The form of the stage lock is important here. The
compiler writes the lock of PRD FR-10, `score <= best`. With `score == best`, or-tools-wasm took
716 ms.

The time changes much with the data. Of 7 random weeks of this size with two pay grades, 6 took
0.5 s to 8 s with the Ruby gem, and one had no proof of the best cost after 12 s.

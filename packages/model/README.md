# @truss-ts/model

The TypeScript DSL of Truss. A model has variables, rule groups and objective stages, and it writes
a JSON spec. TypeScript and Ruby compile the same spec.

Status: the DSL can change until Truss 1.0.

```ts
import { allDifferent, createModel, sum } from '@truss-ts/model'

const model = createModel()
const servers = model.int('servers', 0, 20)
const cooks = model.int('cooks', 0, 5)

model.hard('enough-servers', [servers.atLeast(6)])
model.soft('staff-limit', 3, [sum([servers, cooks]).atMost(12)], { label: 'No more than 12 staff' })
model.minimize('cost', servers.times(120).plus(cooks.times(150)))

model.toSpec() // a valid spec v1, or it throws InvalidSpecError
```

- `int(name, min, max)` and `bool(name)` make a variable.
- `plus`, `minus`, `times` and `sum` make a sum. `atMost`, `atLeast` and `equals` make a rule from a
  sum. `allDifferent([a, b, c])` gives each variable a different value.
- `hard(key, rules)` is a group that each plan keeps. `soft(key, priority, rules)` is a group that
  Truss can relax. The group with the lowest priority goes first.
- `minimize(name, sum)` and `maximize(name, sum)` add a stage. The stages run in the order of the
  calls.

The DSL has no reactive rules and no pipelines yet.

`examples/catering/src/catering.ts` in the repo is a model of real size.

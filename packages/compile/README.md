# @truss-ts/compile

Compiles a Truss spec into a CP-SAT model, a `CpModelProto`. It has one dependency,
`@truss-ts/spec`.

Status: the API can change until Truss 1.0.

```ts
import { compile, encode } from '@truss-ts/compile'

const { proto, groupLiterals } = compile(spec) // throws InvalidSpecError for a spec that is not valid
const bytes = encode(proto) // the protobuf bytes, for a CP-SAT solver
```

- Each soft group has one enforcement literal. `groupLiterals` has its variable index by group key.
  A hard group has no literal.
- The variables of the spec come first, in their order. Thus the value of a variable in a solution
  has the same index as the variable in the spec.
- One model is one stage. `scores` has the best score of each stage that is done. The model locks
  them, and its objective is the next stage.
- `hint` is the last plan, as values by variable name. The solver starts its search from it.
- `explain: true` makes the model of an explain solve: the literals are assumptions, and there is no
  objective.
- `allDifferent: 'pairwise'` writes one constraint for each pair, for cpsat-js. The default is
  `native`, for or-tools-wasm.

`encode` writes only the parts of `cp_model.proto` that the compiler uses. The tests read its bytes
with the official schema.

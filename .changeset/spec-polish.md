---
'@truss-ts/spec': patch
---

A spec with more than about 120,000 errors gives each error. Before, `validateSpec` threw a
`RangeError`. A long list of names, for example in `allDifferent`, takes much less time, and a
predicate can be deeper.

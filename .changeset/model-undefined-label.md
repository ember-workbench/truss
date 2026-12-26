---
'@truss-ts/model': patch
---

`int` and `bool` accept `{ label: undefined }`, as `hard` and `soft` do. Before, `toSpec` threw an
error for it.

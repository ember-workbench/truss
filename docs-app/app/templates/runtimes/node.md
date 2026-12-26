# Node

**Status: In progress.** `@truss-ts/solve-wasm` is built, and it also solves a spec on Node. It is
not released yet. The solve endpoint is not built yet.

With the endpoint, a server solves a spec and streams the solutions. The endpoint is `POST /truss/solve`.
`@truss-ts/solve-http` is the adapter for the browser.

All runtimes compile the same [JSON spec](../features/json-spec.md).

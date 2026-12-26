# Browser

**Status: In progress.** `@truss-ts/solve-wasm` is built, but it is not released yet.

In the browser, CP-SAT runs in WebAssembly. The default port is `or-tools-wasm`. It solves in a
worker, so a solve does not block the page. Each better solution streams to the page.

Threads need the COOP and COEP headers, and these headers can stop some third-party embeds. So
one thread is the default, and threads are an option.

All runtimes compile the same [JSON spec](../features/json-spec.md).

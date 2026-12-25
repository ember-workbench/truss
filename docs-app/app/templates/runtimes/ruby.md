# Ruby

**Status: Planned.** This runtime is not built yet.

In Ruby, the `truss-solver` gem compiles the spec on the `or-tools` gem. It also has the reactive
rules runner and a Rack solve endpoint, `POST /truss/solve`. The conformance fixtures keep the
Ruby plans equal to the TypeScript plans.

All runtimes compile the same [JSON spec](../features/json-spec.md).

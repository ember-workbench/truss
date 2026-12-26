# Ruby

**Status: In progress.** The validator, the compiler and the solver are built, but the gem is not
released yet. The rules runner and the Rack endpoint are not built yet.

In Ruby, the `truss-solver` gem compiles the spec on the `or-tools` gem, and solves it. When a spec
has no plan, the result names the soft groups that conflict. The gem gets the reactive rules runner
and a Rack solve endpoint, `POST /truss/solve`. The conformance fixtures keep the results of Ruby
and TypeScript equal.

All runtimes compile the same [JSON spec](../features/json-spec.md).

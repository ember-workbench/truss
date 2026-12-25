# Truss for Ruby

The Ruby runtime of [Truss](https://github.com/ember-workbench/truss). It validates a JSON spec and
compiles it into a model of the [`or-tools`](https://github.com/ankane/or-tools-ruby) gem.

The name of the gem is `truss-solver`, and its module is `Truss`. The gem is not on RubyGems yet.

```ruby
require "truss"

spec = JSON.parse(File.read("conformance/fixtures/two-groups-conflict.json"))["spec"]

Truss.validate(spec)  # => [], or a list of errors with a JSON pointer and a message
Truss.validate!(spec) # raises Truss::InvalidSpec for a spec that is not valid

result = Truss.solve(spec)
result.status   # => :infeasible
result.conflict # => ["min-servers", "staff-limit"]
```

- `Truss.validate` gives the same pointers and messages as `validateSpec` of `@truss-ts/spec`.
- `Truss.compile` gives the model of one stage. Each soft group has one enforcement literal, in
  `group_literals`. A hard group has no literal.
- `Truss.solve` solves each stage on one worker. If the spec is infeasible, it solves again with
  the group literals as assumptions, and names the soft groups that conflict. An empty `conflict`
  says that only hard groups conflict.

## Tests

```sh
cd ruby/truss
bundle install
bundle exec rspec
bundle exec ruby conformance/run.rb
```

The examples read the shared files in `packages/spec/tests/examples/` and `conformance/fixtures/`.
`Gemfile.lock` pins or-tools 0.18.2 (PRD DEC-6).

`conformance/run.rb` solves each conformance fixture. It names each fixture with a different
result, and it fails when the version of the gem or of OR-Tools is not the pinned one. The `ruby`
step of `pnpm gate` runs RSpec and this runner.

`lib/truss/spec-v1.schema.json` is a copy. After a change to the schema, copy it again from
`packages/spec/src/`. The unit tests of `packages/spec` compare the two files.

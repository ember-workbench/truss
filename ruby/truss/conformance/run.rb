# frozen_string_literal: true

# Runs the conformance fixtures on Ruby. The exit code is 1 when a fixture is different.
#   bundle exec ruby conformance/run.rb
$LOAD_PATH.unshift File.expand_path("../lib", __dir__)
require_relative "runner"

exit(Conformance::Runner.new.run)

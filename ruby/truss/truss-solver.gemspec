# frozen_string_literal: true

require_relative "lib/truss/version"

Gem::Specification.new do |gem|
  gem.name = "truss-solver"
  gem.version = Truss::VERSION
  gem.summary = "The Ruby runtime of Truss: validates a JSON spec and compiles it for OR-Tools CP-SAT."
  gem.authors = ["Joe Gaudet"]
  gem.email = ["joe@joegaudet.com"]
  gem.homepage = "https://joegaudet.com/truss/"
  gem.license = "MIT"
  gem.required_ruby_version = ">= 3.2"
  gem.files = Dir["lib/**/*", "README.md"]
  gem.metadata = {
    "source_code_uri" => "https://github.com/ember-workbench/truss/tree/main/ruby/truss",
    "rubygems_mfa_required" => "true"
  }

  # PRD DEC-6: host apps use 0.18.2 or later. Gemfile.lock pins 0.18.2 for the tests.
  gem.add_dependency "or-tools", ">= 0.18.2", "< 1"
end

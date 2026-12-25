# frozen_string_literal: true

require "json"
require "or-tools"
require_relative "truss/version"
require_relative "truss/schema_check"
require_relative "truss/expression_check"
require_relative "truss/validator"
require_relative "truss/compiler"
require_relative "truss/solver"

# The Ruby runtime of Truss. A spec is a Hash with string keys, as JSON.parse gives it.
module Truss
  module_function

  # All the errors of a spec, or an empty list for a valid spec.
  def validate(spec)
    Validator.new(spec).errors
  end

  # Gives the spec back, or raises InvalidSpec.
  def validate!(spec)
    errors = validate(spec)
    raise InvalidSpec, errors unless errors.empty?

    spec
  end

  # Compiles one stage of a spec into a model of the or-tools gem. See Compiler.
  def compile(spec, **options)
    Compiler.new(validate!(spec)).compile(**options)
  end

  # Solves each stage of a spec, and explains an infeasible spec. See Solver.
  def solve(spec)
    Solver.new(validate!(spec)).solve
  end
end

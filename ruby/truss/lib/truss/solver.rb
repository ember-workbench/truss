# frozen_string_literal: true

module Truss
  # Solves a valid spec on one worker: each stage in order, and an explain solve when the spec is
  # infeasible.
  class Solver
    # `status` is the status of the last solve: :optimal, :feasible, :infeasible or :unknown.
    # `scores` has the score of each stage that has a plan. `values` is the last plan by variable
    # name, or nil. `conflict` has the soft groups of the conflict set in alphabetical order. It is
    # nil when the spec is not infeasible, and empty when only hard groups conflict. The name
    # `values` is the public API, so it hides Struct#values.
    Result = Struct.new(:status, :scores, :values, :conflict, keyword_init: true) # rubocop:disable Lint/StructNewOverride

    def initialize(spec)
      @spec = spec
      @compiler = Compiler.new(spec)
    end

    def solve
      result = Result.new(status: :unknown, scores: [])
      stages = @spec["objectives"]
      [stages.size, 1].max.times do |i|
        compiled = @compiler.compile(scores: result.scores, hint: result.values)
        solver, result.status = run(compiled)
        break unless %i[optimal feasible].include?(result.status)

        result.values = compiled.variables.transform_values { |variable| solver.value(variable) }
        result.scores << score(stages[i], result.values) if stages[i]
      end
      result.conflict = explain if result.status == :infeasible
      result
    end

    private

    # Solves again with the group literals as assumptions and no objective (PRD FR-8).
    def explain
      compiled = @compiler.compile(explain: true)
      solver, status = run(compiled)
      raise "The explain solve gave #{status}, not infeasible" unless status == :infeasible

      keys = compiled.group_literals.to_h { |key, literal| [literal.index, key] }
      solver.sufficient_assumptions_for_infeasibility.map { |index| keys.fetch(index) }.sort
    end

    def run(compiled)
      solver = ORTools::CpSolver.new
      solver.parameters.num_workers = 1
      status = solver.solve(compiled.model)
      raise "OR-Tools refused the model (model_invalid)" if status == :model_invalid

      [solver, status]
    end

    # From the plan, not from the objective value of the solver, because that value is a float.
    def score(stage, values)
      stage["terms"].sum { |term| term["coeff"].to_i * values.fetch(term["var"]) }
    end
  end
end

# frozen_string_literal: true

require "or-tools"

# Spike FW-1 (PRD WI-1): compiles a spike fixture (spikes/fixtures/README.md) with the
# or-tools gem, and solves it on one worker. Each group gets one Boolean literal. The literal
# is the enforcement literal of each constraint of the group, and an assumption.
module FW1
  BIG = 2**62

  Compiled = Struct.new(:model, :vars, :groups, :enforced_constraints, keyword_init: true) do
    def proto_text
      model.to_s
    end
  end

  Run = Struct.new(
    :status, :scores, :objectives, :assumptions, :callback_solutions, :callback_objectives,
    keyword_init: true
  )

  # Counts the solutions and records the objective of each one.
  class Recorder < ORTools::CpSolverSolutionCallback
    attr_reader :objectives

    def initialize
      super
      @objectives = []
    end

    def on_solution_callback
      @objectives << objective_value
    end
  end

  module_function

  def expression(compiled, terms)
    terms.map { |name, coefficient| compiled.vars.fetch(name) * coefficient }.reduce(:+)
  end

  # The model of one stage. `fixed` holds the best score of each earlier stage.
  def compile(fixture, stage: 0, fixed: [], assumptions: true, objective: true)
    model = ORTools::CpModel.new
    vars = fixture["vars"].to_h { |v| [v["name"], model.new_int_var(v["min"], v["max"], v["name"])] }
    groups = fixture["groups"].to_h { |g| [g, model.new_bool_var("group:#{g}")] }
    compiled = Compiled.new(model: model, vars: vars, groups: groups, enforced_constraints: 0)
    fixture["constraints"].each do |item|
      constraint =
        if item["linear"]
          linear = item["linear"]
          expr = expression(compiled, linear["terms"])
          rhs = linear["rhs"]
          lower, upper = { "<=" => [-BIG, rhs], ">=" => [rhs, BIG], "==" => [rhs, rhs] }
                         .fetch(linear["op"])
          model.add_linear_constraint(expr, lower, upper)
        else
          model.add_all_different(item["allDifferent"].map { |name| vars.fetch(name) })
        end
      next unless item["group"]

      constraint.only_enforce_if(groups.fetch(item["group"]))
      compiled.enforced_constraints += 1
    end
    fixed.each_with_index do |score, i|
      model.add(expression(compiled, fixture["objectives"][i]["terms"]) == score)
    end
    stage_objective = fixture["objectives"][stage]
    if objective && stage_objective
      expr = expression(compiled, stage_objective["terms"])
      stage_objective["sense"] == "maximize" ? model.maximize(expr) : model.minimize(expr)
    end
    (fixture["hint"] || {}).each { |name, value| model.add_hint(vars.fetch(name), value) }
    model.add_assumptions(groups.values) if assumptions
    compiled
  end

  def solver(**parameters)
    solver = ORTools::CpSolver.new
    solver.parameters.num_workers = 1
    parameters.each { |name, value| solver.parameters.send("#{name}=", value) }
    solver
  end

  # Solves each stage in order. The result is the last status and the score of each stage.
  def solve(fixture, callback: false)
    scores = []
    objectives = []
    recorded = []
    status = :unknown
    stages = [fixture["objectives"].size, 1].max
    stages.times do |stage|
      compiled = compile(fixture, stage: stage, fixed: scores)
      cp = solver
      recorder = Recorder.new if callback
      status = cp.solve(compiled.model, recorder)
      recorded.concat(recorder.objectives) if recorder
      break unless %i[optimal feasible].include?(status)

      next unless fixture["objectives"][stage]

      objectives << cp.objective_value
      scores << cp.objective_value.round
      recorded << :stage_end if callback && stage < stages - 1
    end
    last_stage = recorded.slice_after(:stage_end).to_a.last || []
    Run.new(
      status: status, scores: scores, objectives: objectives,
      assumptions: fixture["groups"].size,
      callback_solutions: recorded.count { |o| o != :stage_end },
      callback_objectives: last_stage - [:stage_end]
    )
  end

  # Solves with no assumptions and each group literal fixed to false.
  def solve_with_groups_off(fixture)
    compiled = compile(fixture, assumptions: false, objective: false)
    # `==` of a literal makes a constraint, so it is not a comparison with a number.
    compiled.groups.each_value { |literal| compiled.model.add(literal == 0) } # rubocop:disable Style/NumericPredicate
    solver.solve(compiled.model)
  end

  # The conflict set of an infeasible fixture, as sorted group names.
  def conflict_set(fixture)
    compiled = compile(fixture, objective: false)
    cp = solver
    status = cp.solve(compiled.model)
    raise "#{fixture["name"]}: expected infeasible, got #{status}" unless status == :infeasible

    by_index = compiled.groups.to_h { |name, literal| [literal.index, name] }
    cp.sufficient_assumptions_for_infeasibility.map { |index| by_index.fetch(index) }.sort
  end

  # Solves stage 0 with each hinted variable fixed to its hint, and returns those values.
  def solve_fixed_to_hint(fixture)
    compiled = compile(fixture, objective: false)
    cp = solver(fix_variables_to_their_hinted_value: true)
    status = cp.solve(compiled.model)
    raise "#{fixture["name"]}: the hint is not feasible (#{status})" unless %i[optimal feasible].include?(status)

    fixture["hint"].keys.to_h { |name| [name, cp.value(compiled.vars.fetch(name))] }
  end
end

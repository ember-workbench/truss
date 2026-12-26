# frozen_string_literal: true

module Truss
  # Compiles a valid spec into a model of the or-tools gem. Each soft group gets one Boolean
  # literal, which enforces each constraint of the group. A hard group gets no literal.
  class Compiler
    # `variables` has the model variable of each spec variable by name. `group_literals` has the
    # literal of each soft group by key.
    Compiled = Struct.new(:model, :variables, :group_literals, keyword_init: true)

    # Above the sum of each valid constraint, and inside the 64-bit limits of CP-SAT.
    LIMIT = 2**62

    def initialize(spec)
      @spec = spec
    end

    # `scores` has the best score of each stage that is done: the model locks them, and its
    # objective is the next stage. `hint` is the last plan: values by variable name.
    #
    # With `explain`, the group literals are assumptions and the model has no objective, as an
    # explain solve needs (PRD FR-8). Without it, each group is on.
    def compile(scores: [], hint: nil, explain: false)
      stages = @spec["objectives"].size
      raise ArgumentError, "compile: #{scores.size} scores for #{stages} stages" if scores.size > stages

      compiled = declare(ORTools::CpModel.new)
      add_groups(compiled)
      if explain
        literals = compiled.group_literals.values
        compiled.model.add_assumptions(literals) unless literals.empty?
      else
        compiled.group_literals.each_value { |literal| compiled.model.add(literal == 1) }
        add_objective(compiled, scores)
      end
      add_hint(compiled, hint) if hint
      compiled
    end

    private

    # The variables of the spec come first, in their order, and then the literals.
    def declare(model)
      variables = @spec["variables"].to_h do |variable|
        name = variable["name"]
        [name, model.new_int_var(variable["min"].to_i, variable["max"].to_i, name)]
      end
      soft = @spec["groups"].reject { |group| group["hard"] }
      literals = soft.to_h { |group| [group["key"], model.new_bool_var("group:#{group['key']}")] }
      Compiled.new(model: model, variables: variables, group_literals: literals)
    end

    def add_groups(compiled)
      @spec["groups"].each do |group|
        literal = compiled.group_literals[group["key"]]
        group["constraints"].each do |item|
          constraint = add_constraint(compiled, item)
          constraint.only_enforce_if(literal) if literal
        end
      end
    end

    def add_hint(compiled, hint)
      hint.each { |name, value| compiled.model.add_hint(hinted(compiled.variables, name), value) }
    end

    def hinted(variables, name)
      variables.fetch(name) do
        shown = name.is_a?(String) ? name : name.inspect
        message = "compile: the hint names #{shown}, which is not a variable"
        raise KeyError.new(message, receiver: variables, key: name)
      end
    end

    # The gem accepts the native all_diff form with an enforcement literal (PRD DEC-3).
    def add_constraint(compiled, item)
      if item.key?("allDifferent")
        return compiled.model.add_all_different(item["allDifferent"].map { |name| compiled.variables.fetch(name) })
      end

      linear = item["linear"]
      add_linear(compiled, linear["terms"], linear["op"], linear["rhs"].to_i)
    end

    def add_linear(compiled, terms, operator, rhs)
      lower = operator == "<=" ? -LIMIT : rhs
      upper = operator == ">=" ? LIMIT : rhs
      compiled.model.add_linear_constraint(sum(compiled, terms), lower, upper)
    end

    def add_objective(compiled, scores)
      stages = @spec["objectives"]
      # A stage that is done can get better, but not worse (PRD FR-10).
      stages.zip(scores).first(scores.size).each do |stage, score|
        add_linear(compiled, stage["terms"], stage["sense"] == "minimize" ? "<=" : ">=", score)
      end
      stage = stages[scores.size]
      return unless stage

      expression = sum(compiled, stage["terms"])
      stage["sense"] == "minimize" ? compiled.model.minimize(expression) : compiled.model.maximize(expression)
    end

    def sum(compiled, terms)
      terms.map { |term| compiled.variables.fetch(term["var"]) * term["coeff"].to_i }.reduce(:+)
    end
  end
end

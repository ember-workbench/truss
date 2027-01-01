# frozen_string_literal: true

RSpec.describe "Truss.compile" do
  it "runs on the pinned or-tools gem 0.18.2 (PRD DEC-6)" do
    expect(ORTools::VERSION).to eq("0.18.2")
  end

  Shared.fixtures.each do |fixture|
    describe fixture["name"] do
      let(:spec) { fixture["spec"] }
      let(:soft) { spec["groups"].reject { |group| group["hard"] } }

      it "has one literal for each soft group, and none for a hard group" do
        expect(Truss.compile(spec).group_literals.keys).to eq(soft.map { |group| group["key"] })
      end

      it "enforces each constraint of a soft group with the literal of its group" do
        compiled = Truss.compile(spec)
        expected = soft.flat_map do |group|
          [compiled.group_literals.fetch(group["key"]).index] * group["constraints"].size
        end
        text = compiled.model.to_s
        expect(text.scan(/enforcement_literal: (\d+)/).flatten.map(&:to_i)).to match_array(expected)
      end
    end
  end

  it "writes the native all_diff form (PRD DEC-3)" do
    %w[distinct-tables distinct-shelves].each do |name|
      expect(Truss.compile(Shared.fixture(name)["spec"]).model.to_s.scan("all_diff").size).to eq(1)
    end
  end

  it "refuses a spec that is not valid, before it builds a model" do
    expect { Truss.compile(Shared.invalid.first["spec"]) }.to raise_error(Truss::InvalidSpec)
  end

  it "locks the score of each earlier stage, and gives the last plan as a hint (PRD FR-10)" do
    spec = Shared.fixture("distinct-shelves")["spec"]
    first = Truss.compile(spec).model.to_s
    second = Truss.compile(spec, scores: [-3], hint: { "a" => 0, "b" => -2, "c" => -1 }).model.to_s
    expect(first).not_to include("solution_hint")
    expect(second).to include("solution_hint")
    expect(second.scan("linear {").size).to eq(first.scan("linear {").size + 1)
  end

  it "assumes each soft group and has no objective for an explain solve (PRD FR-8)" do
    model = Truss.compile(Shared.fixture("infeasible-hard-and-soft")["spec"], explain: true).model.to_s
    expect(model).to include("assumptions")
    expect(model).not_to include("objective {")
    expect(Truss.compile(Shared.fixture("knapsack")["spec"]).model.to_s).to include("objective {")
  end

  # The same text as @truss-ts/compile.
  it "refuses more scores than the spec has stages" do
    spec = Shared.fixture("stage-lock")["spec"]
    stages = spec["objectives"].size
    scores = [0] * (stages + 1)
    message = "compile: #{stages + 1} scores for #{stages} stages"
    expect { Truss.compile(spec, scores: scores) }.to raise_error(ArgumentError, message)
    expect { Truss.compile(spec, scores: scores, explain: true) }.to raise_error(ArgumentError, message)
  end

  # The same text as @truss-ts/compile.
  it "refuses a hint that names a variable that does not exist" do
    spec = Shared.fixture("distinct-shelves")["spec"]
    expect { Truss.compile(spec, hint: { "a" => 0, "z" => 1 }) }
      .to raise_error(KeyError, "compile: the hint names z, which is not a variable")
  end

  it "shows that a name of the hint is a symbol" do
    spec = Shared.fixture("distinct-shelves")["spec"]
    expect { Truss.compile(spec, hint: { a: 0 }) }
      .to raise_error(KeyError, "compile: the hint names :a, which is not a variable")
  end

  it "accepts the form 6.0 for each integer of a spec" do
    fixture = Shared.fixture("knapsack")
    floats = lambda do |value|
      case value
      when Hash then value.transform_values(&floats)
      when Array then value.map(&floats)
      when Integer then value.to_f
      else value
      end
    end
    scores = Truss.solve(floats.call(fixture["spec"])).scores
    expect(scores).to eq(fixture["expect"]["scores"])
    expect(scores.map(&:class).uniq).to eq([Integer])
  end

  it "gives the literal of a group the name of the group" do
    model = Truss.compile(Shared.fixture("two-groups-conflict")["spec"]).model.to_s
    expect(model).to include('"group:min-servers"', '"group:staff-limit"')
  end

  it "accepts a whole number that has the form 6.0" do
    spec = Shared.fixture("two-groups-conflict")["spec"]
    spec["groups"][0]["constraints"][0]["linear"]["rhs"] = 9.0
    expect(Truss.solve(spec).scores).to eq([(8 * 120) + 150])
  end
end

RSpec.describe "Truss.solve" do
  # A small spec: `a` and `b` are from 0 to `max`. Each objective is a name, a sense and coefficients.
  def small(objectives, max: 3, rhs: 4)
    terms = ->(coeffs) { coeffs.map { |name, coeff| { "var" => name, "coeff" => coeff } } }
    constraint = { "linear" => { "terms" => terms.call([["a", 1], ["b", 1]]), "op" => "<=", "rhs" => rhs } }
    {
      "version" => 1,
      "variables" => %w[a b].map { |name| { "name" => name, "min" => 0, "max" => max } },
      "groups" => [{ "key" => "g", "priority" => 1, "hard" => true, "constraints" => [constraint] }],
      "objectives" => objectives.map { |name, sense, coeffs| { "name" => name, "sense" => sense, "terms" => terms.call(coeffs) } }
    }
  end

  Shared.fixtures.each do |fixture|
    it "gives the expected result: #{fixture["name"]}" do
      expected = fixture["expect"]
      result = Truss.solve(fixture["spec"])
      expect(result.status).to eq(expected["status"].downcase.to_sym)
      if expected["status"] == "OPTIMAL"
        expect(result.scores).to eq(expected["scores"])
        expect(result.values.keys).to eq(fixture["spec"]["variables"].map { |v| v["name"] })
        expect(result.conflict).to be_nil
      else
        expect(expected["conflicts"]).to include(result.conflict)
        expect(result.values).to be_nil
      end
    end
  end

  it "keeps the score of a maximize stage and of a minimize stage (PRD FR-10)" do
    up = small([["most a", "maximize", [["a", 1]]], ["least", "minimize", [["a", 1], ["b", 1]]]])
    expect(Truss.solve(up).scores).to eq([3, 3])
    down = small([["least a", "minimize", [["a", 1]]], ["most", "maximize", [["a", 1], ["b", 1]]]])
    expect(Truss.solve(down).scores).to eq([0, 3])
  end

  it "adds the coefficients of a variable that a sum has two times" do
    twice = [["a", 2], ["b", 1], ["a", 1]]
    result = Truss.solve(small([["most", "maximize", twice], ["least b", "minimize", [["b", 1], ["b", 1]]]]))
    expect(result.scores).to eq([10, 2])
    expect(result.values).to eq({ "a" => 3, "b" => 1 })
  end

  it "raises an error for a sum that is more than 64 bits" do
    big = (2**53) - 1
    spec = small([["most", "maximize", [["a", big], ["b", big]]]], max: big, rhs: big)
    expect { Truss.solve(spec) }.to raise_error(RuntimeError, "OR-Tools refused the model (model_invalid)")
  end

  it "gives an empty conflict set for a spec that has only hard groups" do
    result = Truss.solve(small([], rhs: -1))
    expect([result.status, result.scores, result.conflict]).to eq([:infeasible, [], []])
  end

  it "names the two groups of two-groups-conflict (PRD FR-3)" do
    result = Truss.solve(Shared.fixture("two-groups-conflict")["spec"])
    expect(result.status).to eq(:infeasible)
    expect(result.conflict).to eq(%w[min-servers staff-limit])
  end
end

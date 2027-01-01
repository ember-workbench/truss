# frozen_string_literal: true

RSpec.describe "Truss.validate" do
  Shared.valid.each do |example|
    it "accepts: #{example["name"]}" do
      expect(Truss.validate(example["spec"])).to eq([])
    end
  end

  # The same pointers and messages, in the same order, as the TypeScript validator (PRD FR-1).
  Shared.invalid.each do |example|
    it "refuses: #{example["name"]}" do
      errors = Truss.validate(example["spec"]).map { |error| error.to_h.transform_keys(&:to_s) }
      expect(errors).to eq(example["errors"])
    end
  end

  it "has the schema of @truss-ts/spec" do
    source = File.read(File.join(Shared::ROOT, "packages/spec/src/spec-v1.schema.json"))
    expect(File.read(Truss::SCHEMA_FILE)).to eq(source)
  end

  # An error can have a text of the schema as its message.
  it "keeps its schema when a caller changes the text of an error" do
    spec = Shared.invalid.find { |example| example["errors"].first["message"].include?("whole-number") }["spec"]
    expect { Truss.validate(spec).first.message << "!" }.to raise_error(FrozenError)
    expect(Truss.validate(spec).first.message).not_to include("!")
  end

  it "writes the JSON that TypeScript writes, key for key" do
    written = File.read(File.join(Shared::EXAMPLES, "written-by-ts.txt")).chomp
    expect(JSON.generate(JSON.parse(written))).to eq(written)
  end

  it "names a value that is not a spec" do
    expect(Truss.validate([]).map(&:to_s)).to eq(["the spec must be an object"])
  end

  it "accepts a variable with one value, and a rule with a cron or an event" do
    spec = Shared.valid.first["spec"].merge("variables" => [{ "name" => "a", "min" => 1, "max" => 1 }],
                                            "groups" => [], "objectives" => [])
    rule = { "key" => "r", "events" => [], "recordType" => "t", "scopes" => [], "inputs" => [],
             "predicate" => { "ast" => { "kind" => "lit", "value" => true } }, "actions" => [{ "name" => "n" }],
             "oncePerRecord" => true }
    rules = [{ "cron" => "0 9 * * 1" }, { "events" => ["e"] }, {}].map { |change| [rule.merge(change)] }
    expect(rules.map { |list| Truss.validate(spec.merge("rules" => list)).map(&:to_s) })
      .to eq([[], [], ['/rules/0 has no event and no "cron", so it never fires']])
  end

  it "names a step that a pipeline has two times" do
    step = { "key" => "s", "variants" => [{ "key" => "v", "measures" => {} }] }
    pipeline = { "key" => "p", "steps" => [step, step], "edges" => [], "budgets" => [], "objectives" => [] }
    spec = Shared.valid.first["spec"].merge("pipelines" => [pipeline])
    expect(Truss.validate(spec).map(&:to_s)).to eq(['/pipelines/0/steps/1/key is not unique: "s"'])
  end

  # A host app often runs in a Thread, and the stack of a Thread is small. JSON.parse stops at 100
  # levels, but JSON.load and Ruby code do not.
  it "accepts a deep predicate in a Thread" do
    wrap = { 450 => ->(ast) { { "kind" => "not", "item" => ast } }, 240 => ->(ast) { { "kind" => "and", "items" => [ast] } } }
    errors = wrap.map do |levels, step|
      ast = levels.times.reduce({ "kind" => "lit", "value" => true }) { |inner, _| step.call(inner) }
      rule = { "key" => "r", "events" => ["e"], "recordType" => "t", "scopes" => [], "inputs" => [],
               "predicate" => { "ast" => ast }, "actions" => [{ "name" => "n" }], "oncePerRecord" => true }
      spec = Shared.valid.first["spec"].merge("rules" => [rule])
      Thread.new { Truss.validate(spec) }.value
    end
    expect(errors).to eq([[], []])
  end

  # JavaScript sorts text by its UTF-16 code units: U+1F600 comes before U+FFFD.
  it "gives the unknown properties in the order of the TypeScript validator" do
    spec = Shared.valid.first["spec"].merge("\u{FFFD}" => 1, "\u{1F600}" => 1, "b" => 1, "a" => 1)
    expect(Truss.validate(spec).map(&:pointer)).to eq(["/a", "/b", "/\u{1F600}", "/\u{FFFD}"])
  end

  # JSON.parse gives these three bytes for the text "\udc00", which is one code unit in JavaScript.
  it "gives a low surrogate that stands alone its place between U+1F600 and U+E000" do
    keys = ["\u{E000}", "\xED\xB0\x80", "\u{1F600}", "\u{D7FF}"]
    spec = Shared.valid.first["spec"].merge(keys.to_h { |key| [key, 1] })
    expect(Truss.validate(spec).map(&:pointer)).to eq(keys.reverse.map { |key| "/#{key}" })
  end

  it "gives errors, and does not raise, for a spec with symbol keys and string keys" do
    spec = Shared.valid.first["spec"].merge(rules: [], "extra" => 1)
    expect(Truss.validate(spec).map(&:to_s))
      .to eq(["/extra is not a known property", "/rules is not a known property"])
  end

  # JSON.parse accepts text that is not valid UTF-8. TypeScript reads U+FFFD in its place.
  it "gives errors, and does not raise, for text that is not valid UTF-8" do
    spec = Shared.valid.find { |example| example["spec"].fetch("rules", []).any? { |rule| rule["inputs"].any? } }["spec"]
    spec["rules"].find { |rule| rule["inputs"].any? }["inputs"][0]["name"] = "\xff"
    expect(Truss.validate(spec).map(&:message)).to eq(["does not have the correct form"])

    spec = Shared.valid.first["spec"]
    spec["variables"] = [{ "name" => "\xff", "min" => 0, "max" => 1 }] * 2
    spec["objectives"] = [{ "name" => "o", "sense" => "minimize", "terms" => [{ "var" => "\xfe", "coeff" => 1 }] }]
    expect(Truss.validate(spec).map(&:message))
      .to include(%(is not unique: "\u{FFFD}"), %(names a variable that does not exist: "\u{FFFD}"))
  end

  it "refuses numbers that JSON cannot hold" do
    spec = Shared.valid.last["spec"]
    spec["variables"][0]["max"] = Float::INFINITY
    expect(Truss.validate(spec).map(&:to_s)).to eq(["/variables/0/max must be an integer"])
  end
end

RSpec.describe "Truss.validate!" do
  it "raises all the errors, with their pointers in the message" do
    example = Shared.invalid.first
    expect { Truss.validate!(example["spec"]) }.to raise_error(Truss::InvalidSpec) do |error|
      expect(error.errors.map(&:pointer)).to eq(["/groups/0"])
      expect(error.message).to eq("The spec is not valid:\n- /groups/0 has no \"priority\"")
    end
  end

  it "gives the spec back when it is valid" do
    spec = Shared.valid.last["spec"]
    expect(Truss.validate!(spec)).to be(spec)
  end
end

# Each keyword, with a small schema. The examples of packages/spec do not have each of these errors.
RSpec.describe Truss::SchemaCheck do
  def messages(schema, value)
    described_class.new(schema).errors(value).map(&:to_s)
  end

  it "names the types that a value can have" do
    expect(messages({ "type" => "array" }, "x")).to eq(["the spec must be a list"])
    expect(messages({ "type" => %w[object boolean number] }, "x"))
      .to eq(["the spec must be an object, a boolean or a number"])
  end

  it "accepts a whole number with the form 6.0 as an integer, and no other Float" do
    values = [6, 6.0, -6.0, 6.5, Float::NAN, Float::INFINITY]
    accepted = values.select { |value| messages({ "type" => "integer" }, value).empty? }
    expect(accepted).to eq([6, 6.0, -6.0])
    expect(messages({ "type" => "number" }, 6.5)).to eq([])
    expect(messages({ "type" => "number" }, Float::INFINITY)).to eq(["the spec must be a number"])
  end

  it "checks the limits of a number, of a text, of a list and of an object" do
    number = { "minimum" => 2, "maximum" => 3 }
    expect((1..4).map { |value| messages(number, value) })
      .to eq([["the spec must be 2 or more"], [], [], ["the spec must be 3 or less"]])
    expect(messages({ "minLength" => 1 }, "")).to eq(["the spec must not be empty"])
    expect(messages({ "minItems" => 2 }, [1])).to eq(["the spec must have 2 or more items"])
    expect(messages({ "minProperties" => 1 }, {})).to eq(["the spec must have 1 or more properties"])
    expect(messages({ "maxProperties" => 1 }, { "a" => 1, "b" => 1 }))
      .to eq(["the spec must have 1 or fewer properties"])
    expect(["", [], {}].map { |value| messages({}, value) }).to eq([[], [], []])
  end

  it "checks const, enum and pattern" do
    expect(messages({ "const" => "a" }, "a")).to eq([])
    expect(messages({ "const" => "a" }, "b")).to eq(['the spec must be "a"'])
    refused = { "enum" => ["a", 1], "x-refused" => { "b" => "is out of v1" } }
    expect(["a", 1, "b", "c"].map { |value| messages(refused, value) })
      .to eq([[], [], ["the spec is out of v1"], ['the spec must be one of: "a", 1']])
    expect(%W[a a\n b\na].map { |value| messages({ "pattern" => "^a$" }, value) })
      .to eq([[], ["the spec does not have the correct form"], ["the spec does not have the correct form"]])
  end

  it "gives the errors of a value, then of allOf, then of `then`" do
    schema = {
      "$defs" => { "short" => { "$ref" => "#/$defs/one" }, "one" => { "maximum" => 1 } },
      "minimum" => 9,
      "allOf" => [{ "$ref" => "#/$defs/short" }, { "maximum" => 2 }],
      "if" => { "minimum" => 3 },
      "then" => { "maximum" => 0 }
    }
    expect(messages(schema, 3))
      .to eq(["9 or more", "1 or less", "2 or less", "0 or less"].map { |text| "the spec must be #{text}" })
    expect(messages(schema, 2)).to eq(["9 or more", "1 or less"].map { |text| "the spec must be #{text}" })
    expect([{ "if" => {} }, { "then" => { "maximum" => 0 } }].map { |alone| messages(alone, 3) }).to eq([[], []])
  end

  it "gives the errors of each item, and of the known properties before the other ones" do
    list = { "items" => { "type" => "string" }, "uniqueItems" => true }
    expect(messages(list, ["a", 1, "a"])).to eq(["/1 must be a string", "/2 is in the list two times"])
    object = { "required" => %w[z y], "properties" => { "y" => { "const" => 1 }, "a/~" => { "const" => 1 } } }
    value = { "b" => 1, "a/~" => 2, "a" => 1, "y" => 2 }
    known = ['the spec has no "z"', "/y must be 1", "/a~1~0 must be 1"]
    expect(messages(object, value)).to eq(known)
    expect(messages(object.merge("additionalProperties" => false), value))
      .to eq(known + ["/a is not a known property", "/b is not a known property"])
    expect(messages(object.merge("additionalProperties" => { "const" => 3 }), value))
      .to eq(known + ["/a must be 3", "/b must be 3"])
  end
end

RSpec.describe Truss::ExpressionCheck do
  def lit(value) = { "kind" => "lit", "value" => value }

  def messages(ast)
    described_class.new({ "n" => "number", "s" => "string" }).errors(ast, "").map(&:to_s)
  end

  it "gives the pointer of each part with a wrong type" do
    missing = { "kind" => "var", "name" => "x" }
    unknown = 'names an input that the rule does not declare: "x". A missing input is out of spec v1'
    expect(messages({ "kind" => "not", "item" => lit(1) })).to eq(["/item must give a boolean, not a number"])
    expect(messages({ "kind" => "arith", "op" => "+", "left" => lit("a"), "right" => lit(true) }))
      .to eq(["/left must give a number, not a string", "/right must give a number, not a boolean",
              "the spec must give a boolean, not a number"])
    expect(messages({ "kind" => "cmp", "op" => "<", "left" => lit(1), "right" => missing })).to eq(["/right/name #{unknown}"])
    expect(messages({ "kind" => "in", "item" => missing, "list" => [lit(1)] })).to eq(["/item/name #{unknown}"])
    expect(messages({ "kind" => "in", "item" => lit("a"), "list" => [lit("b"), lit(1)] }))
      .to eq(["/list/1 must give a string, not a number"])
    expect(messages({ "kind" => "cond", "test" => lit(1), "then" => missing, "else" => lit(1) }))
      .to eq(["/test must give a boolean, not a number", "/then/name #{unknown}"])
    expect(messages({ "kind" => "cond", "test" => lit(true), "then" => lit(true), "else" => lit(1) }))
      .to eq(["/else must give a boolean, not a number"])
  end

  it "compares two values of one type, and only numbers have an order" do
    results = %w[== != < >=].to_h do |op|
      [op, messages({ "kind" => "cmp", "op" => op, "left" => { "kind" => "var", "name" => "s" }, "right" => lit("a") })]
    end
    order = 'the spec compares the order of strings, which is out of spec v1. Use ==, != or "in"'
    expect(results).to eq({ "==" => [], "!=" => [], "<" => [order], ">=" => [order] })
    expect(messages({ "kind" => "cmp", "op" => "!=", "left" => lit(1), "right" => lit("a") }))
      .to eq(["/right must give a number, not a string"])
    expect(messages({ "kind" => "cmp", "op" => "<", "left" => lit(true), "right" => lit(false) }))
      .to eq(["/left must give a number, not a boolean", "/right must give a number, not a boolean"])
  end

  it "gives only the errors of the predicate that it gets" do
    check = described_class.new({ "guests" => "number" })
    first = check.errors({ "kind" => "var", "name" => "guests" }, "/a")
    second = check.errors({ "kind" => "lit", "value" => "x" }, "/b")
    expect(first.map(&:to_s)).to eq(["/a must give a boolean, not a number"])
    expect(second.map(&:to_s)).to eq(["/b must give a boolean, not a string"])
  end
end

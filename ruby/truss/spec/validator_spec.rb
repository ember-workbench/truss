# frozen_string_literal: true

RSpec.describe "Truss.validate" do
  Shared.valid.each do |example|
    it "accepts: #{example['name']}" do
      expect(Truss.validate(example["spec"])).to eq([])
    end
  end

  # The same pointers and messages, in the same order, as the TypeScript validator (PRD FR-1).
  Shared.invalid.each do |example|
    it "refuses: #{example['name']}" do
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

  # JavaScript sorts text by its UTF-16 code units: U+1F600 comes before U+FFFD.
  it "gives the unknown properties in the order of the TypeScript validator" do
    spec = Shared.valid.first["spec"].merge("\u{FFFD}" => 1, "\u{1F600}" => 1, "b" => 1, "a" => 1)
    expect(Truss.validate(spec).map(&:pointer)).to eq(["/a", "/b", "/\u{1F600}", "/\u{FFFD}"])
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
      expect(error.message).to include('/groups/0 has no "priority"')
    end
  end

  it "gives the spec back when it is valid" do
    spec = Shared.valid.last["spec"]
    expect(Truss.validate!(spec)).to be(spec)
  end
end

RSpec.describe Truss::ExpressionCheck do
  it "gives only the errors of the predicate that it gets" do
    check = described_class.new({ "guests" => "number" })
    first = check.errors({ "kind" => "var", "name" => "guests" }, "/a")
    second = check.errors({ "kind" => "lit", "value" => "x" }, "/b")
    expect(first.map(&:to_s)).to eq(["/a must give a boolean, not a number"])
    expect(second.map(&:to_s)).to eq(["/b must give a boolean, not a string"])
  end
end

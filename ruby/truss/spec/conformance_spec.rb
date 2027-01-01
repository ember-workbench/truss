# frozen_string_literal: true

require "stringio"
require "tmpdir"
require_relative "../conformance/runner"

# The conformance runner of CI (PRD WI-8, FR-2 and NFR-2).
RSpec.describe Conformance::Runner do
  # Runs the runner on the fixtures `list`, and gives its result and its output.
  def run(list, **options)
    Dir.mktmpdir do |dir|
      list.each { |fixture| File.write(File.join(dir, "#{fixture["name"]}.json"), JSON.generate(fixture)) }
      out = StringIO.new
      [described_class.new(dir: dir, out: out, **options).run, out.string]
    end
  end

  def with_expect(name, change)
    fixture = Shared.fixture(name)
    fixture.merge("expect" => fixture["expect"].merge(change))
  end

  it "passes on all the fixtures of the repo, and lists each one" do
    ok, text = run(Shared.fixtures)
    expect(ok).to be(true)
    Shared.fixtures.each { |fixture| expect(text).to include("pass  #{fixture["name"]}") }
    expect(text).to include("ruby: #{Shared.fixtures.size} pass, 0 fail")
  end

  it "fails on a wrong score, and names the fixture, the runtime and the two scores" do
    ok, text = run([with_expect("knapsack", "scores" => [52]), Shared.fixture("no-objective")])
    expect(ok).to be(false)
    expect(text).to include("FAIL  knapsack: ruby gives the scores [51], and the fixture expects [52]")
    expect(text).to include("pass  no-objective")
    expect(text).to include("ruby: 1 pass, 1 fail")
  end

  it "fails on a wrong status" do
    ok, text = run([with_expect("two-groups-conflict", "status" => "OPTIMAL", "scores" => [])])
    expect(ok).to be(false)
    expect(text).to include("two-groups-conflict: ruby gives the status INFEASIBLE, and the fixture expects OPTIMAL")
  end

  it "fails on a conflict set that the fixture does not have" do
    ok, text = run([with_expect("two-groups-conflict", "conflicts" => [["staff-limit"]])])
    expect(ok).to be(false)
    expect(text).to include('ruby gives the conflict set ["min-servers", "staff-limit"], ' \
                            'and the fixture expects one of [["staff-limit"]]')
  end

  it "names the fixture when the solve raises an error, and runs the other fixtures" do
    broken = Shared.fixture("knapsack")
    broken["spec"]["groups"][0].delete("priority")
    ok, text = run([broken, Shared.fixture("no-objective")])
    expect(ok).to be(false)
    expect(text).to include("FAIL  knapsack: ruby raises Truss::InvalidSpec")
    expect(text).to include("pass  no-objective")
  end

  it "names a file that is not JSON, and runs the other fixtures" do
    Dir.mktmpdir do |dir|
      File.write(File.join(dir, "broken.json"), "{")
      File.write(File.join(dir, "no-objective.json"), JSON.generate(Shared.fixture("no-objective")))
      out = StringIO.new
      expect(described_class.new(dir: dir, out: out).run).to be(false)
      expect(out.string).to include("FAIL  broken: ruby raises JSON::ParserError")
      expect(out.string).to include("ruby: 1 pass, 1 fail")
    end
  end

  it "fails when there is no fixture" do
    ok, text = run([])
    expect(ok).to be(false)
    expect(text).to include("no fixture")
  end

  it "prints the pinned versions, and fails on a different version (PRD DEC-6)" do
    ok, text = run([Shared.fixture("no-objective")])
    expect(ok).to be(true)
    expect(text).to include("or-tools gem 0.18.2, OR-Tools 9.15.6755")

    ok, text = run([Shared.fixture("no-objective")], versions: { "or-tools gem" => "0.18.3", "OR-Tools" => "9.15.6755" })
    expect(ok).to be(false)
    expect(text).to include("FAIL  or-tools gem: the version is 0.18.3, and the pin is 0.18.2")
  end
end

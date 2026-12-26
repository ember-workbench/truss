# frozen_string_literal: true

require "json"
require "truss"
require_relative "../lib/catering"

# The catering example (PRD WI-9). All the data is fake.
RSpec.describe Catering do
  root = File.expand_path("..", __dir__)
  read = ->(*path) { JSON.parse(File.read(File.join(root, *path))) }

  %w[day week].each do |name|
    describe "the data set #{name}" do
      let(:data) { read.call("data", "#{name}.json") }
      let(:recorded) { read.call("plans", "#{name}.json") }
      let(:spec) { described_class.spec(data) }

      it "gives a valid spec" do
        expect(Truss.validate(spec)).to eq([])
      end

      it "is the spec of the conformance fixture catering-#{name}" do
        fixture = read.call("..", "..", "conformance", "fixtures", "catering-#{name}.json")
        expect(JSON.parse(JSON.generate(spec))).to eq(fixture["spec"])
        expect(fixture["expect"]).to eq("status" => "OPTIMAL", "scores" => recorded["scores"])
      end

      it "solves to the recorded plan" do
        result = Truss.solve(spec)
        expect(result.status).to eq(:optimal)
        expect(result.scores).to eq(recorded["scores"])
        expect(described_class.plan(data, result.values)).to eq(recorded["plan"])
      end

      # The recorded plan is the only best plan, so each runtime must find the same one. With a rule
      # that refuses this plan, the best plan has worse scores.
      it "has no second plan with the same scores" do
        jobs = Truss.solve(spec).values.except("busiest")
        terms = jobs.map { |name, value| { "var" => name, "coeff" => value == 1 ? 1 : -1 } }
        other = { "key" => "other-plan", "priority" => 1, "hard" => true,
                  "constraints" => [{ "linear" => { "terms" => terms, "op" => "<=", "rhs" => jobs.values.sum - 1 } }] }
        second = Truss.solve(spec.merge("groups" => spec["groups"] + [other]))
        expect(second.status).to eq(:optimal)
        expect(second.scores).not_to eq(recorded["scores"])
      end

      # This check reads the data and the plan. It does not use the spec or the solver.
      it "has a recorded plan that keeps each rule" do
        staff = data["staff"].to_h { |person| [person["key"], person] }
        events = data["events"].to_h { |event| [event["key"], event] }
        jobs = Hash.new { |hash, key| hash[key] = [] }
        recorded["plan"].each do |event_key, roles|
          event = events.fetch(event_key)
          expect(roles.transform_values(&:size)).to eq(event["needs"])
          expect(roles.values.flatten.uniq.size).to eq(roles.values.flatten.size)
          roles.each do |role, people|
            people.each do |person|
              expect(staff.fetch(person)["roles"]).to include(role)
              expect(staff.fetch(person).fetch("daysOff", [])).not_to include(event["day"])
              jobs[person] << event
            end
          end
        end
        expect(recorded["plan"].keys).to match_array(events.keys)
        cost = jobs.sum { |person, list| list.sum { |event| staff[person]["rate"] * (event["end"] - event["start"]) } }
        expect(cost).to eq(recorded["scores"][0])
        expect(cost).to be <= data["budget"]
        expect(jobs.values.map(&:size).max).to eq(recorded["scores"][1])
        jobs.each do |person, list|
          expect(list.sum { |event| event["end"] - event["start"] }).to be <= staff[person]["maxHours"]
          list.combination(2) do |a, b|
            first, second = [a, b].sort_by { |event| (event["day"] * 24) + event["start"] }
            free = ((second["day"] - first["day"]) * 24) + second["start"] - first["end"]
            expect(free).to be >= (first["day"] == second["day"] ? 0 : data["restHours"])
          end
        end
      end
    end
  end

  it "names the rules that conflict when the budget is too low" do
    data = read.call("data", "day.json").merge("budget" => 1)
    result = Truss.solve(described_class.spec(data))
    expect(result.status).to eq(:infeasible)
    expect(result.conflict).to eq(["budget"])
  end
end

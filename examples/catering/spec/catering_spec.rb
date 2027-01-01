# frozen_string_literal: true

require "json"
require "truss"
require_relative "../lib/catering"

# The catering example (PRD WI-9). All the data is fake.
RSpec.describe Catering do
  # A JSON file of the example, by its path from examples/catering.
  def read(*path)
    JSON.parse(File.read(File.join(File.expand_path("..", __dir__), *path)))
  end

  %w[day week].each do |name|
    describe "the data set #{name}" do
      let(:data) { read("data", "#{name}.json") }
      let(:recorded) { read("plans", "#{name}.json") }
      let(:spec) { described_class.spec(data) }

      it "gives a valid spec" do
        expect(Truss.validate(spec)).to eq([])
      end

      it "is the spec of the conformance fixture catering-#{name}" do
        fixture = read("..", "..", "conformance", "fixtures", "catering-#{name}.json")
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

      # These checks read the data and the plan. They do not use the spec or the solver.
      describe "the recorded plan" do
        # Each job of the plan: [event, role, person].
        let(:jobs) do
          recorded["plan"].flat_map do |event, roles|
            roles.flat_map { |role, people| people.map { |person| [events.fetch(event), role, staff.fetch(person)] } }
          end
        end
        let(:events_by_person) { jobs.group_by(&:last).transform_values { |list| list.map(&:first) } }

        def staff = data["staff"].to_h { |person| [person["key"], person] }

        def events = data["events"].to_h { |event| [event["key"], event] }

        def hours(event) = event["end"] - event["start"]

        it "gives each event the staff that it needs" do
          sizes = recorded["plan"].transform_values { |roles| roles.transform_values(&:size) }
          expect(sizes).to eq(events.transform_values { |event| event["needs"] })
        end

        it "gives a person one role at an event" do
          people = recorded["plan"].values.map { |roles| roles.values.flatten }
          expect(people).to eq(people.map(&:uniq))
        end

        it "gives a person only a role that they have, on a day that they work" do
          jobs.each do |event, role, person|
            expect(person["roles"]).to include(role)
            expect(person.fetch("daysOff", [])).not_to include(event["day"])
          end
        end

        it "has the recorded scores, and stays in the budget" do
          cost = jobs.sum { |event, _role, person| person["rate"] * hours(event) }
          expect([cost, events_by_person.values.map(&:size).max]).to eq(recorded["scores"].first(2))
          expect(cost).to be <= data["budget"]
        end

        it "keeps the weekly hours of each person" do
          events_by_person.each do |person, list|
            expect(list.sum { |event| hours(event) }).to be <= person["maxHours"]
          end
        end

        it "has no two events of a person at the same time, and a rest between two days" do
          pairs = events_by_person.values.flat_map { |list| list.combination(2).to_a }
          pairs.each do |pair|
            first, second = pair.sort_by { |event| (event["day"] * 24) + event["start"] }
            free = ((second["day"] - first["day"]) * 24) + second["start"] - first["end"]
            expect(free).to be >= (first["day"] == second["day"] ? 0 : data["restHours"])
          end
        end
      end
    end
  end

  it "names the rules that conflict when the budget is too low" do
    data = read("data", "day.json").merge("budget" => 1)
    result = Truss.solve(described_class.spec(data))
    expect(result.status).to eq(:infeasible)
    expect(result.conflict).to eq(["budget"])
  end
end

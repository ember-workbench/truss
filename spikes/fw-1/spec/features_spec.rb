# frozen_string_literal: true

# Spike FW-1 (PRD WI-1): the or-tools gem 0.18.2 supports the four spec features on each
# fixture: an enforcement literal, assumptions with sufficient_assumptions_for_infeasibility,
# a solution hint, and a solution callback.
require_relative "spec_helper"

RSpec.describe "FW-1: the or-tools gem" do
  it "is the pinned version 0.18.2 (DEC-6)" do
    expect(ORTools::VERSION).to eq("0.18.2")
  end

  it "has fixtures" do
    expect(FIXTURES.size).to be >= 5
  end

  FIXTURES.each do |fixture|
    describe fixture["name"] do
      expected = fixture["expect"]

      it "gives the expected status and stage scores" do
        run = FW1.solve(fixture)
        expect(run.status).to eq(expected["status"].downcase.to_sym)
        expect(run.scores).to eq(expected["scores"]) if expected["scores"]
      end

      it "enforcement literal: with each group literal false, the model is feasible" do
        status = FW1.solve_with_groups_off(fixture)
        expect(%i[optimal feasible]).to include(status)
      end

      it "enforcement literal: each group literal is the enforcement literal of its constraints" do
        compiled = FW1.compile(fixture)
        grouped = fixture["constraints"].count { |item| item["group"] }
        expect(compiled.enforced_constraints).to eq(grouped)
        expect(compiled.proto_text.scan("enforcement_literal:").size).to be >= grouped
      end

      if expected["status"] == "INFEASIBLE"
        it "assumptions: sufficient_assumptions_for_infeasibility names an expected conflict set" do
          expect(expected["conflicts"]).to include(FW1.conflict_set(fixture))
        end
      else
        it "assumptions: with all group literals assumed, the solve is feasible" do
          expect(FW1.solve(fixture).assumptions).to eq(fixture["groups"].size)
        end
      end

      if fixture["hint"]
        it "hint: the model keeps the hint, and a fixed hint gives the hint values" do
          compiled = FW1.compile(fixture)
          expect(compiled.proto_text).to include("solution_hint")
          values = FW1.solve_fixed_to_hint(fixture)
          expect(values).to eq(fixture["hint"])
        end
      else
        it "hint: the fixture has no hint, so the model has none" do
          expect(FW1.compile(fixture).proto_text).not_to include("solution_hint")
        end
      end

      it "solution callback: the callback sees each solution, and the last one is the result" do
        run = FW1.solve(fixture, callback: true)
        if %i[optimal feasible].include?(run.status)
          expect(run.callback_solutions).to be >= 1
          expect(run.callback_objectives.last).to eq(run.objectives.last) if run.objectives.any?
        else
          expect(run.callback_solutions).to eq(0)
        end
      end
    end
  end
end

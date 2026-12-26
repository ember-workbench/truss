# frozen_string_literal: true

require "json"
require "truss"

module Conformance
  # Solves each conformance fixture with the gem and compares the result with the expected one. It
  # runs all the fixtures, so one report names each fixture that is different.
  class Runner
    RUNTIME = "ruby"
    FIXTURES = File.expand_path("../../../conformance/fixtures", __dir__)
    # PRD DEC-6 and NFR-2. OR-Tools is the C++ library that the gem downloads.
    PINS = { "or-tools gem" => "0.18.2", "OR-Tools" => "9.15.6755" }.freeze
    INSTALLED = { "or-tools gem" => ORTools::VERSION, "OR-Tools" => ORTools.lib_version }.freeze

    def initialize(dir: FIXTURES, out: $stdout, versions: INSTALLED)
      @dir = dir
      @out = out
      @versions = versions
    end

    # Prints one line for each fixture, and gives true when there is no difference.
    def run
      @out.puts "#{RUNTIME}: #{@versions.map { |name, version| "#{name} #{version}" }.join(', ')}"
      pins_ok = check_pins
      files = Dir[File.join(@dir, "*.json")].sort
      if files.empty?
        @out.puts "FAIL  no fixture in #{@dir}"
        return false
      end

      failed = files.count { |file| !check(file) }
      @out.puts "#{RUNTIME}: #{files.size - failed} pass, #{failed} fail"
      pins_ok && failed.zero?
    end

    private

    def check_pins
      wrong = PINS.reject { |name, pin| @versions.fetch(name) == pin }
      wrong.each { |name, pin| @out.puts "FAIL  #{name}: the version is #{@versions.fetch(name)}, and the pin is #{pin}" }
      wrong.empty?
    end

    def check(file)
      name = File.basename(file, ".json")
      problem = problem_of(file)
      @out.puts(problem ? "FAIL  #{name}: #{problem}" : "pass  #{name}")
      problem.nil?
    end

    # The first difference as a sentence, or nil.
    def problem_of(file)
      fixture = JSON.parse(File.read(file))
      expected = fixture["expect"]
      result = Truss.solve(fixture["spec"])
      status = result.status.to_s.upcase
      return differs("status", status, expected["status"]) unless status == expected["status"]

      if status == "OPTIMAL"
        differs("scores", result.scores, expected["scores"]) unless result.scores == expected["scores"]
      elsif !expected["conflicts"].include?(result.conflict)
        differs("conflict set", result.conflict, "one of #{expected['conflicts']}")
      end
    rescue StandardError => e
      "#{RUNTIME} raises #{e.class}: #{e.message}"
    end

    def differs(what, actual, expected)
      "#{RUNTIME} gives the #{what} #{actual}, and the fixture expects #{expected}"
    end
  end
end

# frozen_string_literal: true

module Truss
  # The JSON Schema of spec v1: a copy of packages/spec/src/spec-v1.schema.json. A test compares
  # the two files.
  SCHEMA_FILE = File.expand_path("spec-v1.schema.json", __dir__)
  SCHEMA = JSON.parse(File.read(SCHEMA_FILE), freeze: true)

  # A spec that the validator refuses. `errors` has each error with its JSON pointer.
  class InvalidSpec < StandardError
    attr_reader :errors

    def initialize(errors)
      @errors = errors
      super("The spec is not valid:\n#{errors.map { |error| "- #{error}" }.join("\n")}")
    end
  end

  # Finds all the errors of a spec. It gives the same pointers and messages, in the same order, as
  # packages/spec/src/validate.ts: change both together.
  class Validator
    KNOWN_VERSIONS = [1].freeze

    def initialize(spec)
      @spec = spec
    end

    # The checks of names and types run only on a spec that the schema accepts.
    def errors
      # The schema of v1 says nothing about a spec of another version, so this error stands alone.
      return [unknown_version] if other_version?

      schema_errors = SchemaCheck.new(SCHEMA).errors(@spec)
      return schema_errors unless schema_errors.empty?

      @errors = []
      check_model
      each_keyed("rules") { |rule, at| check_rule(rule, at) }
      each_keyed("pipelines") { |pipeline, at| check_pipeline(pipeline, at) }
      @errors
    end

    private

    def other_version?
      @spec.is_a?(Hash) && @spec.key?("version") && !KNOWN_VERSIONS.include?(@spec["version"])
    end

    def unknown_version
      known = KNOWN_VERSIONS.join(", ")
      SpecError.new("/version", "is not a known spec version. The known versions are: #{known}")
    end

    def fail_at(pointer, message)
      @errors << SpecError.new(pointer, message)
    end

    # JSON.parse accepts text that is not valid UTF-8, but JSON.generate raises an error for it.
    def quoted(name)
      JSON.generate(name.scrub)
    end

    # Checks that the `field` of each item is unique, and gives the set of its values.
    def unique(items, field, pointer)
      names = Set.new
      items.each_with_index do |item, i|
        name = item[field]
        fail_at("#{pointer}/#{i}/#{field}", "is not unique: #{quoted(name)}") unless names.add?(name)
      end
      names
    end

    def exists(names, name, pointer, what)
      fail_at(pointer, "#{what}: #{quoted(name)}") unless names.include?(name)
    end

    def each_keyed(list)
      items = @spec.fetch(list, [])
      unique(items, "key", "/#{list}")
      items.each_with_index { |item, i| yield item, "/#{list}/#{i}" }
    end

    def check_model
      @variables = unique(@spec["variables"], "name", "/variables")
      @spec["variables"].each_with_index do |variable, i|
        next unless variable["min"] > variable["max"]

        fail_at("/variables/#{i}", 'has a "min" that is more than its "max"')
      end
      each_keyed("groups") do |group, at|
        group["constraints"].each_with_index { |item, i| check_constraint(item, "#{at}/constraints/#{i}") }
      end
      unique(@spec["objectives"], "name", "/objectives")
      @spec["objectives"].each_with_index { |stage, i| check_terms(stage["terms"], "/objectives/#{i}/terms") }
    end

    def check_constraint(constraint, at)
      if constraint.key?("linear")
        check_terms(constraint["linear"]["terms"], "#{at}/linear/terms")
      else
        constraint["allDifferent"].each_with_index { |name, i| check_variable(name, "#{at}/allDifferent/#{i}") }
      end
    end

    def check_terms(terms, at)
      terms.each_with_index { |term, i| check_variable(term["var"], "#{at}/#{i}/var") }
    end

    def check_variable(name, at)
      exists(@variables, name, at, "names a variable that does not exist")
    end

    def check_rule(rule, at)
      fail_at(at, 'has no event and no "cron", so it never fires') if rule["events"].empty? && !rule.key?("cron")
      unique(rule["inputs"], "name", "#{at}/inputs")
      inputs = rule["inputs"].to_h { |input| [input["name"], input["type"]] }
      @errors.concat(ExpressionCheck.new(inputs).errors(rule["predicate"]["ast"], "#{at}/predicate/ast"))
    end

    def check_pipeline(pipeline, at)
      steps = unique(pipeline["steps"], "key", "#{at}/steps")
      pipeline["steps"].each_with_index { |step, i| unique(step["variants"], "key", "#{at}/steps/#{i}/variants") }
      pipeline["edges"].each_with_index do |edge, i|
        %w[from to].each { |side| exists(steps, edge[side], "#{at}/edges/#{i}/#{side}", "names a step that does not exist") }
      end
      check_measures(pipeline, at)
    end

    def check_measures(pipeline, at)
      variants = pipeline["steps"].flat_map { |step| step["variants"] }
      measures = variants.flat_map { |variant| variant["measures"].keys }.to_set
      %w[budgets objectives].each do |list|
        pipeline[list].each_with_index do |item, i|
          exists(measures, item["measure"], "#{at}/#{list}/#{i}/measure", "names a measure that no variant has")
        end
      end
    end
  end
end

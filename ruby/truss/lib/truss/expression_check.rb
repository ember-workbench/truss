# frozen_string_literal: true

module Truss
  # Checks the types of a predicate. Benchdog, CEL and JDM do not agree on a missing input and on
  # the order of strings, so spec v1 refuses both (PRD FR-13). It is the same check as
  # packages/spec/src/expression-check.ts: change both together.
  class ExpressionCheck
    NAMES = { "number" => "a number", "string" => "a string", "boolean" => "a boolean" }.freeze

    # `inputs` gives the type of each input by name.
    def initialize(inputs)
      @inputs = inputs
    end

    # The errors of a predicate: an expression that must give a boolean.
    def errors(ast, pointer)
      @errors = []
      expect(ast, pointer, "boolean")
      @errors
    end

    private

    def fail_at(pointer, message)
      @errors << SpecError.new(pointer, message)
    end

    # Checks an expression that must have the type `wanted`, and gives `wanted`. An unknown type is
    # not an error here.
    def expect(expr, at, wanted)
      type = type_of(expr, at)
      return wanted if wanted.nil? || type.nil? || type == wanted

      fail_at(at, "must give #{NAMES.fetch(wanted)}, not #{NAMES.fetch(type)}")
      wanted
    end

    # The type of an expression, or nil when an error hides it. The recursion of `in` and `cond` is
    # here and not in a helper, because each helper lowers the depth that the stack permits.
    def type_of(expr, at) # rubocop:disable Metrics/CyclomaticComplexity, Metrics/MethodLength
      case expr["kind"]
      when "lit" then literal_type(expr["value"])
      when "var" then input_type(expr["name"], at)
      when "and", "or"
        expr["items"].each_with_index { |item, i| expect(item, "#{at}/items/#{i}", "boolean") }
        "boolean"
      when "not" then expect(expr["item"], "#{at}/item", "boolean")
      when "arith"
        expect(expr["left"], "#{at}/left", "number")
        expect(expr["right"], "#{at}/right", "number")
      when "in"
        type = type_of(expr["item"], "#{at}/item")
        expr["list"].each_with_index { |item, i| expect(item, "#{at}/list/#{i}", type) }
        "boolean"
      when "cond"
        expect(expr["test"], "#{at}/test", "boolean")
        type = type_of(expr["then"], "#{at}/then")
        expect(expr["else"], "#{at}/else", type)
      when "cmp" then comparison_type(expr, at)
      end
    end

    def comparison_type(expr, at)
      left = type_of(expr["left"], "#{at}/left")
      if %w[== !=].include?(expr["op"])
        expect(expr["right"], "#{at}/right", left)
      else
        check_order({ "left" => left, "right" => type_of(expr["right"], "#{at}/right") }, at)
      end
      "boolean"
    end

    # Only numbers have an order. `types` has the type of each side.
    def check_order(types, at)
      if types.value?("string")
        fail_at(at, 'compares the order of strings, which is out of spec v1. Use ==, != or "in"')
      else
        types.each do |side, type|
          fail_at("#{at}/#{side}", "must give a number, not a boolean") if type == "boolean"
        end
      end
    end

    def literal_type(value)
      case value
      when Numeric then "number"
      when String then "string"
      else "boolean"
      end
    end

    def input_type(name, at)
      @inputs.fetch(name) do
        fail_at("#{at}/name", "names an input that the rule does not declare: #{JSON.generate(name)}. " \
                              "A missing input is out of spec v1")
        nil
      end
    end
  end
end

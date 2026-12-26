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

    # Checks an expression that must have the type `wanted`. An unknown type is not an error here.
    def expect(expr, at, wanted)
      type = type_of(expr, at)
      return if wanted.nil? || type.nil? || type == wanted

      fail_at(at, "must give #{NAMES.fetch(wanted)}, not #{NAMES.fetch(type)}")
    end

    # The type of an expression, or nil when an error hides it.
    def type_of(expr, at)
      case expr["kind"]
      when "lit" then literal_type(expr["value"])
      when "var" then input_type(expr["name"], at)
      when "and", "or"
        expr["items"].each_with_index { |item, i| expect(item, "#{at}/items/#{i}", "boolean") }
        "boolean"
      when "not"
        expect(expr["item"], "#{at}/item", "boolean")
        "boolean"
      when "arith"
        %w[left right].each { |side| expect(expr[side], "#{at}/#{side}", "number") }
        "number"
      when "in" then membership_type(expr, at)
      when "cond" then condition_type(expr, at)
      when "cmp" then comparison_type(expr, at)
      end
    end

    def membership_type(expr, at)
      type = type_of(expr["item"], "#{at}/item")
      expr["list"].each_with_index { |item, i| expect(item, "#{at}/list/#{i}", type) }
      "boolean"
    end

    def condition_type(expr, at)
      expect(expr["test"], "#{at}/test", "boolean")
      type = type_of(expr["then"], "#{at}/then")
      expect(expr["else"], "#{at}/else", type)
      type
    end

    def comparison_type(expr, at)
      if %w[== !=].include?(expr["op"])
        expect(expr["right"], "#{at}/right", type_of(expr["left"], "#{at}/left"))
      else
        check_order(expr, at)
      end
      "boolean"
    end

    # Only numbers have an order.
    def check_order(expr, at)
      types = %w[left right].to_h { |side| [side, type_of(expr[side], "#{at}/#{side}")] }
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

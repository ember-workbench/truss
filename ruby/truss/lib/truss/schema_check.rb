# frozen_string_literal: true

module Truss
  # One error of a spec. `pointer` is the JSON pointer (RFC 6901) of the value, and "" is the spec
  # itself. `message` is the end of a sentence: `has no "priority"`.
  SpecError = Struct.new(:pointer, :message) do
    def to_s
      "#{pointer.empty? ? 'the spec' : pointer} #{message}"
    end
  end

  # Checks a JSON value against the JSON Schema of the spec. It knows only the keywords that the
  # schema uses. It is the same check as packages/spec/src/schema-check.ts: change both together.
  class SchemaCheck
    TYPE_NAMES = {
      "object" => "an object",
      "array" => "a list",
      "string" => "a string",
      "boolean" => "a boolean",
      "number" => "a number",
      "integer" => "an integer"
    }.freeze

    # The pointer of a property or of a list item.
    def self.child(pointer, key)
      "#{pointer}/#{key.to_s.gsub('~', '~0').gsub('/', '~1')}"
    end

    def initialize(root)
      @root = root
    end

    def errors(value)
      check(@root, value, "")
    end

    private

    def check(schema, value, pointer)
      if schema.key?("$ref")
        return check(@root.fetch("$defs").fetch(schema["$ref"].delete_prefix("#/$defs/")), value, pointer)
      end

      types = Array(schema["type"])
      unless types.empty? || types.any? { |type| type?(value, type) }
        return [SpecError.new(pointer, "must be #{either(types.map { |type| TYPE_NAMES.fetch(type) })}")]
      end

      errors = check_value(schema, value).map { |message| SpecError.new(pointer, message) }
      errors.concat(check_list(schema, value, pointer)) if value.is_a?(Array)
      errors.concat(check_object(schema, value, pointer)) if value.is_a?(Hash)
      schema.fetch("allOf", []).each { |part| errors.concat(check(part, value, pointer)) }
      if schema["if"] && schema["then"] && check(schema["if"], value, pointer).empty?
        errors.concat(check(schema["then"], value, pointer))
      end
      errors
    end

    # The messages of the keywords that read one value: const, enum and the limits.
    def check_value(schema, value)
      messages = []
      if schema.key?("const") && value != schema["const"]
        messages << "must be #{JSON.generate(schema['const'])}"
      end
      if schema["enum"] && !schema["enum"].include?(value)
        messages << (schema.fetch("x-refused", {})[value] ||
          "must be one of: #{schema['enum'].map { |item| JSON.generate(item) }.join(', ')}")
      end
      case value
      when String
        messages << "must not be empty" if value.length < schema.fetch("minLength", 0)
        if schema["pattern"] && !(value.valid_encoding? && regexp(schema["pattern"]).match?(value))
          messages << "does not have the correct form"
        end
      when Numeric
        messages << "must be #{schema['minimum']} or more" if schema["minimum"] && value < schema["minimum"]
        messages << "must be #{schema['maximum']} or less" if schema["maximum"] && value > schema["maximum"]
      end
      messages
    end

    def check_list(schema, value, pointer)
      errors = []
      if value.size < schema.fetch("minItems", 0)
        errors << SpecError.new(pointer, "must have #{schema['minItems']} or more items")
      end
      value.each_with_index do |item, i|
        at = self.class.child(pointer, i)
        # The schema uses `uniqueItems` for lists of strings only.
        errors << SpecError.new(at, "is in the list two times") if schema["uniqueItems"] && value.index(item) < i
        errors.concat(check(schema["items"], item, at)) if schema["items"]
      end
      errors
    end

    def check_object(schema, value, pointer)
      errors = schema.fetch("required", []).reject { |key| value.key?(key) }
        .map { |key| SpecError.new(pointer, "has no #{JSON.generate(key)}") }
      if value.size < schema.fetch("minProperties", 0)
        errors << SpecError.new(pointer, "must have #{schema['minProperties']} or more properties")
      end
      if schema["maxProperties"] && value.size > schema["maxProperties"]
        errors << SpecError.new(pointer, "must have #{schema['maxProperties']} or fewer properties")
      end

      # The known properties first, in the order of the schema, so the order of the errors does not
      # depend on the order of the keys in the spec.
      known = schema.fetch("properties", {})
      known.each do |key, property|
        errors.concat(check(property, value[key], self.class.child(pointer, key))) if value.key?(key)
      end
      extra = schema.fetch("additionalProperties", true)
      return errors if extra == true

      (value.keys - known.keys).sort_by { |key| utf16(key) }.each do |key|
        at = self.class.child(pointer, key)
        errors.concat(extra ? check(extra, value[key], at) : [SpecError.new(at, "is not a known property")])
      end
      errors
    end

    # JavaScript sorts text by its UTF-16 code units, and Ruby by its bytes. They are different for a
    # character above U+FFFF.
    def utf16(key)
      key.to_s.encode("UTF-16BE", invalid: :replace, undef: :replace)
    end

    def type?(value, type)
      case type
      when "object" then value.is_a?(Hash)
      when "array" then value.is_a?(Array)
      when "string" then value.is_a?(String)
      when "boolean" then [true, false].include?(value)
      when "number" then value.is_a?(Integer) || (value.is_a?(Float) && value.finite?)
      # JSON has one number type, so 6.0 is an integer, as in JavaScript.
      when "integer" then value.is_a?(Integer) || (value.is_a?(Float) && value.finite? && value == value.floor)
      end
    end

    # In Ruby, ^ and $ match at each line. In JSON Schema they match at the ends of the text.
    def regexp(pattern)
      Regexp.new(pattern.sub(/\A\^/, "\\A").sub(/\$\z/, "\\z"))
    end

    # `a, b or c`
    def either(names)
      names.size == 1 ? names.first : "#{names[0..-2].join(', ')} or #{names.last}"
    end
  end
end

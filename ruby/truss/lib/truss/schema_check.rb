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
      schema = resolve(schema)
      types = Array(schema["type"])
      return [wrong_type(types, pointer)] unless types.empty? || types.any? { |type| type?(value, type) }

      errors = errors_at(pointer, value_messages(schema, value))
      errors.concat(check_list(schema, value, pointer)) if value.is_a?(Array)
      errors.concat(check_object(schema, value, pointer)) if value.is_a?(Hash)
      schema.fetch("allOf", []).each { |part| errors.concat(check(part, value, pointer)) }
      # Not in the block of `allOf`: one more block for each level of a predicate needs more of the
      # small stack of a Thread.
      errors.concat(check(schema["then"], value, pointer)) if then?(schema, value, pointer)
      errors
    end

    # The schema that a `$ref` names, or the schema itself.
    def resolve(schema)
      return schema unless schema.key?("$ref")

      resolve(@root.fetch("$defs").fetch(schema["$ref"].delete_prefix("#/$defs/")))
    end

    # True when the value must also pass `then`.
    def then?(schema, value, pointer)
      schema["if"] && schema["then"] && check(schema["if"], value, pointer).empty?
    end

    # One error at the pointer for each message.
    def errors_at(pointer, messages)
      messages.map { |message| SpecError.new(pointer, message) }
    end

    def wrong_type(types, pointer)
      SpecError.new(pointer, "must be #{either(types.map { |type| TYPE_NAMES.fetch(type) })}")
    end

    # The messages of the keywords that read one value: const, enum and the limits.
    def value_messages(schema, value)
      messages = []
      messages << "must be #{JSON.generate(schema['const'])}" if schema.key?("const") && value != schema["const"]
      messages << enum_message(schema, value) if schema["enum"] && !schema["enum"].include?(value)
      case value
      when String then messages.concat(text_messages(schema, value))
      when Numeric then messages.concat(number_messages(schema, value))
      end
      messages
    end

    def enum_message(schema, value)
      schema.fetch("x-refused", {})[value] ||
        "must be one of: #{schema['enum'].map { |item| JSON.generate(item) }.join(', ')}"
    end

    def text_messages(schema, value)
      messages = []
      messages << "must not be empty" if value.length < schema.fetch("minLength", 0)
      messages << "does not have the correct form" if schema["pattern"] && !matches?(schema["pattern"], value)
      messages
    end

    def number_messages(schema, value)
      messages = []
      messages << "must be #{schema['minimum']} or more" if schema["minimum"] && value < schema["minimum"]
      messages << "must be #{schema['maximum']} or less" if schema["maximum"] && value > schema["maximum"]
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

    # The known properties come first, in the order of the schema, so the order of the errors does not
    # depend on the order of the keys in the spec.
    def check_object(schema, value, pointer)
      errors = errors_at(pointer, object_messages(schema, value))
      known = schema.fetch("properties", {})
      known.each do |key, property|
        errors.concat(check(property, value[key], self.class.child(pointer, key))) if value.key?(key)
      end
      extra = schema.fetch("additionalProperties", true)
      return errors if extra == true

      (value.keys - known.keys).sort_by { |key| utf16_order(key) }.each do |key|
        at = self.class.child(pointer, key)
        errors.concat(extra ? check(extra, value[key], at) : [SpecError.new(at, "is not a known property")])
      end
      errors
    end

    # The messages of the keywords that read the keys of an object: required and the limits.
    def object_messages(schema, value)
      missing = schema.fetch("required", []).reject { |key| value.key?(key) }
      messages = missing.map { |key| "has no #{JSON.generate(key)}" }
      if value.size < schema.fetch("minProperties", 0)
        messages << "must have #{schema['minProperties']} or more properties"
      end
      if schema["maxProperties"] && value.size > schema["maxProperties"]
        messages << "must have #{schema['maxProperties']} or fewer properties"
      end
      messages
    end

    # JavaScript sorts text by its UTF-16 code units, and Ruby by its bytes. The two orders are the same
    # when each character above U+FFFF (four bytes) has its place before U+E000, as its surrogates have.
    def utf16_order(key)
      key.to_s.b.gsub(/[\xF0-\xF4][\x80-\xBF]{3}/n) { |character| "\xED\xAF".b + character }
    end

    def type?(value, type)
      case type
      when "object" then value.is_a?(Hash)
      when "array" then value.is_a?(Array)
      when "string" then value.is_a?(String)
      when "boolean" then [true, false].include?(value)
      when "number" then number?(value)
      # JSON has one number type, so 6.0 is an integer, as in JavaScript.
      when "integer" then number?(value) && value == value.floor
      end
    end

    # JSON has no infinite number.
    def number?(value)
      (value.is_a?(Integer) || value.is_a?(Float)) && value.finite?
    end

    # In Ruby, ^ and $ match at each line. In JSON Schema they match at the ends of the text. Text that
    # is not valid UTF-8 has no form.
    def matches?(pattern, text)
      text.valid_encoding? && Regexp.new(pattern.sub(/\A\^/, "\\A").sub(/\$\z/, "\\z")).match?(text)
    end

    # `a, b or c`
    def either(names)
      names.size == 1 ? names.first : "#{names[0..-2].join(', ')} or #{names.last}"
    end
  end
end

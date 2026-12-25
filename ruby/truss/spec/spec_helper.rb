# frozen_string_literal: true

require "json"
require "truss"

# The files that TypeScript and Ruby share.
module Shared
  ROOT = File.expand_path("../../..", __dir__)
  EXAMPLES = File.join(ROOT, "packages/spec/tests/examples")

  module_function

  def read(*path)
    JSON.parse(File.read(File.join(ROOT, *path)))
  end

  def valid
    read("packages/spec/tests/examples/valid.json")
  end

  # The invalid examples, each with the edits applied to its valid spec.
  def invalid
    read("packages/spec/tests/examples/invalid.json").map do |example|
      base = valid.find { |item| item["name"] == example["from"] }
      example.merge("spec" => apply(base.fetch("spec"), example["change"]))
    end
  end

  def fixtures
    Dir[File.join(ROOT, "conformance/fixtures/*.json")].sort.map { |path| JSON.parse(File.read(path)) }
  end

  def fixture(name)
    read("conformance/fixtures/#{name}.json")
  end

  def apply(root, change)
    change.each do |edit|
      pointer = edit["set"] || edit["remove"]
      if pointer.empty?
        root = edit["value"]
        next
      end
      *path, last = pointer.split("/").drop(1).map { |part| part.gsub("~1", "/").gsub("~0", "~") }
      parent = path.reduce(root) { |node, key| node.is_a?(Array) ? node.fetch(key.to_i) : node.fetch(key) }
      last = last.to_i if parent.is_a?(Array)
      if edit.key?("set")
        parent[last] = edit["value"]
      else
        parent.fetch(last)
        parent.delete(last)
      end
    end
    root
  end
end

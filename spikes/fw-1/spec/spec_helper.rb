# frozen_string_literal: true

require "json"
require_relative "../lib/fw1"

FIXTURES_DIR = File.expand_path("../../fixtures", __dir__)
FIXTURES = Dir[File.join(FIXTURES_DIR, "*.json")].sort.map { |path| JSON.parse(File.read(path)) }

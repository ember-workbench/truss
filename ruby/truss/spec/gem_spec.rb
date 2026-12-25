# frozen_string_literal: true

require "open3"
require "rbconfig"

RSpec.describe "the gem" do
  let(:gemspec) { Gem::Specification.load(File.join(Shared::ROOT, "ruby/truss/truss-solver.gemspec")) }

  # The name truss is not free on RubyGems. The Ruby module stays Truss.
  it "has the name truss-solver" do
    expect(gemspec.name).to eq("truss-solver")
  end

  # Bundler.require of a gem with a hyphen loads "truss-solver", and then "truss/solver" when that
  # file does not exist. "truss/solver" is one file of the gem, so it does not give a full Truss.
  it "loads all of Truss from the name of the gem" do
    script = 'require "truss-solver"; print Truss.validate({}).size.positive?'
    out, status = Open3.capture2e(RbConfig.ruby, "-I", File.join(Shared::ROOT, "ruby/truss/lib"), "-e", script)
    expect([out, status.success?]).to eq(["true", true])
  end
end

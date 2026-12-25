import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { STEPS, stepsFrom } from './gate.mjs'

test('the gate runs each check of CI, the privacy check first and the site build last', () => {
  assert.deepEqual(
    STEPS.map(([name]) => name),
    ['privacy', 'format', 'build', 'lint', 'typecheck', 'unit', 'browser', 'ruby', 'guide', 'site'],
  )
})

test('the site step builds what pages.yml builds, so a PR proves the docs site', () => {
  const scripts = JSON.parse(readFileSync(new URL('../package.json', import.meta.url))).scripts
  const pages = readFileSync(new URL('../.github/workflows/pages.yml', import.meta.url), 'utf8')
  const site = scripts['site:gate']
  for (const command of ['pnpm guide:build', 'pnpm site:build', 'pnpm site:check']) {
    assert.ok(pages.includes(`run: ${command}`), `pages.yml runs ${command}`)
    assert.ok(site?.includes(command), `site:gate runs ${command}`)
  }
})

test('each step is a script of the root package.json', () => {
  const scripts = JSON.parse(readFileSync(new URL('../package.json', import.meta.url))).scripts
  for (const [, command] of STEPS) assert.ok(scripts[command.replace('pnpm ', '')], command)
})

test('CI runs the gate and no other check', () => {
  const ci = readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8')
  const runs = [...ci.matchAll(/^\s+(?:- )?run: (.+)$/gm)].map(match => match[1])
  assert.equal(runs.filter(run => run.startsWith('pnpm ')).at(-1), 'pnpm gate')
  assert.deepEqual(
    runs.filter(run => /^pnpm (?!install|gate)/.test(run)),
    [],
    'CI runs a pnpm check that the gate does not run',
  )
})

test('the ruby step runs RSpec and the conformance runner, and CI installs the pinned gems', () => {
  const scripts = JSON.parse(readFileSync(new URL('../package.json', import.meta.url))).scripts
  assert.match(scripts['test:ruby'], /bundle exec rspec/)
  assert.match(scripts['test:ruby'], /bundle exec ruby conformance\/run\.rb/)
  const ci = readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8')
  assert.match(ci, /working-directory: ruby\/truss/)
  // The or-tools gem 0.18.2 downloads OR-Tools for Ubuntu 20.04, 22.04 and 24.04 only.
  assert.match(ci, /runs-on: ubuntu-24\.04/)
  const lock = readFileSync(new URL('../ruby/truss/Gemfile.lock', import.meta.url), 'utf8')
  assert.match(lock, /^ {4}or-tools \(0\.18\.2\)$/m)
})

test('stepsFrom starts at a step, and refuses a step that does not exist', () => {
  assert.deepEqual(
    stepsFrom('guide').map(([name]) => name),
    ['guide', 'site'],
  )
  assert.throws(() => stepsFrom('nope'), /no step nope/)
})

import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { test } from 'node:test'
import { STEPS, stepsFrom } from './gate.mjs'

const GATE = join(import.meta.dirname, 'gate.mjs')

/**
 * Runs the gate script with `args`. A program with the name pnpm takes the place of each step. It
 * writes the name of the step to a log, and `names` when it has the list of private names. The step
 * `fails` fails.
 */
function runGate(args, fails = '', env = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'gate-'))
  const log = join(dir, 'log')
  writeFileSync(log, '')
  writeFileSync(
    join(dir, 'pnpm'),
    `#!/bin/sh\necho "$1 \${TRUSS_PRIVATE_NAMES:+names}" >>"${log}"\n[ "$1" != "${fails}" ]\n`,
    { mode: 0o755 },
  )
  const { status, stdout } = spawnSync(process.execPath, [GATE, ...args], {
    env: {
      ...process.env,
      TRUSS_PRIVATE_NAMES: '',
      ...env,
      PATH: `${dir}${delimiter}${process.env.PATH}`,
    },
    encoding: 'utf8',
  })
  return {
    status,
    stdout,
    ran: readFileSync(log, 'utf8')
      .trim()
      .split('\n')
      .map(line => line.trim()),
  }
}
const COMMANDS = STEPS.map(([, command]) => command.replace('pnpm ', ''))

test('the gate runs each check of CI, the privacy check first and the site build last', () => {
  assert.deepEqual(
    STEPS.map(([name]) => name),
    [
      'privacy',
      'format',
      'build',
      'lint',
      'lint-ruby',
      'lint-python',
      'typecheck',
      'unit',
      'browser',
      'ruby',
      'guide',
      'site',
    ],
  )
})

test('the site step builds what pages.yml builds, so a PR proves the docs site', () => {
  const scripts = JSON.parse(readFileSync(new URL('../package.json', import.meta.url))).scripts
  const pages = readFileSync(new URL('../.github/workflows/pages.yml', import.meta.url), 'utf8')
  assert.match(pages, /build: pnpm build:pages/)
  const site = scripts['site:gate']
  for (const command of ['pnpm guide:build', 'pnpm site:build', 'pnpm site:check']) {
    assert.ok(scripts['build:pages'].split(' && ').includes(command), `build:pages runs ${command}`)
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

test('the gate passes when each step passes', () => {
  const { status, stdout, ran } = runGate([])
  assert.equal(status, 0)
  assert.deepEqual(ran, COMMANDS)
  assert.match(stdout, /gate: all steps pass/)
})

test('the gate fails at the first step that fails, and runs no step after it', () => {
  const { status, stdout, ran } = runGate([], 'lint')
  assert.equal(status, 1)
  assert.deepEqual(ran, COMMANDS.slice(0, COMMANDS.indexOf('lint') + 1))
  assert.match(stdout, /^FAIL {2}lint /m)
  assert.doesNotMatch(stdout, /all steps pass/)
})

test('the gate starts at the step of --from', () => {
  assert.deepEqual(runGate(['--from', 'guide']).ran, COMMANDS.slice(-2))
})

test('only the privacy step of the gate gets the list of private names', () => {
  const { status, ran } = runGate([], '', { TRUSS_PRIVATE_NAMES: 'Blue Kettle' })
  assert.equal(status, 0)
  assert.deepEqual(ran, ['privacy:check names', ...COMMANDS.slice(1)])
})

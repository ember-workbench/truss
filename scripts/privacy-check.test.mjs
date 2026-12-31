import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { envFor } from './gate.mjs'
import { parseNames, scan } from './privacy-check.mjs'

const SCRIPT = join(import.meta.dirname, 'privacy-check.mjs')

/** Runs the check in a new git repo with these files. */
function check(files, env) {
  const cwd = mkdtempSync(join(tmpdir(), 'truss-privacy-'))
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(join(cwd, file)), { recursive: true })
    writeFileSync(join(cwd, file), text)
  }
  execFileSync('git', ['init', '-q'], { cwd })
  execFileSync('git', ['add', '-A'], { cwd })
  const { PATH } = process.env
  const run = spawnSync(process.execPath, [SCRIPT], {
    cwd,
    env: { PATH, ...env },
    encoding: 'utf8',
  })
  return { code: run.status, out: run.stdout + run.stderr }
}

test('the list has one name on each line, with comments and empty lines', () => {
  assert.deepEqual(parseNames('# the app\nBlue Kettle\r\n\n--\n  kettle_planner \n'), [
    'Blue Kettle',
    'kettle_planner',
  ])
})

test('a name matches in each letter case and with each separator', () => {
  const names = ['Blue Kettle']
  for (const text of [
    'Blue Kettle',
    'blue_kettle',
    'BLUE-KETTLE',
    'BlueKettle::Plan',
    'xbluekettley',
  ])
    assert.equal(scan([{ file: 'a.rb', text }], names).length, 1, text)
  assert.deepEqual(scan([{ file: 'a.rb', text: 'a blue cup and a kettle' }], names), [])
})

test('a name with the characters of a regular expression matches as text', () => {
  assert.equal(scan([{ file: 'a', text: 'see app.v2(x)' }], ['app.v2(x)']).length, 1)
  assert.deepEqual(scan([{ file: 'a', text: 'see appsv2(x)' }], ['app.v2(x)']), [])
})

test('the check fails on a name in a file, with the line and not the name', () => {
  const { code, out } = check(
    { 'examples/catering/a.rb': 'one\ntwo BlueKettle\n' },
    { TRUSS_PRIVATE_NAMES: 'other\nBlue Kettle' },
  )
  assert.equal(code, 1)
  assert.match(out, /examples\/catering\/a\.rb:2 has name 2 of the list/)
  assert.doesNotMatch(out, /kettle/i)
})

test('the check fails on a name in a path, and does not print the name', () => {
  const { code, out } = check(
    { 'examples/blue_kettle/a.rb': 'x' },
    { TRUSS_PRIVATE_NAMES: 'Blue Kettle' },
  )
  assert.equal(code, 1)
  assert.match(out, /examples\/\*\*\*\/a\.rb: the path has name 1 of the list/)
  assert.doesNotMatch(out, /kettle/i)
})

test('the check reads the list from a file outside the repo', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'truss-names-')), 'names.txt')
  writeFileSync(file, 'Blue Kettle\n')
  assert.equal(check({ a: 'blue kettle' }, { TRUSS_PRIVATE_NAMES_FILE: file }).code, 1)
  assert.equal(check({ a: 'clean' }, { TRUSS_PRIVATE_NAMES_FILE: file }).code, 0)
})

test('with no list, the check passes and says that it checked nothing', () => {
  const { code, out } = check({ a: 'x' }, { TRUSS_PRIVATE_NAMES: '' })
  assert.equal(code, 0)
  assert.match(out, /no list of private names, so nothing was checked/)
})

// gate.test.mjs runs the gate and checks what each step gets.
test('envFor removes the list for each step but privacy', () => {
  const env = { PATH: 'p', TRUSS_PRIVATE_NAMES: 'secret', TRUSS_PRIVATE_NAMES_FILE: 'f' }
  assert.deepEqual(envFor('privacy', env), env)
  assert.deepEqual(envFor('unit', env), { PATH: 'p' })
})

test('CI gives the secret to the gate step only', () => {
  const ci = readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8')
  assert.equal(ci.match(/secrets\./g).length, 1)
  assert.match(
    ci,
    /- run: pnpm gate\n\s+env:\n(?:\s+#.*\n)*\s+TRUSS_PRIVATE_NAMES: \$\{\{ secrets\.TRUSS_PRIVATE_NAMES \}\}/,
  )
})

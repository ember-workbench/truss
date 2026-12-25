// The registry of this repo: copy.config.json gives the packages of Truss that a user can own,
// and a copy of each one has every file that it imports. Now it is only the spec. The model
// builder and the rules packages join it when they land.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildRegistry } from '../lib/build-registry.mjs'
import { run } from '../lib/copy.mjs'

const pkg = join(dirname(fileURLToPath(import.meta.url)), '..')
const root = join(pkg, '../..')
const version = dir => JSON.parse(readFileSync(join(root, dir, 'package.json'), 'utf8')).version
const outDir = mkdtempSync(join(tmpdir(), 'truss-registry-'))
const manifest = buildRegistry({ configFile: join(pkg, 'copy.config.json'), outDir })

/** Each file of the spec: its index and the files that it imports, the JSON Schema included. */
const SPEC_FILES = [
  'spec/expression-check.ts',
  'spec/index.ts',
  'spec/schema-check.ts',
  'spec/spec-v1.schema.json',
  'spec/types.ts',
  'spec/validate.ts',
]

/** Runs the CLI on the registry of this test, and returns the exit code and the output. */
async function cli(argv, io = {}) {
  let out = ''
  const code = await run(argv, {
    registryDir: outDir,
    isTTY: false,
    stdout: text => (out += text),
    stderr: text => (out += text),
    install: () => assert.fail('the spec has no npm dependencies'),
    ...io,
  })
  return { code, out }
}

test('the registry has the spec, and not the test support', () => {
  assert.deepEqual(Object.keys(manifest.items), ['spec'])
  assert.equal(manifest.command, 'truss')
  assert.equal(manifest.config, 'truss.json')
  assert.equal(manifest.path, 'app/truss')
  assert.equal(manifest.version, version('packages/cli'))
})

test('the CLI has the version of the packages that it copies (the fixed group)', () => {
  assert.equal(manifest.version, version('packages/spec'))
})

test('each file of each item is in the registry', () => {
  for (const [name, item] of Object.entries(manifest.items)) {
    for (const file of item.files)
      assert.ok(existsSync(join(outDir, 'files', file)), `${name}: ${file}`)
    for (const other of item.registryDependencies)
      assert.ok(manifest.items[other], `${name}: ${other}`)
    for (const dependency of item.dependencies) {
      assert.ok(manifest.dependencies[dependency], `${name}: ${dependency}`)
    }
  }
})

test('the spec item is the source of @truss-ts/spec, in its own folder', () => {
  assert.deepEqual(
    { ...manifest.items.spec, files: [...manifest.items.spec.files].sort() },
    {
      package: '@truss-ts/spec',
      files: SPEC_FILES,
      registryDependencies: [],
      dependencies: [],
    },
  )
  for (const file of SPEC_FILES)
    assert.equal(
      readFileSync(join(outDir, 'files', file), 'utf8'),
      readFileSync(join(root, 'packages/spec/src', file.replace('spec/', '')), 'utf8'),
    )
})

test('list shows the items', async () => {
  assert.deepEqual(await cli(['list']), { code: 0, out: 'spec\n' })
})

test('add spec copies the spec into app/truss and writes truss.json', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'truss-app-'))
  writeFileSync(join(cwd, 'package.json'), JSON.stringify({ name: 'my-app' }))
  const { code, out } = await cli(['add', 'spec'], { cwd })
  assert.equal(code, 0, out)
  assert.equal(
    readFileSync(join(cwd, 'app/truss/spec/index.ts'), 'utf8'),
    readFileSync(join(outDir, 'files/spec/index.ts'), 'utf8'),
  )
  const record = JSON.parse(readFileSync(join(cwd, 'truss.json'), 'utf8'))
  assert.equal(record.path, 'app/truss')
  assert.deepEqual(Object.keys(record.files).sort(), [...SPEC_FILES].sort())
  assert.match(out, /Created app\/truss\/spec\/index\.ts/)
})

/** The pages that show a copy command: each guide page, the site and this README. */
const GUIDE = 'docs-app/app/templates'
const PAGES = [
  ...readdirSync(join(root, GUIDE), { recursive: true })
    .filter(file => String(file).endsWith('.md'))
    .map(file => `${GUIDE}/${String(file).split('\\').join('/')}`),
  'docs/site/index.html',
  'packages/cli/README.md',
]

/** The names of each `npx @truss-ts/cli add` command. Flags and file names are not names. */
const copyCommands = text =>
  [...text.matchAll(/npx @truss-ts\/cli(?:@[\w.-]+)? add ([^\n`<#]+)/g)].map(match =>
    match[1].split(/\s+/).filter(arg => /^[a-z][a-z-]*$/.test(arg)),
  )

test('each copy command of the guide, the site and the README names a package of the CLI', () => {
  const pages = new Set()
  for (const page of PAGES) {
    for (const names of copyCommands(readFileSync(join(root, page), 'utf8'))) {
      pages.add(page)
      for (const name of names) assert.ok(manifest.items[name], `${page}: ${name}`)
    }
  }
  for (const page of [`${GUIDE}/getting-started/copy.md`, 'docs/site/index.html', PAGES.at(-1)])
    assert.ok(pages.has(page), `${page} has no copy command`)
})

// Runs the conformance fixtures on the two WASM ports in headless Chromium, on one thread, and
// checks the time target of PRD NFR-1.
//   pnpm test:browser                      # all the fixtures
//   CHROME_BIN=/path/to/chrome pnpm test:browser
// The page has no COOP and COEP headers, as most host apps.
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { harnessedDecorators } from '@harnessed-ts/core/vite'
import { createServer, type Plugin } from 'vite'
import { problemsOf, type Report } from './check.ts'

const ROOT = join(import.meta.dirname, '../..')
const LIMIT_MS = 180_000

/** The browsers of docs-app/testem.cjs: CHROME_BIN, a cloud container, and then a normal install. */
const chrome = [
  process.env.CHROME_BIN,
  '/opt/pw-browsers/chromium',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].find(path => path && existsSync(path))

type Message = Report | { error: string }

/** The page posts its report to the server, so the run needs no browser driver. */
function receiveReport(onReport: (body: Message) => void): Plugin {
  return {
    name: 'truss-report',
    configureServer(server) {
      server.middlewares.use('/report', (request, response) => {
        const chunks: Buffer[] = []
        request.on('data', (chunk: Buffer) => chunks.push(chunk))
        request.on('end', () => {
          response.end()
          onReport(JSON.parse(Buffer.concat(chunks).toString()) as Report)
        })
      })
    },
  }
}

/** The server of the page. It gives the source of the packages, not their build. */
const serverOf = (onReport: (body: Message) => void) =>
  createServer({
    root: join(import.meta.dirname, 'page'),
    configFile: false,
    logLevel: 'error',
    server: { port: 0, fs: { allow: [ROOT] } },
    resolve: {
      alias: [
        {
          find: '@truss-ts/solve-wasm/cpsat-js',
          replacement: join(ROOT, 'packages/solve-wasm/src/cpsat-js.ts'),
        },
        { find: /^@truss-ts\/([\w-]+)$/, replacement: join(ROOT, 'packages/$1/src/index.ts') },
      ],
    },
    optimizeDeps: { noDiscovery: true, exclude: ['cpsat-js', 'or-tools-wasm'] },
    plugins: [
      harnessedDecorators({ include: /\/packages\/[\w-]+\/.*\.ts$/ }),
      receiveReport(onReport),
    ],
  })

const startChrome = (browser: string, profile: string, url: string) =>
  spawn(
    browser,
    [
      '--headless',
      '--no-first-run',
      '--disable-dev-shm-usage',
      `--user-data-dir=${profile}`,
      // Chrome cannot start its sandbox as root or in a CI container.
      ...(process.env.CI || process.getuid?.() === 0 ? ['--no-sandbox'] : []),
      url,
    ],
    { stdio: 'ignore' },
  )

async function readReport(browser: string): Promise<Report> {
  let onReport!: (body: Message) => void
  const received = new Promise<Message>(resolve => (onReport = resolve))
  const server = await serverOf(onReport)
  await server.listen()
  const profile = mkdtempSync(join(tmpdir(), 'truss-chrome-'))
  const child = startChrome(browser, profile, server.resolvedUrls!.local[0]!)
  let timer
  try {
    const report = await Promise.race([
      received,
      new Promise<never>((_, reject) => {
        child.on('error', reject)
        child.on('exit', code => reject(new Error(`Chrome stopped with the code ${code}`)))
        timer = setTimeout(() => reject(new Error(`No report in ${LIMIT_MS} ms`)), LIMIT_MS)
      }),
    ])
    if ('error' in report) throw new Error(`The page failed: ${report.error}`)
    return report
  } finally {
    clearTimeout(timer)
    child.removeAllListeners('exit')
    const stopped = new Promise(resolve => child.once('exit', resolve))
    if (child.exitCode === null && child.kill()) await stopped
    await server.close()
    rmSync(profile, { recursive: true, force: true, maxRetries: 5 })
  }
}

if (!chrome) throw new Error('No Chrome. Set CHROME_BIN to the path of Chrome or Chromium')
const report = await readReport(chrome)
console.table(
  report.rows.map(({ fixture, solver, medianMs, runsMs }) => ({
    fixture,
    solver,
    medianMs,
    runs: runsMs.join(' '),
  })),
)
const problems = problemsOf(report)
for (const problem of problems) console.error(`FAIL  ${problem}`)
console.log(`browser: ${report.rows.length} rows, ${problems.length} problems`)
process.exitCode = problems.length > 0 ? 1 : 0

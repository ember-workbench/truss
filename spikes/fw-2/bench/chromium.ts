// Runs the FW-2 bench in headless Chromium and writes results/chromium.json.
//   NODE_PATH=<global node_modules with playwright> node spikes/fw-2/bench/chromium.ts
// Playwright is not a dependency of the repo. require() reads NODE_PATH; import does not.
import { mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { createServer } from 'vite'

// The part of the Playwright API that the bench uses.
interface Chromium {
  launch(): Promise<{
    newPage(): Promise<{
      on(event: 'pageerror', listener: (error: Error) => void): void
      goto(url: string): Promise<unknown>
      evaluate<T>(fn: () => T): Promise<Awaited<T>>
    }>
    close(): Promise<void>
  }>
}
const { chromium } = createRequire(import.meta.url)('playwright') as { chromium: Chromium }
const root = join(import.meta.dirname, 'page')
const server = await createServer({
  root,
  configFile: false,
  logLevel: 'error',
  server: { port: 0, fs: { allow: [join(import.meta.dirname, '..', '..', '..')] } },
  optimizeDeps: { exclude: ['cpsat-js', 'or-tools-wasm'] },
})
await server.listen()
const url = server.resolvedUrls!.local[0]!
const browser = await chromium.launch()
try {
  const page = await browser.newPage()
  page.on('pageerror', error => console.error('page error:', error))
  await page.goto(url)
  const result = await page.evaluate(() => (window as unknown as { fw2: Promise<unknown> }).fw2)
  const out = join(import.meta.dirname, '..', 'results')
  mkdirSync(out, { recursive: true })
  writeFileSync(join(out, 'chromium.json'), JSON.stringify(result, null, 2) + '\n')
  console.log(JSON.stringify(result).slice(0, 2000))
} finally {
  await browser.close()
  await server.close()
}

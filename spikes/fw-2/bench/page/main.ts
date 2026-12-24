/// <reference types="vite/client" />
// The FW-2 bench in the browser. Both ports run on the main thread, on one worker.
import { createCpsatJsPort } from '../../src/adapters/cpsat-js.ts'
import { createOrToolsWasmPort } from '../../src/adapters/or-tools-wasm.ts'
import { bench } from '../../src/bench.ts'
import type { Fixture } from '../../src/fixture.ts'

const modules = import.meta.glob<Fixture>('../../../fixtures/*.json', {
  eager: true,
  import: 'default',
})
const fixtures = Object.keys(modules)
  .sort()
  .map(key => modules[key]!)

const out = document.getElementById('out')!
declare global {
  interface Window {
    fw2: Promise<unknown>
  }
}
window.fw2 = (async () => {
  const rows = await bench([await createOrToolsWasmPort(), await createCpsatJsPort()], fixtures)
  out.textContent = JSON.stringify(rows, null, 2)
  return { runtime: navigator.userAgent, rows }
})()

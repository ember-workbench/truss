// The FW-4 explainer on or-tools-wasm, the default port (DEC-3). It reuses the FW-2 adapter.
import { createOrToolsWasmPort } from '../../fw-2/src/adapters/or-tools-wasm.ts'
import type { Explainer } from './explain.ts'

export async function createExplainer(): Promise<Explainer> {
  const port = await createOrToolsWasmPort()
  return async bytes => {
    const { status, assumptions } = await port.solve(bytes)
    return { status, assumptions }
  }
}

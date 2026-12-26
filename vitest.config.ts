import { defineConfig } from 'vitest/config'
import { harnessedDecorators } from '@harnessed-ts/core/vite'

// Vitest runs the unit tests of every package (`packages/*/tests/**/*.test.ts`). Add a
// `// @vitest-environment jsdom` line to a test file that needs a DOM.
const root = import.meta.dirname

export default defineConfig({
  resolve: {
    alias: [
      {
        find: '@truss-ts/solve-wasm/cpsat-js',
        replacement: `${root}/packages/solve-wasm/src/cpsat-js.ts`,
      },
      // A test imports the source of the other packages, not their build.
      { find: /^@truss-ts\/([\w-]+)$/, replacement: `${root}/packages/$1/src/index.ts` },
    ],
  },
  // TC39 decorators and `accessor` fields (the Harnessed harnesses).
  plugins: [harnessedDecorators({ include: /\/packages\/[\w-]+\/.*\.ts$/ })],
  test: {
    // The spikes FW-2 to FW-4 (PRD WI-2 to WI-4) are in `spikes/`.
    include: [
      'packages/*/tests/**/*.test.ts',
      'spikes/*/tests/**/*.test.ts',
      'conformance/tests/**/*.test.ts',
      'examples/*/tests/**/*.test.ts',
    ],
  },
})

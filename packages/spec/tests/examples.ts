// Reads the shared spec check examples (tests/examples/README.md).
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { SpecError } from '@truss-ts/spec'

export interface ValidExample {
  name: string
  spec: unknown
}

export type Change = { set: string; value: unknown } | { remove: string }

interface InvalidExample {
  name: string
  from: string
  change: Change[]
  errors: SpecError[]
}

const read = (file: string): unknown =>
  JSON.parse(readFileSync(join(import.meta.dirname, 'examples', file), 'utf8'))

export const valid = read('valid.json') as ValidExample[]

/** Applies the edits of an example to a copy of the spec. */
export function applyChange(spec: unknown, change: Change[]): unknown {
  let root = structuredClone(spec)
  for (const edit of change) {
    const pointer = 'set' in edit ? edit.set : edit.remove
    if (pointer === '') {
      root = 'set' in edit ? edit.value : undefined
      continue
    }
    const path = pointer
      .slice(1)
      .split('/')
      .map(part => part.replaceAll('~1', '/').replaceAll('~0', '~'))
    const last = path.pop()!
    const parent = path.reduce(
      (node, key) => (node as Record<string, unknown>)[key],
      root,
    ) as Record<string, unknown>
    if ('set' in edit) parent[last] = edit.value
    else if (last in parent) delete parent[last]
    else throw new Error(`the example has no ${pointer}`)
  }
  return root
}

export const invalid = (read('invalid.json') as InvalidExample[]).map(example => {
  const base = valid.find(({ name }) => name === example.from)
  if (!base) throw new Error(`${example.name}: no valid example ${example.from}`)
  return { ...example, spec: applyChange(base.spec, example.change) }
})

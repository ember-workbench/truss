// Reads the shared fixtures in Node. The browser bench gets them as JSON from the server.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Fixture } from './fixture.ts'

export const FIXTURES_DIR = join(import.meta.dirname, '..', '..', 'fixtures')

export function loadFixtures(): Fixture[] {
  return readdirSync(FIXTURES_DIR)
    .filter(file => file.endsWith('.json'))
    .sort()
    .map(file => JSON.parse(readFileSync(join(FIXTURES_DIR, file), 'utf8')) as Fixture)
}

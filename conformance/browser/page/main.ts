/// <reference types="vite/client" />
// Solves each fixture in the page, and sends the report to run.ts.
import { orToolsWasm, solve, type Solver } from '@truss-ts/solve-wasm'
import { cpsatJs } from '@truss-ts/solve-wasm/cpsat-js'
import type { Fixture } from '../../tests/fixtures.ts'
import { problemOf } from '../../tests/run.ts'
import type { Report, Row } from '../check.ts'

/** NFR-1: the median of 5 runs. One run is all the stages of the fixture. */
const RUNS = 5

const modules = import.meta.glob<Fixture>('../../fixtures/*.json', {
  eager: true,
  import: 'default',
})
const fixtures = Object.values(modules)

const round = (ms: number) => Math.round(ms * 10) / 10

async function rowOf(fixture: Fixture, solver: Solver): Promise<Row> {
  // This run is not in the median: it can include the load of the WASM file.
  let problem = await problemOf(solver, fixture)
  const runsMs: number[] = []
  for (let i = 0; i < RUNS; i++) {
    const started = performance.now()
    problem ??= await problemOf(solver, fixture)
    runsMs.push(round(performance.now() - started))
  }
  return {
    fixture: fixture.name,
    solver: solver.name,
    small: fixture.size !== 'real',
    problem,
    runsMs,
    medianMs: [...runsMs].sort((a, b) => a - b)[Math.floor(RUNS / 2)]!,
  }
}

async function rowsOf(): Promise<Row[]> {
  const rows: Row[] = []
  for (const fixture of fixtures)
    for (const solver of [orToolsWasm(), cpsatJs()]) rows.push(await rowOf(fixture, solver))
  return rows
}

/** The default solve must not block the page (FR-7), so a timer runs during a long solve. */
async function ticksOfSolve(): Promise<number> {
  const { spec } = fixtures.find(({ size }) => size === 'real')!
  let ticks = 0
  const timer = setInterval(() => ticks++, 5)
  await solve({ ...spec, objectives: spec.objectives.slice(-1) }).done
  clearInterval(timer)
  return ticks
}

async function report(): Promise<Report> {
  const rows = await rowsOf()
  return { crossOriginIsolated, rows, ticksBeforeOptimal: await ticksOfSolve() }
}

const send = (body: object) => fetch('/report', { method: 'POST', body: JSON.stringify(body) })
report().then(send, (error: unknown) =>
  send({ error: error instanceof Error ? (error.stack ?? error.message) : String(error) }),
)

// The report of the page, and what is wrong with it.

/** PRD NFR-1: the median time of each small fixture on one thread in headless Chromium. */
export const TARGET_MS = 100
/** PRD NFR-1: the median time of the fixture of real size, all its stages. */
export const REAL_TARGET_MS = 5000

export interface Row {
  fixture: string
  solver: string
  /** False for the fixture of real size, which has its own target. */
  small: boolean
  /** The first difference from the expected result. */
  problem: string | undefined
  runsMs: number[]
  medianMs: number
}

export interface Report {
  /** True when the page has the COOP and COEP headers. */
  crossOriginIsolated: boolean
  rows: Row[]
  /** How many times a timer of the page ran while the solve machine was solving. */
  ticksBeforeOptimal: number
}

export function problemsOf({ crossOriginIsolated, rows, ticksBeforeOptimal }: Report): string[] {
  const problems: string[] = []
  if (crossOriginIsolated)
    problems.push('The page has the COOP and COEP headers. NFR-1 is without them')
  if (ticksBeforeOptimal < 5) problems.push('The solve blocked the page')
  if (rows.length === 0) problems.push('The page solved no fixture')
  for (const row of rows) problems.push(...problemsOfRow(row))
  return problems
}

function problemsOfRow({ fixture, solver, small, problem, medianMs }: Row): string[] {
  const problems: string[] = []
  if (problem) problems.push(`${fixture} on ${solver}: ${problem}`)
  const targetMs = small ? TARGET_MS : REAL_TARGET_MS
  if (medianMs > targetMs)
    problems.push(
      `${fixture} on ${solver}: the median is ${medianMs} ms, and the target is ${targetMs} ms`,
    )
  return problems
}

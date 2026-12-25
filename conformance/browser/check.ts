// The report of the page, and what is wrong with it.

/** PRD NFR-1: the median time of each small fixture on one thread in headless Chromium. */
export const TARGET_MS = 100

export interface Row {
  fixture: string
  solver: string
  /** NFR-1 has a target for the small fixtures only. The owner sets the target of the real size. */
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
  for (const { fixture, solver, small, problem, medianMs } of rows) {
    if (problem) problems.push(`${fixture} on ${solver}: ${problem}`)
    if (small && medianMs > TARGET_MS)
      problems.push(
        `${fixture} on ${solver}: the median is ${medianMs} ms, and the target is ${TARGET_MS} ms`,
      )
  }
  return problems
}

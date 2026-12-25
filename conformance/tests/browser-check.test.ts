// The check of the browser run (PRD NFR-1): it reads the report of the page.
import { describe, expect, it } from 'vitest'
import { problemsOf, TARGET_MS, type Report, type Row } from '../browser/check.ts'

const row = (change: Partial<Row> = {}): Row => ({
  fixture: 'knapsack',
  solver: 'or-tools-wasm',
  small: true,
  problem: undefined,
  runsMs: [9, 8, 200, 7, 9],
  medianMs: 9,
  ...change,
})
const report = (change: Partial<Report> = {}): Report => ({
  crossOriginIsolated: false,
  rows: [row()],
  ticksBeforeOptimal: 40,
  ...change,
})

describe('problemsOf', () => {
  it('accepts a small fixture with a median at the target or below it', () => {
    expect(problemsOf(report())).toEqual([])
    expect(problemsOf(report({ rows: [row({ medianMs: TARGET_MS })] }))).toEqual([])
  })

  it('names a small fixture that is slower than the target', () => {
    expect(problemsOf(report({ rows: [row({ medianMs: 101 })] }))).toEqual([
      'knapsack on or-tools-wasm: the median is 101 ms, and the target is 100 ms',
    ])
  })

  it('has no target for the fixture of real size, until the owner sets it', () => {
    const rows = [row(), row({ fixture: 'catering-week', small: false, medianMs: 9000 })]
    expect(problemsOf(report({ rows }))).toEqual([])
  })

  it('names a wrong result', () => {
    const rows = [row({ problem: 'the scores are [1], and the fixture expects [2]' })]
    expect(problemsOf(report({ rows }))).toEqual([
      'knapsack on or-tools-wasm: the scores are [1], and the fixture expects [2]',
    ])
  })

  it('refuses a page with COOP and COEP headers, a blocked page and an empty report', () => {
    expect(problemsOf(report({ crossOriginIsolated: true }))[0]).toContain('COOP and COEP')
    expect(problemsOf(report({ ticksBeforeOptimal: 0 }))[0]).toContain('blocked the page')
    expect(problemsOf(report({ rows: [] }))[0]).toContain('no fixture')
  })
})

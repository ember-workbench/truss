// The check of the browser run (PRD NFR-1): it reads the report of the page.
import { describe, expect, it } from 'vitest'
import { problemsOf, REAL_TARGET_MS, TARGET_MS, type Report, type Row } from '../browser/check.ts'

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

  it('has a target of 5 seconds for the fixture of real size', () => {
    const week = (medianMs: number) =>
      problemsOf(report({ rows: [row({ fixture: 'catering-week', small: false, medianMs })] }))
    expect(week(REAL_TARGET_MS)).toEqual([])
    expect(week(5001)).toEqual([
      'catering-week on or-tools-wasm: the median is 5001 ms, and the target is 5000 ms',
    ])
  })

  it('names a wrong result', () => {
    const rows = [row({ problem: 'the scores are [1], and the fixture expects [2]' })]
    expect(problemsOf(report({ rows }))).toEqual([
      'knapsack on or-tools-wasm: the scores are [1], and the fixture expects [2]',
    ])
  })

  it('names each problem: first those of the page, and then those of each row', () => {
    const rows = [
      row({ problem: 'the status is TIMEOUT', medianMs: 200 }),
      row(),
      row({ fixture: 'catering-week', solver: 'cpsat-js', small: false, medianMs: 6000 }),
    ]
    expect(problemsOf({ crossOriginIsolated: true, rows, ticksBeforeOptimal: 4 })).toEqual([
      'The page has the COOP and COEP headers. NFR-1 is without them',
      'The solve blocked the page',
      'knapsack on or-tools-wasm: the status is TIMEOUT',
      'knapsack on or-tools-wasm: the median is 200 ms, and the target is 100 ms',
      'catering-week on cpsat-js: the median is 6000 ms, and the target is 5000 ms',
    ])
    expect(problemsOf(report({ ticksBeforeOptimal: 5 }))).toEqual([])
  })

  it('refuses a page with COOP and COEP headers, a blocked page and an empty report', () => {
    expect(problemsOf(report({ crossOriginIsolated: true }))[0]).toContain('COOP and COEP')
    expect(problemsOf(report({ ticksBeforeOptimal: 0 }))[0]).toContain('blocked the page')
    expect(problemsOf(report({ rows: [] }))[0]).toContain('no fixture')
  })
})

// The spike-only fixture form of spikes/fixtures/README.md.

export type Term = [name: string, coefficient: number]

export interface Fixture {
  name: string
  description: string
  vars: { name: string; min: number; max: number }[]
  groups: string[]
  constraints: (
    | { group?: string; linear: { terms: Term[]; op: '<=' | '>=' | '=='; rhs: number } }
    | { group?: string; allDifferent: string[] }
  )[]
  objectives: { name: string; sense: 'minimize' | 'maximize'; terms: Term[] }[]
  hint?: Record<string, number>
  expect: { status: Status; scores?: number[]; conflicts?: string[][] }
}

export type Status = 'UNKNOWN' | 'MODEL_INVALID' | 'FEASIBLE' | 'INFEASIBLE' | 'OPTIMAL'

/** The names of the CP-SAT status enum, by number. Both ports use the same numbers. */
export const STATUS_NAMES: Status[] = [
  'UNKNOWN',
  'MODEL_INVALID',
  'FEASIBLE',
  'INFEASIBLE',
  'OPTIMAL',
]

export function statusName(status: number | string | undefined): Status {
  if (typeof status === 'string') return status as Status
  return STATUS_NAMES[status ?? 0] ?? 'UNKNOWN'
}

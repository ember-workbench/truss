// The FW-4 explain solve: no objective, one worker, and the group literals as assumptions.
// The conflict set is the groups of sufficient_assumptions_for_infeasibility.
import { compileStage, type AllDifferentForm } from '../../fw-2/src/compile.ts'
import type { Fixture, Status } from '../../fw-2/src/fixture.ts'

export interface ExplainResult {
  status: Status
  /** The variable indexes in sufficient_assumptions_for_infeasibility. */
  assumptions: number[]
}

/** Solves the bytes of one CpModelProto on one worker. */
export type Explainer = (bytes: Uint8Array) => Promise<ExplainResult>

/** The group literals come after the variables, in group order (see compile.ts). */
export const groupOfLiteral = (fixture: Fixture, literal: number): string => {
  const group = fixture.groups[literal - fixture.vars.length]
  if (group === undefined) throw new Error(`${fixture.name}: ${literal} is not a group literal`)
  return group
}

/** Solves the fixture with no objective and only the given groups as assumptions. */
export function solveWithAssumptions(
  explain: Explainer,
  fixture: Fixture,
  groups: string[],
  allDifferent: AllDifferentForm = 'native',
): Promise<ExplainResult> {
  const bytes = compileStage({ ...fixture, objectives: [] }, 0, [], {
    allDifferent,
    assumptions: groups,
  })
  return explain(bytes)
}

/** The conflict set of an infeasible fixture, as sorted group names. */
export async function conflictSet(
  explain: Explainer,
  fixture: Fixture,
  allDifferent: AllDifferentForm = 'native',
): Promise<string[]> {
  const result = await solveWithAssumptions(explain, fixture, fixture.groups, allDifferent)
  if (result.status !== 'INFEASIBLE')
    throw new Error(`${fixture.name}: expected INFEASIBLE, got ${result.status}`)
  return result.assumptions.map(literal => groupOfLiteral(fixture, literal)).sort()
}

export interface ConflictReport {
  fixture: string
  port: string
  groups: number
  set: string[]
  size: number
  expected: boolean
  /** For each member: the status of the solve with the set less that member. */
  removals: Record<string, Status>
  irreducible: boolean
}

/** The size of the conflict set and the irreducible check, for the spike report. */
export async function reportConflict(
  port: string,
  explain: Explainer,
  fixture: Fixture,
  allDifferent: AllDifferentForm,
): Promise<ConflictReport> {
  const set = await conflictSet(explain, fixture, allDifferent)
  const removals: Record<string, Status> = {}
  for (const member of set) {
    const rest = set.filter(group => group !== member)
    removals[member] = (await solveWithAssumptions(explain, fixture, rest, allDifferent)).status
  }
  return {
    fixture: fixture.name,
    port,
    groups: fixture.groups.length,
    set,
    size: set.length,
    expected: (fixture.expect.conflicts ?? []).some(c => c.join() === set.join()),
    removals,
    irreducible: Object.values(removals).every(s => s === 'OPTIMAL' || s === 'FEASIBLE'),
  }
}

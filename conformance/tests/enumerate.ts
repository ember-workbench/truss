// Finds the result of a small spec with no solver: it reads each plan. The conformance test uses
// it as an independent source for the expected results.
import type { Constraint, Spec, Term } from '@truss-ts/spec'
import type { Relaxation } from './fixtures.ts'

type Plan = Map<string, number>

const sum = (terms: Term[], plan: Plan) =>
  terms.reduce((total, term) => total + term.coeff * plan.get(term.var)!, 0)

function holds(constraint: Constraint, plan: Plan): boolean {
  if ('allDifferent' in constraint) {
    const values = constraint.allDifferent.map(name => plan.get(name)!)
    return new Set(values).size === values.length
  }
  const { terms, op, rhs } = constraint.linear
  const value = sum(terms, plan)
  return op === '<=' ? value <= rhs : op === '>=' ? value >= rhs : value === rhs
}

const namesOf = (constraint: Constraint) =>
  'linear' in constraint ? constraint.linear.terms.map(term => term.var) : constraint.allDifferent

/** Calls `visit` for each plan that keeps the groups `on`, until `visit` returns true. */
function eachPlan(spec: Spec, on: string[], visit: (plan: Plan) => boolean): void {
  // A constraint can fail as soon as its last variable has a value.
  const position = new Map(spec.variables.map(({ name }, i) => [name, i]))
  const checks: Constraint[][] = spec.variables.map(() => [])
  for (const group of spec.groups)
    if (on.includes(group.key))
      for (const constraint of group.constraints)
        checks[Math.max(...namesOf(constraint).map(name => position.get(name)!))]!.push(constraint)
  const plan: Plan = new Map()
  const step = (i: number): boolean => {
    const variable = spec.variables[i]
    if (!variable) return visit(plan)
    for (let value = variable.min; value <= variable.max; value++) {
      plan.set(variable.name, value)
      if (checks[i]!.every(constraint => holds(constraint, plan)) && step(i + 1)) return true
    }
    return false
  }
  step(0)
}

/** The best score of each stage with the groups `on`, or undefined when no plan exists. */
export function solve(spec: Spec, on: string[]): number[] | undefined {
  let best: number[] | undefined
  eachPlan(spec, on, plan => {
    const scores = spec.objectives.map(({ terms }) => sum(terms, plan))
    if (!best || isBetter(spec, scores, best)) best = scores
    return spec.objectives.length === 0
  })
  return best
}

/** The first stage with a different score decides. */
function isBetter(spec: Spec, scores: number[], best: number[]): boolean {
  const stage = scores.findIndex((score, i) => score !== best[i])
  if (stage === -1) return false
  const less = scores[stage]! < best[stage]!
  return spec.objectives[stage]!.sense === 'minimize' ? less : !less
}

/** Each irreducible conflict set: soft groups that cannot all hold with the hard groups. */
export function conflictSets(spec: Spec): string[][] {
  const hard = spec.groups.filter(group => group.hard).map(({ key }) => key)
  const soft = spec.groups
    .filter(group => !group.hard)
    .map(({ key }) => key)
    .sort()
  const feasible = (keys: string[]) => {
    let found = false
    eachPlan(spec, [...hard, ...keys], () => (found = true))
    return found
  }
  const subsets = Array.from({ length: 2 ** soft.length }, (_, bits) =>
    soft.filter((_, i) => bits & (1 << i)),
  ).sort((a, b) => a.length - b.length)
  const conflicts: string[][] = []
  for (const subset of subsets) {
    const hasSmaller = conflicts.some(conflict => conflict.every(key => subset.includes(key)))
    if (!hasSmaller && !feasible(subset)) conflicts.push(subset)
  }
  return conflicts
}

/**
 * Each possible result of Relax (PRD FR-9). A step turns off the group with the lowest priority of a
 * conflict set. A solver can give each of the conflict sets, so each one is a different first step.
 */
export function relaxations(spec: Spec, steps: string[] = []): Relaxation[] {
  const left = { ...spec, groups: spec.groups.filter(({ key }) => !steps.includes(key)) }
  const scores = solve(
    left,
    left.groups.map(({ key }) => key),
  )
  if (scores) return [{ steps, status: 'OPTIMAL', scores }]
  const conflicts = conflictSets(left)
  if (conflicts.some(conflict => conflict.length === 0))
    return [{ steps, status: 'INFEASIBLE', scores: [] }]
  const priority = new Map(spec.groups.map(({ key, priority }) => [key, priority]))
  const lowest = conflicts.map(conflict =>
    conflict.reduce((a, b) => (priority.get(b)! < priority.get(a)! ? b : a)),
  )
  return [...new Set(lowest)].flatMap(key => relaxations(spec, [...steps, key]))
}

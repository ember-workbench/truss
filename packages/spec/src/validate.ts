import { checkPredicate } from './expression-check'
import { append, checkSchema, type Schema, type SpecError } from './schema-check'
import specSchema from './spec-v1.schema.json'
import type { InputType, Pipeline, Rule, Spec, Term } from './types'

/** The JSON Schema of spec v1 (draft 2020-12). */
export const schema = specSchema as Schema

/** The spec versions that this validator knows. */
const KNOWN_VERSIONS: unknown[] = [1]

/** A spec that the validator refuses. `errors` has each error with its JSON pointer. */
export class InvalidSpecError extends Error {
  override name = 'InvalidSpecError'
  constructor(readonly errors: SpecError[]) {
    super(
      `The spec is not valid:\n${errors
        .map(({ pointer, message }) => `- ${pointer === '' ? 'the spec' : pointer} ${message}`)
        .join('\n')}`,
    )
  }
}

/**
 * All the errors of a spec, or an empty list for a valid spec. The checks of names and types run
 * only on a spec that the schema accepts.
 */
export function validateSpec(spec: unknown): SpecError[] {
  // The schema of v1 says nothing about a spec of another version, so this error stands alone.
  if (
    typeof spec === 'object' &&
    spec !== null &&
    !Array.isArray(spec) &&
    'version' in spec &&
    !KNOWN_VERSIONS.includes(spec.version)
  ) {
    const known = KNOWN_VERSIONS.join(', ')
    return [
      {
        pointer: '/version',
        message: `is not a known spec version. The known versions are: ${known}`,
      },
    ]
  }
  const errors = checkSchema(schema, spec)
  return errors.length > 0 ? errors : checkNames(spec as Spec)
}

/** Throws InvalidSpecError for a spec that is not valid. */
export function assertSpec(spec: unknown): asserts spec is Spec {
  const errors = validateSpec(spec)
  if (errors.length > 0) throw new InvalidSpecError(errors)
}

/** The checks that a JSON Schema cannot write: unique names, and names that must exist. */
function checkNames(spec: Spec): SpecError[] {
  const errors: SpecError[] = []
  const fail = (pointer: string, message: string) => errors.push({ pointer, message })

  /** Checks that each name is unique, and gives the set of names. */
  const unique = (names: string[], pointer: (i: number) => string) => {
    const seen = new Set<string>()
    names.forEach((name, i) => {
      if (seen.has(name)) fail(pointer(i), `is not unique: ${JSON.stringify(name)}`)
      seen.add(name)
    })
    return seen
  }
  const exists = (names: Set<string>, name: string, pointer: string, what: string) => {
    if (!names.has(name)) fail(pointer, `${what}: ${JSON.stringify(name)}`)
  }

  const variables = unique(
    spec.variables.map(({ name }) => name),
    i => `/variables/${i}/name`,
  )
  spec.variables.forEach(({ min, max }, i) => {
    if (min > max) fail(`/variables/${i}`, 'has a "min" that is more than its "max"')
  })
  const variable = (name: string, pointer: string) =>
    exists(variables, name, pointer, 'names a variable that does not exist')
  const terms = (list: Term[], pointer: string) =>
    list.forEach((term, i) => variable(term.var, `${pointer}/${i}/var`))

  unique(
    spec.groups.map(({ key }) => key),
    i => `/groups/${i}/key`,
  )
  spec.groups.forEach((group, g) =>
    group.constraints.forEach((constraint, c) => {
      const at = `/groups/${g}/constraints/${c}`
      if ('linear' in constraint) terms(constraint.linear.terms, `${at}/linear/terms`)
      else constraint.allDifferent.forEach((name, i) => variable(name, `${at}/allDifferent/${i}`))
    }),
  )

  unique(
    spec.objectives.map(({ name }) => name),
    i => `/objectives/${i}/name`,
  )
  spec.objectives.forEach((objective, i) => terms(objective.terms, `/objectives/${i}/terms`))

  const checkRule = (rule: Rule, at: string) => {
    if (rule.events.length === 0 && rule.cron === undefined)
      fail(at, 'has no event and no "cron", so it never fires')
    unique(
      rule.inputs.map(({ name }) => name),
      i => `${at}/inputs/${i}/name`,
    )
    const inputs = new Map<string, InputType>(rule.inputs.map(({ name, type }) => [name, type]))
    append(errors, checkPredicate(rule.predicate.ast, inputs, `${at}/predicate/ast`))
  }
  const rules = spec.rules ?? []
  unique(
    rules.map(({ key }) => key),
    i => `/rules/${i}/key`,
  )
  rules.forEach((rule, i) => checkRule(rule, `/rules/${i}`))

  const checkPipeline = (pipeline: Pipeline, at: string) => {
    const steps = unique(
      pipeline.steps.map(({ key }) => key),
      i => `${at}/steps/${i}/key`,
    )
    const measures = new Set<string>()
    pipeline.steps.forEach((step, s) => {
      unique(
        step.variants.map(({ key }) => key),
        i => `${at}/steps/${s}/variants/${i}/key`,
      )
      for (const variant of step.variants)
        for (const measure of Object.keys(variant.measures)) measures.add(measure)
    })
    pipeline.edges.forEach((edge, i) => {
      for (const end of ['from', 'to'] as const)
        exists(steps, edge[end], `${at}/edges/${i}/${end}`, 'names a step that does not exist')
    })
    for (const list of ['budgets', 'objectives'] as const)
      pipeline[list].forEach(({ measure }, i) =>
        exists(
          measures,
          measure,
          `${at}/${list}/${i}/measure`,
          'names a measure that no variant has',
        ),
      )
  }
  const pipelines = spec.pipelines ?? []
  unique(
    pipelines.map(({ key }) => key),
    i => `/pipelines/${i}/key`,
  )
  pipelines.forEach((pipeline, i) => checkPipeline(pipeline, `/pipelines/${i}`))
  return errors
}

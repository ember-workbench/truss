import { checkPredicate } from './expression-check'
import { checkSchema, type Schema, type SpecError } from './schema-check'
import specSchema from './spec-v1.schema.json'
import type { Constraint, InputType, Pipeline, Rule, Spec, Term } from './types'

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
  if (hasOtherVersion(spec)) {
    const known = KNOWN_VERSIONS.join(', ')
    return [
      {
        pointer: '/version',
        message: `is not a known spec version. The known versions are: ${known}`,
      },
    ]
  }
  const errors = checkSchema(schema, spec)
  return errors.length > 0 ? errors : new NameCheck().run(spec as Spec)
}

const hasOtherVersion = (spec: unknown) =>
  typeof spec === 'object' &&
  spec !== null &&
  !Array.isArray(spec) &&
  'version' in spec &&
  !KNOWN_VERSIONS.includes(spec.version)

/** Throws InvalidSpecError for a spec that is not valid. */
export function assertSpec(spec: unknown): asserts spec is Spec {
  const errors = validateSpec(spec)
  if (errors.length > 0) throw new InvalidSpecError(errors)
}

/** The checks that a JSON Schema cannot write: unique names, and names that must exist. */
class NameCheck {
  readonly #errors: SpecError[] = []
  #variables = new Set<string>()

  run(spec: Spec): SpecError[] {
    this.#checkVariables(spec)
    this.#checkGroups(spec)
    this.#checkObjectives(spec)
    this.#checkRules(spec.rules ?? [])
    this.#checkPipelines(spec.pipelines ?? [])
    return this.#errors
  }

  #fail(pointer: string, message: string): void {
    this.#errors.push({ pointer, message })
  }

  /** Checks that each name is unique, and gives the set of names. */
  #unique(names: string[], pointer: (i: number) => string): Set<string> {
    const seen = new Set<string>()
    names.forEach((name, i) => {
      if (seen.has(name)) this.#fail(pointer(i), `is not unique: ${JSON.stringify(name)}`)
      seen.add(name)
    })
    return seen
  }

  #exists(names: Set<string>, name: string, pointer: string, what: string): void {
    if (!names.has(name)) this.#fail(pointer, `${what}: ${JSON.stringify(name)}`)
  }

  #checkVariable(name: string, pointer: string): void {
    this.#exists(this.#variables, name, pointer, 'names a variable that does not exist')
  }

  #checkTerms(terms: Term[], pointer: string): void {
    terms.forEach((term, i) => this.#checkVariable(term.var, `${pointer}/${i}/var`))
  }

  #checkVariables({ variables }: Spec): void {
    this.#variables = this.#unique(
      variables.map(({ name }) => name),
      i => `/variables/${i}/name`,
    )
    variables.forEach(({ min, max }, i) => {
      if (min > max) this.#fail(`/variables/${i}`, 'has a "min" that is more than its "max"')
    })
  }

  #checkGroups({ groups }: Spec): void {
    this.#unique(
      groups.map(({ key }) => key),
      i => `/groups/${i}/key`,
    )
    groups.forEach(({ constraints }, g) =>
      constraints.forEach((item, c) =>
        this.#checkConstraint(item, `/groups/${g}/constraints/${c}`),
      ),
    )
  }

  #checkConstraint(item: Constraint, at: string): void {
    if ('linear' in item) this.#checkTerms(item.linear.terms, `${at}/linear/terms`)
    else
      item.allDifferent.forEach((name, i) => this.#checkVariable(name, `${at}/allDifferent/${i}`))
  }

  #checkObjectives({ objectives }: Spec): void {
    this.#unique(
      objectives.map(({ name }) => name),
      i => `/objectives/${i}/name`,
    )
    objectives.forEach(({ terms }, i) => this.#checkTerms(terms, `/objectives/${i}/terms`))
  }

  #checkRules(rules: Rule[]): void {
    this.#unique(
      rules.map(({ key }) => key),
      i => `/rules/${i}/key`,
    )
    rules.forEach((rule, i) => this.#checkRule(rule, `/rules/${i}`))
  }

  #checkRule(rule: Rule, at: string): void {
    if (rule.events.length === 0 && rule.cron === undefined)
      this.#fail(at, 'has no event and no "cron", so it never fires')
    this.#unique(
      rule.inputs.map(({ name }) => name),
      i => `${at}/inputs/${i}/name`,
    )
    const inputs = new Map<string, InputType>(rule.inputs.map(({ name, type }) => [name, type]))
    const errors = checkPredicate(rule.predicate.ast, inputs, `${at}/predicate/ast`)
    // A loop, because a spread of very many errors is too many arguments.
    for (const error of errors) this.#errors.push(error)
  }

  #checkPipelines(pipelines: Pipeline[]): void {
    this.#unique(
      pipelines.map(({ key }) => key),
      i => `/pipelines/${i}/key`,
    )
    pipelines.forEach((pipeline, i) => this.#checkPipeline(pipeline, `/pipelines/${i}`))
  }

  #checkPipeline(pipeline: Pipeline, at: string): void {
    const steps = this.#unique(
      pipeline.steps.map(({ key }) => key),
      i => `${at}/steps/${i}/key`,
    )
    const measures = new Set<string>()
    pipeline.steps.forEach((step, s) => {
      this.#unique(
        step.variants.map(({ key }) => key),
        i => `${at}/steps/${s}/variants/${i}/key`,
      )
      for (const variant of step.variants)
        for (const measure of Object.keys(variant.measures)) measures.add(measure)
    })
    pipeline.edges.forEach((edge, i) => {
      for (const end of ['from', 'to'] as const)
        this.#exists(
          steps,
          edge[end],
          `${at}/edges/${i}/${end}`,
          'names a step that does not exist',
        )
    })
    this.#checkMeasures(pipeline, at, measures)
  }

  #checkMeasures(pipeline: Pipeline, at: string, measures: Set<string>): void {
    for (const list of ['budgets', 'objectives'] as const)
      pipeline[list].forEach(({ measure }, i) =>
        this.#exists(
          measures,
          measure,
          `${at}/${list}/${i}/measure`,
          'names a measure that no variant has',
        ),
      )
  }
}

/**
 * The version of the JSON spec of a Truss model. The TypeScript and Ruby runtimes each compile
 * the spec, so a change of its format needs a new version and a migration.
 */
export const SPEC_VERSION = 1

export { assertSpec, InvalidSpecError, schema, validateSpec } from './validate'
export type { Schema, SpecError } from './schema-check'
export type {
  Constraint,
  Expression,
  ExpressionLanguage,
  Group,
  InputType,
  Objective,
  Pipeline,
  Rule,
  Sense,
  Spec,
  Term,
  Variable,
  Variant,
} from './types'

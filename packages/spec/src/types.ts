// The TypeScript types of spec v1. The JSON Schema (spec-v1.schema.json) is the source of truth.

export interface Spec {
  version: 1
  variables: Variable[]
  groups: Group[]
  /** The stages, in order. Each stage locks the score of the stage before it. */
  objectives: Objective[]
  rules?: Rule[]
  pipelines?: Pipeline[]
}

/** An integer variable. A boolean is a variable from 0 to 1. */
export interface Variable {
  name: string
  min: number
  max: number
  label?: string
}

export interface Term {
  var: string
  coeff: number
}

/** A rule group. Truss relaxes the group with the lowest priority first, and never a hard group. */
export interface Group {
  key: string
  label?: string
  priority: number
  hard: boolean
  /** The syntax in which the editor shows the expressions. */
  language?: ExpressionLanguage
  constraints: Constraint[]
}

export type Constraint =
  { linear: { terms: Term[]; op: '<=' | '>=' | '=='; rhs: number } } | { allDifferent: string[] }

export type Sense = 'minimize' | 'maximize'

export interface Objective {
  name: string
  sense: Sense
  terms: Term[]
}

export type ExpressionLanguage = 'benchdog' | 'cel' | 'jdm'

/** The one AST of the Benchdog, CEL and JDM expressions. */
export type Expression =
  | { kind: 'lit'; value: number | string | boolean }
  | { kind: 'var'; name: string }
  | {
      kind: 'cmp'
      op: '==' | '!=' | '<' | '<=' | '>' | '>='
      left: Expression
      right: Expression
    }
  | { kind: 'and' | 'or'; items: Expression[] }
  | { kind: 'not'; item: Expression }
  | { kind: 'arith'; op: '+' | '-' | '*' | '/'; left: Expression; right: Expression }
  | { kind: 'in'; item: Expression; list: Expression[] }
  | { kind: 'cond'; test: Expression; then: Expression; else: Expression }

export type InputType = 'number' | 'string' | 'boolean'

/** A reactive rule: an event or a schedule, a condition and the actions. */
export interface Rule {
  key: string
  label?: string
  events: string[]
  cron?: string
  recordType: string
  scopes: string[]
  /** The inputs of the predicate. Each run must give a value for each input. */
  inputs: { name: string; type: InputType }[]
  predicate: { language?: ExpressionLanguage; ast: Expression }
  actions: { name: string; params?: Record<string, unknown> }[]
  oncePerRecord: boolean
}

/** A step graph. The solver picks one variant for each step. */
export interface Pipeline {
  key: string
  label?: string
  steps: { key: string; label?: string; variants: Variant[] }[]
  edges: { from: string; to: string }[]
  /** A limit on the sum of a measure along the graph. A quality floor is a `min`. */
  budgets: { measure: string; min?: number; max?: number }[]
  objectives: { measure: string; sense: Sense }[]
}

export interface Variant {
  key: string
  label?: string
  measures: Record<string, number>
  needs?: string[]
}

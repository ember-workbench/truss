// The one expression AST of spike FW-3. Each front end parses its syntax to this AST and
// prints this AST in its syntax. `and` and `or` are n-ary and flat: the parsers merge nested
// items of the same kind.

export type Literal = number | string | boolean | null

export type Expr =
  | { kind: 'lit'; value: Literal }
  | { kind: 'var'; name: string }
  | { kind: 'cmp'; op: CmpOp; left: Expr; right: Expr }
  | { kind: 'and' | 'or'; items: Expr[] }
  | { kind: 'not'; item: Expr }
  | { kind: 'arith'; op: ArithOp; left: Expr; right: Expr }
  | { kind: 'in'; item: Expr; list: Expr[] }
  | { kind: 'cond'; test: Expr; then: Expr; else: Expr }

export type CmpOp = '==' | '!=' | '<' | '<=' | '>' | '>='
export type ArithOp = '+' | '-' | '*' | '/'
export type Kind = Expr['kind']

export const CMP_OPS: CmpOp[] = ['==', '!=', '<=', '>=', '<', '>']
export const ARITH_OPS: ArithOp[] = ['+', '-', '*', '/']

/** A construct that a language cannot write. FW-3 lists each of these. */
export class Unwritable extends Error {
  constructor(
    readonly language: string,
    readonly construct: string,
  ) {
    super(`${language} cannot write ${construct}`)
  }
}

/** Joins nested `and` (or `or`) items into one flat list. */
export function junction(kind: 'and' | 'or', items: Expr[]): Expr {
  const flat = items.flatMap(item => (item.kind === kind ? item.items : [item]))
  return { kind, items: flat }
}

/** The kinds that an expression uses, for the list of constructs that a language cannot write. */
export function kindsOf(expr: Expr, out = new Set<Kind>()): Set<Kind> {
  out.add(expr.kind)
  switch (expr.kind) {
    case 'cmp':
    case 'arith':
      kindsOf(expr.left, out)
      kindsOf(expr.right, out)
      break
    case 'and':
    case 'or':
      expr.items.forEach(item => kindsOf(item, out))
      break
    case 'not':
      kindsOf(expr.item, out)
      break
    case 'in':
      kindsOf(expr.item, out)
      expr.list.forEach(item => kindsOf(item, out))
      break
    case 'cond':
      kindsOf(expr.test, out)
      kindsOf(expr.then, out)
      kindsOf(expr.else, out)
      break
  }
  return out
}

export type Inputs = Record<string, Literal>

/** A front end: one syntax, with a parser, a printer and its own engine. */
export interface Language {
  name: 'benchdog' | 'cel' | 'jdm'
  parse(source: string): Expr
  /** Throws Unwritable for a construct that the syntax cannot write. */
  print(expr: Expr): string
  /** Evaluates the source with the engine of the language. */
  evaluate(source: string, inputs: Inputs): unknown
}

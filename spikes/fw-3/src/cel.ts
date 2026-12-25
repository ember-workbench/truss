// CEL. The parser and the engine are @marcbachmann/cel-js. cel-js reads a JS number as a CEL
// double. A comparison of an int and a double works, but arithmetic does not: `guests + 1`
// with a JS number has no overload. So the printer writes each number as a double (`2.0`),
// and the parser reads an int literal as a number.
import { evaluate as celEvaluate, parse as celParse, type ASTNode } from '@marcbachmann/cel-js'
import {
  ARITH_OPS,
  CMP_OPS,
  junction,
  type ArithOp,
  type CmpOp,
  type Expr,
  type Language,
  type Literal,
} from './ast.ts'

const value = (raw: unknown): Literal => {
  if (typeof raw === 'bigint') return Number(raw)
  if (raw === null || ['number', 'string', 'boolean'].includes(typeof raw)) return raw as Literal
  throw new Error(`cel: the spike does not read the value ${String(raw)}`)
}

function fromNode(node: ASTNode): Expr {
  const { op } = node
  const args = node.args as unknown
  const list = Array.isArray(args) ? (args as ASTNode[]) : []
  if (op === 'value') return { kind: 'lit', value: value(args) }
  if (op === 'id') return { kind: 'var', name: args as string }
  if (op === '&&') return junction('and', list.map(fromNode))
  if (op === '||') return junction('or', list.map(fromNode))
  if (op === '!_') return { kind: 'not', item: fromNode(args as ASTNode) }
  if (op === '-_') {
    const item = fromNode(args as ASTNode)
    if (item.kind === 'lit' && typeof item.value === 'number')
      return { kind: 'lit', value: -item.value }
    return { kind: 'arith', op: '-', left: { kind: 'lit', value: 0 }, right: item }
  }
  if (CMP_OPS.includes(op as CmpOp))
    return { kind: 'cmp', op: op as CmpOp, left: fromNode(list[0]!), right: fromNode(list[1]!) }
  if (ARITH_OPS.includes(op as ArithOp))
    return {
      kind: 'arith',
      op: op as ArithOp,
      left: fromNode(list[0]!),
      right: fromNode(list[1]!),
    }
  if (op === 'in') {
    const target = list[1]!
    if (target.op !== 'list') throw new Error('cel: the spike reads `in` with a list literal only')
    return { kind: 'in', item: fromNode(list[0]!), list: (target.args as ASTNode[]).map(fromNode) }
  }
  if (op === '?:')
    return {
      kind: 'cond',
      test: fromNode(list[0]!),
      then: fromNode(list[1]!),
      else: fromNode(list[2]!),
    }
  throw new Error(`cel: the spike does not read ${op}`)
}

const literal = (v: Literal) =>
  typeof v === 'number'
    ? Number.isInteger(v)
      ? `${v}.0`
      : String(v)
    : v === null
      ? 'null'
      : JSON.stringify(v)

/** Each item that is not a literal or a variable gets parentheses. */
const wrap = (expr: Expr) =>
  expr.kind === 'lit' || expr.kind === 'var' ? print(expr) : `(${print(expr)})`

function print(expr: Expr): string {
  switch (expr.kind) {
    case 'lit':
      return literal(expr.value)
    case 'var':
      return expr.name
    case 'cmp':
    case 'arith':
      return `${wrap(expr.left)} ${expr.op} ${wrap(expr.right)}`
    case 'and':
      return expr.items.map(wrap).join(' && ')
    case 'or':
      return expr.items.map(wrap).join(' || ')
    case 'not':
      return `!${wrap(expr.item)}`
    case 'in':
      return `${wrap(expr.item)} in [${expr.list.map(print).join(', ')}]`
    case 'cond':
      return `${wrap(expr.test)} ? ${wrap(expr.then)} : ${wrap(expr.else)}`
  }
}

export const cel: Language = {
  name: 'cel',
  parse: source => fromNode(celParse(source).ast),
  print,
  evaluate(source, inputs) {
    const result: unknown = celEvaluate(source, inputs)
    return typeof result === 'bigint' ? Number(result) : result
  },
}

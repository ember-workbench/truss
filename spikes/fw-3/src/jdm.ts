// GoRules JDM: the ZEN expression language of a decision-table cell or an expression node.
// The engine is @gorules/zen-engine. It has no JS parser, so the spike has a small parser for
// the subset of the AST: literals, names, `and`, `or`, `not`, comparisons, `+ - * /`,
// `x in [..]` and `a ? b : c`.
import { evaluateExpressionSync } from '@gorules/zen-engine'
import {
  junction,
  type ArithOp,
  type CmpOp,
  type Expr,
  type Language,
  type Literal,
} from './ast.ts'

type Token =
  | { type: 'num'; value: number }
  | { type: 'str'; value: string }
  | { type: 'name'; value: string }
  | { type: 'op'; value: string }

const OPS = [
  '==',
  '!=',
  '<=',
  '>=',
  '<',
  '>',
  '+',
  '-',
  '*',
  '/',
  '?',
  ':',
  '(',
  ')',
  '[',
  ']',
  ',',
]

function tokenize(source: string): Token[] {
  const tokens: Token[] = []
  let i = 0
  while (i < source.length) {
    const c = source[i]!
    if (/\s/.test(c)) {
      i++
    } else if (/[0-9]/.test(c)) {
      const m = /^[0-9]+(\.[0-9]+)?/.exec(source.slice(i))!
      tokens.push({ type: 'num', value: Number(m[0]) })
      i += m[0].length
    } else if (c === '"' || c === "'") {
      const end = source.indexOf(c, i + 1)
      if (end === -1) throw new Error('jdm: a string has no end')
      tokens.push({ type: 'str', value: source.slice(i + 1, end) })
      i = end + 1
    } else if (/[A-Za-z_$]/.test(c)) {
      const m = /^[A-Za-z_$][\w$.]*/.exec(source.slice(i))!
      tokens.push({ type: 'name', value: m[0] })
      i += m[0].length
    } else {
      const op = OPS.find(o => source.startsWith(o, i))
      if (op === undefined) throw new Error(`jdm: no token at ${i} in ${source}`)
      tokens.push({ type: 'op', value: op })
      i += op.length
    }
  }
  return tokens
}

function parse(source: string): Expr {
  const tokens = tokenize(source)
  let at = 0
  const peek = () => tokens[at]
  const isOp = (value: string) => peek()?.type === 'op' && peek()!.value === value
  const isWord = (value: string) => peek()?.type === 'name' && peek()!.value === value
  const expect = (value: string) => {
    if (!isOp(value)) throw new Error(`jdm: expected ${value} in ${source}`)
    at++
  }

  const conditional = (): Expr => {
    const test = or()
    if (!isOp('?')) return test
    at++
    const then = conditional()
    expect(':')
    return { kind: 'cond', test, then, else: conditional() }
  }
  const or = (): Expr => {
    const items = [and()]
    while (isWord('or')) {
      at++
      items.push(and())
    }
    return items.length === 1 ? items[0]! : junction('or', items)
  }
  const and = (): Expr => {
    const items = [not()]
    while (isWord('and')) {
      at++
      items.push(not())
    }
    return items.length === 1 ? items[0]! : junction('and', items)
  }
  const not = (): Expr => {
    if (isWord('not')) {
      at++
      return { kind: 'not', item: not() }
    }
    return comparison()
  }
  const comparison = (): Expr => {
    const left = sum()
    const token = peek()
    if (token?.type === 'op' && ['==', '!=', '<', '<=', '>', '>='].includes(token.value)) {
      at++
      return { kind: 'cmp', op: token.value as CmpOp, left, right: sum() }
    }
    if (isWord('in')) {
      at++
      expect('[')
      const list: Expr[] = []
      while (!isOp(']')) {
        list.push(conditional())
        if (isOp(',')) at++
      }
      at++
      return { kind: 'in', item: left, list }
    }
    return left
  }
  const binary =
    (ops: string[], next: () => Expr): (() => Expr) =>
    () => {
      let left = next()
      while (peek()?.type === 'op' && ops.includes(String(peek()!.value))) {
        const op = tokens[at++]!.value as ArithOp
        left = { kind: 'arith', op, left, right: next() }
      }
      return left
    }
  const primary = (): Expr => {
    const token = tokens[at++]
    if (token === undefined) throw new Error(`jdm: the expression ends too soon: ${source}`)
    if (token.type === 'num' || token.type === 'str') return { kind: 'lit', value: token.value }
    if (token.type === 'name') {
      if (token.value === 'true' || token.value === 'false')
        return { kind: 'lit', value: token.value === 'true' }
      if (token.value === 'null') return { kind: 'lit', value: null }
      return { kind: 'var', name: token.value }
    }
    if (token.value === '-') {
      const item = primary()
      if (item.kind === 'lit' && typeof item.value === 'number')
        return { kind: 'lit', value: -item.value }
      return { kind: 'arith', op: '-', left: { kind: 'lit', value: 0 }, right: item }
    }
    if (token.value === '(') {
      const inner = conditional()
      expect(')')
      return inner
    }
    throw new Error(`jdm: unexpected ${token.value} in ${source}`)
  }
  const product = binary(['*', '/'], primary)
  const sum = binary(['+', '-'], product)

  const expr = conditional()
  if (at !== tokens.length) throw new Error(`jdm: text after the expression: ${source}`)
  return expr
}

const literal = (v: Literal) => (v === null ? 'null' : JSON.stringify(v))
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
      return expr.items.map(wrap).join(' and ')
    case 'or':
      return expr.items.map(wrap).join(' or ')
    case 'not':
      return `not ${wrap(expr.item)}`
    case 'in':
      return `${wrap(expr.item)} in [${expr.list.map(print).join(', ')}]`
    case 'cond':
      return `${wrap(expr.test)} ? ${wrap(expr.then)} : ${wrap(expr.else)}`
  }
}

export const jdm: Language = {
  name: 'jdm',
  parse,
  print,
  evaluate: (source, inputs) => evaluateExpressionSync(source, inputs) as unknown,
}

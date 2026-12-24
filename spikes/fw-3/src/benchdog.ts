// Benchdog expressions: the Flipper expression JSON form. The engine is @benchdog-ts/core,
// through an expression gate of a boolean flag, so the result is true or false only.
import { evaluate, type Expression } from '@benchdog-ts/core'
import { junction, Unwritable, type CmpOp, type Expr, type Language } from './ast.ts'

const CMP: Record<CmpOp, string> = {
  '==': 'Equal',
  '!=': 'NotEqual',
  '<': 'LessThan',
  '<=': 'LessThanOrEqualTo',
  '>': 'GreaterThan',
  '>=': 'GreaterThanOrEqualTo',
}
const CMP_BY_NAME = new Map(Object.entries(CMP).map(([op, name]) => [name, op as CmpOp]))

function fromJson(value: Expression): Expr {
  if (value === null || typeof value !== 'object') return { kind: 'lit', value }
  const names = Object.keys(value)
  if (names.length !== 1) throw new Error('benchdog: an object must have one function name')
  const name = names[0]!
  const raw = value[name]!
  const args = Array.isArray(raw) ? raw : [raw]
  if (name === 'Property') {
    const [arg] = args
    if (typeof arg !== 'string') throw new Error('benchdog: Property takes a string')
    return { kind: 'var', name: arg }
  }
  if (name === 'All' || name === 'Any')
    return junction(name === 'All' ? 'and' : 'or', args.map(fromJson))
  const op = CMP_BY_NAME.get(name)
  if (op !== undefined && args.length === 2)
    return { kind: 'cmp', op, left: fromJson(args[0]!), right: fromJson(args[1]!) }
  throw new Error(`benchdog: the spike does not read ${name}`)
}

function toJson(expr: Expr): Expression {
  switch (expr.kind) {
    case 'lit':
      return expr.value
    case 'var':
      return { Property: expr.name }
    case 'cmp':
      return { [CMP[expr.op]]: [toJson(expr.left), toJson(expr.right)] }
    case 'and':
      return { All: expr.items.map(toJson) }
    case 'or':
      return { Any: expr.items.map(toJson) }
    case 'not':
      throw new Unwritable('benchdog', 'not')
    case 'arith':
      throw new Unwritable('benchdog', 'arith')
    case 'in':
      throw new Unwritable('benchdog', 'in')
    case 'cond':
      throw new Unwritable('benchdog', 'cond')
  }
}

export const benchdog: Language = {
  name: 'benchdog',
  parse: source => fromJson(JSON.parse(source) as Expression),
  print: expr => JSON.stringify(toJson(expr)),
  evaluate(source, inputs) {
    const flagSet = {
      flags: {
        rule: {
          key: 'rule',
          type: 'boolean' as const,
          enabled: true,
          gates: { expression: JSON.parse(source) as Expression },
        },
      },
    }
    const actor = { id: 'sample', attributes: inputs }
    return evaluate(flagSet, 'rule', { actor }, false).value
  },
}

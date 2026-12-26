// Checks a JSON value against the JSON Schema of the spec. It knows only the keywords that the
// schema uses. The Ruby gem has the same check, so both give the same pointers and messages.

/** One error of a spec. */
export interface SpecError {
  /** The JSON pointer (RFC 6901) of the value with the error. "" is the spec itself. */
  pointer: string
  /** What is wrong with the value, as the end of a sentence: `has no "priority"`. */
  message: string
}

/** The keywords of JSON Schema that the check reads. */
export interface Schema {
  $ref?: string
  type?: string | string[]
  const?: unknown
  enum?: unknown[]
  /** Values that a person can expect, each with a message that says why v1 refuses it. */
  'x-refused'?: Record<string, string>
  required?: string[]
  properties?: Record<string, Schema>
  additionalProperties?: boolean | Schema
  minProperties?: number
  maxProperties?: number
  items?: Schema
  minItems?: number
  uniqueItems?: boolean
  minLength?: number
  pattern?: string
  minimum?: number
  maximum?: number
  allOf?: Schema[]
  if?: Schema
  then?: Schema
  $defs?: Record<string, Schema>
}

type Json = Record<string, unknown>

const TYPE_NAMES: Record<string, string> = {
  object: 'an object',
  array: 'a list',
  string: 'a string',
  boolean: 'a boolean',
  number: 'a number',
  integer: 'an integer',
}

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function hasType(value: unknown, type: string): boolean {
  switch (type) {
    case 'object':
      return isObject(value)
    case 'array':
      return Array.isArray(value)
    case 'integer':
      return Number.isInteger(value)
    case 'number':
      return Number.isFinite(value)
    default:
      return typeof value === type
  }
}

/** `a, b or c` */
const either = (names: string[]) =>
  names.length === 1 ? names[0]! : `${names.slice(0, -1).join(', ')} or ${names.at(-1)!}`

/** The pointer of a property or of a list item. */
export const child = (pointer: string, key: string | number): string =>
  `${pointer}/${String(key).replaceAll('~', '~0').replaceAll('/', '~1')}`

/** A loop, because a spread of very many errors is too many arguments. */
export function append(errors: SpecError[], more: SpecError[]): void {
  for (const error of more) errors.push(error)
}

export function checkSchema(root: Schema, value: unknown): SpecError[] {
  return check(root, root, value, '')
}

function check(root: Schema, schema: Schema, value: unknown, pointer: string): SpecError[] {
  if (schema.$ref !== undefined) {
    const name = schema.$ref.replace('#/$defs/', '')
    return check(root, root.$defs![name]!, value, pointer)
  }
  const errors: SpecError[] = []
  const fail = (message: string, at = pointer) => errors.push({ pointer: at, message })

  if (schema.type !== undefined) {
    const types = [schema.type].flat()
    if (!types.some(type => hasType(value, type))) {
      fail(`must be ${either(types.map(type => TYPE_NAMES[type]!))}`)
      return errors
    }
  }
  if (schema.const !== undefined && value !== schema.const)
    fail(`must be ${JSON.stringify(schema.const)}`)
  if (schema.enum !== undefined && !schema.enum.includes(value)) {
    const refused = schema['x-refused'] ?? {}
    if (typeof value === 'string' && Object.hasOwn(refused, value)) fail(refused[value]!)
    else fail(`must be one of: ${schema.enum.map(item => JSON.stringify(item)).join(', ')}`)
  }
  if (typeof value === 'string') {
    if (schema.minLength !== undefined && value.length < schema.minLength) fail('must not be empty')
    if (schema.pattern !== undefined && !new RegExp(schema.pattern).test(value))
      fail('does not have the correct form')
  }
  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum)
      fail(`must be ${schema.minimum} or more`)
    if (schema.maximum !== undefined && value > schema.maximum)
      fail(`must be ${schema.maximum} or less`)
  }
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems)
      fail(`must have ${schema.minItems} or more items`)
    value.forEach((item, i) => {
      // The schema uses `uniqueItems` for lists of strings only.
      if (schema.uniqueItems && value.indexOf(item) < i)
        fail('is in the list two times', child(pointer, i))
      if (schema.items) append(errors, check(root, schema.items, item, child(pointer, i)))
    })
  }
  if (isObject(value)) append(errors, checkObject(root, schema, value, pointer))
  for (const part of schema.allOf ?? []) append(errors, check(root, part, value, pointer))
  if (schema.if && schema.then && check(root, schema.if, value, pointer).length === 0)
    append(errors, check(root, schema.then, value, pointer))
  return errors
}

function checkObject(root: Schema, schema: Schema, value: Json, pointer: string): SpecError[] {
  const errors: SpecError[] = []
  const fail = (message: string, at = pointer) => errors.push({ pointer: at, message })
  const keys = Object.keys(value)
  for (const key of schema.required ?? [])
    if (!Object.hasOwn(value, key)) fail(`has no ${JSON.stringify(key)}`)
  if (schema.minProperties !== undefined && keys.length < schema.minProperties)
    fail(`must have ${schema.minProperties} or more properties`)
  if (schema.maxProperties !== undefined && keys.length > schema.maxProperties)
    fail(`must have ${schema.maxProperties} or fewer properties`)

  // The known properties first, in the order of the schema, so the order of the errors does not
  // depend on the order of the keys in the spec.
  const known = schema.properties ?? {}
  for (const [key, property] of Object.entries(known))
    if (Object.hasOwn(value, key))
      append(errors, check(root, property, value[key], child(pointer, key)))
  const extra = schema.additionalProperties
  if (extra === undefined || extra === true) return errors
  for (const key of keys.filter(name => !Object.hasOwn(known, name)).sort()) {
    if (extra === false) fail('is not a known property', child(pointer, key))
    else append(errors, check(root, extra, value[key], child(pointer, key)))
  }
  return errors
}

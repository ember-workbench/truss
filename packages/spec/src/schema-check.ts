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

/** All the errors of a value. */
export function checkSchema(root: Schema, value: unknown): SpecError[] {
  const errors: SpecError[] = []
  new SchemaCheck(root).check(root, value, '', errors)
  return errors
}

/**
 * Each method adds the errors of a value to `errors`. Only the methods that call `check` again are
 * in the class. They are few and small, because each level of a predicate needs a part of the stack.
 */
class SchemaCheck {
  readonly #root: Schema

  constructor(root: Schema) {
    this.#root = root
  }

  check(ref: Schema, value: unknown, pointer: string, errors: SpecError[]): void {
    const schema = this.#resolve(ref)
    const fail = (message: string) => errors.push({ pointer, message })
    if (!checkType(schema, value, fail)) return
    checkValue(schema, value, fail)
    if (Array.isArray(value)) this.#checkList(schema, value, pointer, errors)
    if (isObject(value)) this.#checkObject(schema, value, pointer, errors)
    for (const part of schema.allOf ?? []) this.check(part, value, pointer, errors)
    if (this.#passesIf(schema, value, pointer)) this.check(schema.then!, value, pointer, errors)
  }

  /** The schema that a `$ref` names, or the schema itself. */
  #resolve(schema: Schema): Schema {
    if (schema.$ref === undefined) return schema
    return this.#resolve(this.#root.$defs![schema.$ref.replace('#/$defs/', '')]!)
  }

  /** True when the value must also pass `then`. */
  #passesIf(schema: Schema, value: unknown, pointer: string): boolean {
    if (!schema.if || !schema.then) return false
    const errors: SpecError[] = []
    this.check(schema.if, value, pointer, errors)
    return errors.length === 0
  }

  #checkList(schema: Schema, value: unknown[], pointer: string, errors: SpecError[]): void {
    checkLength(schema, value, message => errors.push({ pointer, message }))
    const seen = seenFor(schema)
    const { length } = value
    // A loop, because `forEach` makes two more calls for each level. Both skip a hole of the list.
    for (let i = 0; i < length; i++) {
      if (!(i in value)) continue
      const item = value[i]
      if (seen && isRepeat(item, seen))
        errors.push({ pointer: child(pointer, i), message: 'is in the list two times' })
      if (schema.items) this.check(schema.items, item, child(pointer, i), errors)
    }
  }

  #checkObject(schema: Schema, value: Json, pointer: string, errors: SpecError[]): void {
    const keys = Object.keys(value)
    checkKeys(schema, value, keys, message => errors.push({ pointer, message }))
    // The known properties first, in the order of the schema, so the order of the errors does not
    // depend on the order of the keys in the spec.
    for (const [key, property] of Object.entries(schema.properties ?? {}))
      if (Object.hasOwn(value, key)) this.check(property, value[key], child(pointer, key), errors)
    const extra = schema.additionalProperties
    for (const key of unknownKeys(schema, keys)) {
      if (typeof extra === 'object') this.check(extra, value[key], child(pointer, key), errors)
      else errors.push({ pointer: child(pointer, key), message: 'is not a known property' })
    }
  }
}

type Fail = (message: string) => void

/** False for a value of a wrong type. The other keywords then say nothing about it. */
function checkType({ type }: Schema, value: unknown, fail: Fail): boolean {
  if (type === undefined) return true
  const types = [type].flat()
  if (types.some(name => hasType(value, name))) return true
  fail(`must be ${either(types.map(name => TYPE_NAMES[name]!))}`)
  return false
}

/** The keywords that read one value. */
function checkValue(schema: Schema, value: unknown, fail: Fail): void {
  if (schema.const !== undefined && value !== schema.const)
    fail(`must be ${JSON.stringify(schema.const)}`)
  if (schema.enum !== undefined && !schema.enum.includes(value))
    fail(refusalOf(schema, value) ?? `must be one of: ${schema.enum.map(textOf).join(', ')}`)
  if (typeof value === 'string') checkText(schema, value, fail)
  if (typeof value === 'number') checkNumber(schema, value, fail)
}

const textOf = (item: unknown) => JSON.stringify(item)

/** Why v1 refuses a value that a person can expect. */
function refusalOf(schema: Schema, value: unknown): string | undefined {
  const refused = schema['x-refused'] ?? {}
  return typeof value === 'string' && Object.hasOwn(refused, value) ? refused[value] : undefined
}

function checkText({ minLength, pattern }: Schema, value: string, fail: Fail): void {
  if (minLength !== undefined && value.length < minLength) fail('must not be empty')
  if (pattern !== undefined && !new RegExp(pattern).test(value))
    fail('does not have the correct form')
}

function checkNumber({ minimum, maximum }: Schema, value: number, fail: Fail): void {
  if (minimum !== undefined && value < minimum) fail(`must be ${minimum} or more`)
  if (maximum !== undefined && value > maximum) fail(`must be ${maximum} or less`)
}

function checkLength({ minItems }: Schema, value: unknown[], fail: Fail): void {
  if (minItems !== undefined && value.length < minItems) fail(`must have ${minItems} or more items`)
}

/** An empty set of items for a list that can have each item only one time. */
const seenFor = ({ uniqueItems }: Schema) => (uniqueItems ? new Set<unknown>() : undefined)

/**
 * True for an item that is already in the list, and for NaN, which is not equal to itself. It does
 * not compare the content of objects, because the schema uses `uniqueItems` only for strings.
 */
function isRepeat(item: unknown, seen: Set<unknown>): boolean {
  if (seen.has(item) || Number.isNaN(item)) return true
  seen.add(item)
  return false
}

/** The keywords that read the keys of an object. */
function checkKeys(schema: Schema, value: Json, keys: string[], fail: Fail): void {
  const { required = [], minProperties, maxProperties } = schema
  for (const key of required) if (!Object.hasOwn(value, key)) fail(`has no ${JSON.stringify(key)}`)
  if (minProperties !== undefined && keys.length < minProperties)
    fail(`must have ${minProperties} or more properties`)
  if (maxProperties !== undefined && keys.length > maxProperties)
    fail(`must have ${maxProperties} or fewer properties`)
}

/** The keys that `additionalProperties` checks, in the order of their text. */
function unknownKeys({ properties = {}, additionalProperties }: Schema, keys: string[]): string[] {
  if (additionalProperties === undefined || additionalProperties === true) return []
  return keys.filter(name => !Object.hasOwn(properties, name)).sort()
}

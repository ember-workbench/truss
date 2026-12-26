/**
 * The parts of operations_research.sat.CpModelProto that Truss writes. The names are the names of
 * cp_model.proto in camel case. A domain is a list of [low, high] pairs.
 */
export interface CpModelProto {
  variables: { name: string; domain: bigint[] }[]
  constraints: ConstraintProto[]
  objective?: LinearProto & { offset: number; scalingFactor: number }
  /** A plan from which the solver starts its search. It can be wrong or not complete. */
  solutionHint?: { vars: number[]; values: bigint[] }
  /** Literals that are true in an explain solve. */
  assumptions: number[]
}

/** Each variable, by its index, and its coefficient. */
export interface LinearProto {
  vars: number[]
  coeffs: bigint[]
}

/** A constraint has `linear` or `allDiff`. */
export interface ConstraintProto {
  /** The constraint counts only when each of these literals is true. */
  enforcementLiteral: number[]
  linear?: LinearProto & { domain: bigint[] }
  allDiff?: { exprs: (LinearProto & { offset: bigint })[] }
}

/** Writes the fields of one protobuf message. A field with its default value is not written. */
class Writer {
  readonly #bytes: number[] = []

  /** An int32 or int64 field. */
  int(field: number, value: number | bigint): this {
    if (BigInt(value) === 0n) return this
    return this.#tag(field, 0).#varint(BigInt(value))
  }

  double(field: number, value: number): this {
    if (value === 0) return this
    this.#tag(field, 1)
    return this.#push(new Uint8Array(new Float64Array([value]).buffer))
  }

  string(field: number, value: string): this {
    return value === '' ? this : this.bytes(field, new TextEncoder().encode(value))
  }

  /** A repeated int32 or int64 field, in the packed form. */
  ints(field: number, values: readonly (number | bigint)[]): this {
    if (values.length === 0) return this
    const packed = new Writer()
    for (const value of values) packed.#varint(BigInt(value))
    return this.bytes(field, packed.finish())
  }

  /** A message field. It is written also when the message is empty. */
  message(field: number, write: (writer: Writer) => void): this {
    const inner = new Writer()
    write(inner)
    return this.bytes(field, inner.finish())
  }

  bytes(field: number, value: Uint8Array): this {
    return this.#tag(field, 2).#varint(BigInt(value.length)).#push(value)
  }

  finish(): Uint8Array {
    return Uint8Array.from(this.#bytes)
  }

  #tag(field: number, wireType: number): this {
    return this.#varint(BigInt((field << 3) | wireType))
  }

  /** Protobuf writes a negative integer as its 64-bit two's complement. */
  #varint(value: bigint): this {
    let rest = BigInt.asUintN(64, value)
    while (rest > 127n) {
      this.#bytes.push(Number(rest & 127n) | 128)
      rest >>= 7n
    }
    this.#bytes.push(Number(rest))
    return this
  }

  // A loop, because a spread of a long message is too many arguments.
  #push(value: Uint8Array): this {
    for (const byte of value) this.#bytes.push(byte)
    return this
  }
}

const linear = (writer: Writer, { vars, coeffs }: LinearProto) =>
  writer.ints(1, vars).ints(2, coeffs)

/** The bytes of a CpModelProto. The numbers are the field numbers of cp_model.proto. */
export function encode(proto: CpModelProto) {
  const { variables, constraints, objective, solutionHint, assumptions } = proto
  const model = new Writer()
  for (const { name, domain } of variables)
    model.message(2, variable => variable.string(1, name).ints(2, domain))
  for (const item of constraints)
    model.message(3, constraint => {
      constraint.ints(2, item.enforcementLiteral)
      const { linear: sum, allDiff } = item
      if (sum) constraint.message(12, writer => linear(writer, sum).ints(3, sum.domain))
      if (allDiff)
        constraint.message(13, writer => {
          for (const expr of allDiff.exprs)
            writer.message(1, inner => linear(inner, expr).int(3, expr.offset))
        })
    })
  if (objective)
    model.message(4, writer =>
      writer
        .ints(1, objective.vars)
        .double(2, objective.offset)
        .double(3, objective.scalingFactor)
        .ints(4, objective.coeffs),
    )
  if (solutionHint)
    model.message(6, writer => writer.ints(1, solutionHint.vars).ints(2, solutionHint.values))
  return model.ints(7, assumptions).finish()
}

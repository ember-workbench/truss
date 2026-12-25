// Spike FW-3 (PRD WI-3): one AST round-trips Benchdog, CEL and JDM rules with no loss. For each
// rule and each pair of languages: parse, print in the other syntax, and parse again. Each
// AST must give the same result on each sample input, on the engine of each language.
import { describe, expect, it } from 'vitest'
import { Unwritable, type Language } from '../src/ast.ts'
import { benchdog } from '../src/benchdog.ts'
import { cel } from '../src/cel.ts'
import { corpus, type Rule } from '../src/corpus.ts'
import { jdm } from '../src/jdm.ts'

const languages: Language[] = [benchdog, cel, jdm]
const sourceOf = (rule: Rule, language: Language): string | null => {
  const source = rule[language.name]
  return source === null ? null : typeof source === 'string' ? source : JSON.stringify(source)
}

describe('FW-3: the corpus', () => {
  it('has rules in all three languages', () => {
    expect(corpus.length).toBeGreaterThanOrEqual(10)
    for (const language of languages)
      expect(corpus.some(rule => sourceOf(rule, language) !== null)).toBe(true)
  })
})

for (const rule of corpus) {
  describe(`FW-3: ${rule.name}`, () => {
    const written = languages.filter(language => sourceOf(rule, language) !== null)
    const reference = written[0]!.parse(sourceOf(rule, written[0]!)!)

    for (const language of written) {
      it(`${language.name}: the source parses to the same AST`, () => {
        expect(language.parse(sourceOf(rule, language)!)).toEqual(reference)
      })

      it(`${language.name}: the engine gives the expected result on each sample`, () => {
        for (const { inputs, expect: expected } of rule.samples)
          expect([inputs, language.evaluate(sourceOf(rule, language)!, inputs)]).toEqual([
            inputs,
            expected,
          ])
      })
    }

    for (const language of languages.filter(l => !written.includes(l))) {
      it(`${language.name}: the printer refuses the rule`, () => {
        expect(() => language.print(reference)).toThrow(Unwritable)
      })
    }

    for (const from of written)
      for (const to of written)
        if (from !== to)
          it(`${from.name} -> ${to.name} -> AST: equal AST and equal results`, () => {
            const ast = from.parse(sourceOf(rule, from)!)
            const printed = to.print(ast)
            expect(to.parse(printed)).toEqual(ast)
            for (const { inputs, expect: expected } of rule.samples)
              expect([printed, inputs, to.evaluate(printed, inputs)]).toEqual([
                printed,
                inputs,
                expected,
              ])
          })
  })
}

// The differences that the corpus does not cover. Each is a loss of meaning between the
// engines. The spike report lists them. A change in an engine makes one of these fail.
describe('FW-3: recorded differences between the engines', () => {
  const run = (f: () => unknown) => {
    try {
      return f()
    } catch {
      return 'error'
    }
  }

  it('CEL: arithmetic of a JS number and an int literal has no overload', () => {
    expect(run(() => cel.evaluate('guests + 1', { guests: 50 }))).toBe('error')
    expect(run(() => cel.evaluate('guests + 1.0', { guests: 50 }))).toBe(51)
    expect(cel.print(cel.parse('guests + 1'))).toBe('guests + 1.0')
  })

  it('a missing input: Benchdog gives false, CEL and JDM give an error', () => {
    const ast = cel.parse('guests > 5.0')
    expect(run(() => benchdog.evaluate(benchdog.print(ast), {}))).toBe(false)
    expect(run(() => cel.evaluate(cel.print(ast), {}))).toBe('error')
    expect(run(() => jdm.evaluate(jdm.print(ast), {}))).toBe('error')
  })

  it('the order of strings: Benchdog and CEL compare them, JDM gives an error', () => {
    const ast = cel.parse('code < "m"')
    const inputs = { code: 'b' }
    expect(run(() => benchdog.evaluate(benchdog.print(ast), inputs))).toBe(true)
    expect(run(() => cel.evaluate(cel.print(ast), inputs))).toBe(true)
    expect(run(() => jdm.evaluate(jdm.print(ast), inputs))).toBe('error')
  })
})

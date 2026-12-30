import { MEMORY_VARS } from './types'
import type { AngleUnit, CalcError, EvalResult, ExprNode, ExprSequence, MemoryVar, Rational } from './types'

export function isMemoryVar(s: string): s is MemoryVar {
  return (MEMORY_VARS as readonly string[]).includes(s)
}

export interface EvalContext {
  angleUnit?: AngleUnit
  ans?: number
  x?: number
  vars?: Partial<Record<MemoryVar, number>>
}

class CalcException extends Error {
  readonly code: CalcError['code']
  constructor(code: CalcError['code'], message: string) {
    super(message)
    this.code = code
  }
}

interface InternalValue {
  num: number
  rat?: Rational
}

const MAX_RAT_BITS = 64

function absBig(a: bigint): bigint {
  return a < 0n ? -a : a
}

function gcdBig(a: bigint, b: bigint): bigint {
  let x = absBig(a)
  let y = absBig(b)
  while (y !== 0n) {
    const t = x % y
    x = y
    y = t
  }
  return x === 0n ? 1n : x
}

function bitLength(v: bigint): number {
  const a = absBig(v)
  return a === 0n ? 0 : a.toString(2).length
}

function makeRational(n: bigint, d: bigint): Rational | undefined {
  if (d === 0n) return undefined
  let nn = n
  let dd = d
  if (dd < 0n) {
    nn = -nn
    dd = -dd
  }
  const g = gcdBig(nn, dd)
  nn /= g
  dd /= g
  if (bitLength(nn) > MAX_RAT_BITS || bitLength(dd) > MAX_RAT_BITS) {
    return undefined
  }
  return { n: nn, d: dd }
}

function parseDecimalToRational(literal: string): Rational | undefined {
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(literal)) return undefined
  const parts = literal.split('.')
  const intPart = parts[0] || '0'
  const fracPart = parts[1] || ''
  if (fracPart.length > 18) return undefined
  const combined = intPart + fracPart
  const n = BigInt(combined)
  const d = 10n ** BigInt(fracPart.length)
  return makeRational(n, d)
}

function ratAdd(a?: Rational, b?: Rational): Rational | undefined {
  if (!a || !b) return undefined
  return makeRational(a.n * b.d + b.n * a.d, a.d * b.d)
}

function ratSub(a?: Rational, b?: Rational): Rational | undefined {
  if (!a || !b) return undefined
  return makeRational(a.n * b.d - b.n * a.d, a.d * b.d)
}

function ratMul(a?: Rational, b?: Rational): Rational | undefined {
  if (!a || !b) return undefined
  return makeRational(a.n * b.n, a.d * b.d)
}

function ratDiv(a?: Rational, b?: Rational): Rational | undefined {
  if (!a || !b || b.n === 0n) return undefined
  return makeRational(a.n * b.d, a.d * b.n)
}

function ratPowInt(a: Rational | undefined, exp: Rational | undefined): Rational | undefined {
  if (!a || !exp || exp.d !== 1n) return undefined
  const e = Number(exp.n)
  if (!Number.isInteger(e) || Math.abs(e) > 20) return undefined
  if (e === 0) return a.n === 0n ? undefined : { n: 1n, d: 1n }
  if (e > 0) {
    return makeRational(a.n ** BigInt(e), a.d ** BigInt(e))
  }
  if (a.n === 0n) return undefined
  const pe = BigInt(-e)
  return makeRational(a.d ** pe, a.n ** pe)
}

function exactIntRoot(val: bigint, k: number): bigint | null {
  if (val < 0n) return null
  if (val === 0n) return 0n
  if (val === 1n) return 1n
  if (k === 1) return val
  let lo = 1n
  let hi = val
  while (lo <= hi) {
    const mid = (lo + hi) >> 1n
    const p = mid ** BigInt(k)
    if (p === val) return mid
    if (p < val) lo = mid + 1n
    else hi = mid - 1n
  }
  return null
}

function ratRoot(a: Rational | undefined, k: number): Rational | undefined {
  if (!a || k <= 0 || k > 12) return undefined
  const negative = a.n < 0n
  if (negative && k % 2 === 0) return undefined
  const nr = exactIntRoot(absBig(a.n), k)
  const dr = exactIntRoot(a.d, k)
  if (nr === null || dr === null) return undefined
  return makeRational(negative ? -nr : nr, dr)
}

export function formatRationalLatex(r: Rational): string {
  if (r.d === 1n) {
    return r.n < 0n ? `-${(-r.n).toString()}` : r.n.toString()
  }
  if (r.n < 0n) {
    return `-\\frac{${(-r.n).toString()}}{${r.d.toString()}}`
  }
  return `\\frac{${r.n.toString()}}{${r.d.toString()}}`
}

export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return 'NaN'
  if (Object.is(value, -0) || value === 0) return '0'
  const abs = Math.abs(value)
  if (abs >= 1e10 || abs < 1e-6) {
    const expStr = value.toExponential(9)
    return expStr.replace(/(\.\d*?[1-9])0+e/, '$1e').replace(/\.0+e/, 'e')
  }
  const str = Number(value.toPrecision(12)).toString()
  if (str.includes('e') || str.includes('E')) {
    return str.replace(/(\.\d*?[1-9])0+e/, '$1e').replace(/\.0+e/, 'e')
  }
  return str
}

// ---------- Text Parser (parseTextToExpr) ----------

type TextToken =
  | { kind: 'num'; value: string }
  | { kind: 'sci'; exp: string }
  | { kind: 'ident'; value: string }
  | { kind: 'op'; value: '+' | '-' | '*' | '/' | '^' }
  | { kind: 'postfix'; value: '!' | '%' }
  | { kind: 'lparen' }
  | { kind: 'rparen' }
  | { kind: 'comma' }

function tokenizeText(rawInput: string): TextToken[] {
  const input = rawInput
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/π/g, 'pi')
    .replace(/√/g, 'sqrt')
    .trim()

  const tokens: TextToken[] = []
  let i = 0

  while (i < input.length) {
    const ch = input[i]
    if (/\s/.test(ch)) {
      i++
      continue
    }

    if ((ch >= '0' && ch <= '9') || ch === '.') {
      const rest = input.slice(i)
      const numMatch = rest.match(/^(?:\d+(?:\.\d*)?|\.\d+)/)
      if (!numMatch) {
        throw new CalcException('SYNTAX_ERROR', 'Lỗi cú pháp: Số không hợp lệ')
      }
      const numStr = numMatch[0]
      if (numStr === '.') {
        throw new CalcException('SYNTAX_ERROR', 'Lỗi cú pháp: Dấu chấm thập phân không hợp lệ')
      }
      i += numStr.length
      // Reject malformed multi-dot numbers such as 1.2.3
      if (i < input.length && input[i] === '.') {
        throw new CalcException('SYNTAX_ERROR', 'Lỗi cú pháp: Số chứa nhiều dấu thập phân')
      }
      tokens.push({ kind: 'num', value: numStr })

      // Check scientific notation: [eE][+-]?\d+
      const sciRest = input.slice(i)
      const sciMatch = sciRest.match(/^[eE]([+-]?\d+)/)
      if (sciMatch) {
        tokens.push({ kind: 'sci', exp: sciMatch[1] })
        i += sciMatch[0].length
      }
      continue
    }

    if (/[a-zA-Z]/.test(ch)) {
      const rest = input.slice(i)
      const idMatch = rest.match(/^[a-zA-Z_][a-zA-Z0-9_]*/)
      const ident = idMatch ? idMatch[0] : ch
      i += ident.length
      tokens.push({ kind: 'ident', value: ident })
      continue
    }

    if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '^') {
      tokens.push({ kind: 'op', value: ch })
      i++
      continue
    }
    if (ch === '!' || ch === '%') {
      tokens.push({ kind: 'postfix', value: ch })
      i++
      continue
    }
    if (ch === '(') {
      tokens.push({ kind: 'lparen' })
      i++
      continue
    }
    if (ch === ')') {
      tokens.push({ kind: 'rparen' })
      i++
      continue
    }
    if (ch === ',') {
      tokens.push({ kind: 'comma' })
      i++
      continue
    }

    throw new CalcException('SYNTAX_ERROR', `Lỗi cú pháp: Ký tự không hợp lệ '${ch}'`)
  }

  return tokens
}

function makeNumNodes(literal: string): ExprNode[] {
  const out: ExprNode[] = []
  for (const ch of literal) {
    out.push({ kind: 'num', value: ch })
  }
  return out
}

function makeSignedDigits(signed: string): ExprNode[] {
  const out: ExprNode[] = []
  for (const ch of signed) {
    if (ch === '-') out.push({ kind: 'op', value: '-' })
    else if (ch === '+') out.push({ kind: 'op', value: '+' })
    else out.push({ kind: 'num', value: ch })
  }
  return out
}

const KNOWN_FUNCS = new Set([
  'sin',
  'cos',
  'tan',
  'asin',
  'acos',
  'atan',
  'arcsin',
  'arccos',
  'arctan',
  'ln',
  'log',
  'abs',
  'sqrt',
  'cbrt',
  'logbase',
  'nroot',
])

function normalizeFuncAlias(
  lower: string,
): 'sin' | 'cos' | 'tan' | 'asin' | 'acos' | 'atan' | 'ln' | 'log' | 'abs' {
  if (lower === 'arcsin') return 'asin'
  if (lower === 'arccos') return 'acos'
  if (lower === 'arctan') return 'atan'
  return lower as 'sin' | 'cos' | 'tan' | 'asin' | 'acos' | 'atan' | 'ln' | 'log' | 'abs'
}

export function parseTextToExpr(input: string): ExprSequence {
  const tokens = tokenizeText(input)
  if (tokens.length === 0) {
    throw new CalcException('SYNTAX_ERROR', 'Lỗi cú pháp: Biểu thức trống')
  }

  let pos = 0

  const peek = () => tokens[pos]
  const consume = () => tokens[pos++]

  function parseRangeUntil(stopOnCommaOrRparen: boolean): ExprSequence {
    const seq: ExprSequence = []

    while (pos < tokens.length) {
      const tok = peek()
      if (stopOnCommaOrRparen && (tok.kind === 'comma' || tok.kind === 'rparen')) {
        break
      }
      if (tok.kind === 'comma') {
        throw new CalcException('SYNTAX_ERROR', 'Lỗi cú pháp: Dấu phẩy không hợp lệ')
      }
      if (tok.kind === 'rparen') {
        throw new CalcException('SYNTAX_ERROR', 'Lỗi cú pháp: Dư dấu đóng ngoặc')
      }

      if (tok.kind === 'num') {
        consume()
        seq.push(...makeNumNodes(tok.value))
        const nextTok = peek()
        if (nextTok?.kind === 'sci') {
          consume()
          seq.push({ kind: 'sci10', exp: makeSignedDigits(nextTok.exp) })
        }
        continue
      }

      if (tok.kind === 'op') {
        consume()
        if (tok.value === '^') {
          const expSeq = parseExponentOperand()
          seq.push({ kind: 'pow', exp: expSeq })
        } else {
          seq.push({ kind: 'op', value: tok.value })
        }
        continue
      }

      if (tok.kind === 'postfix') {
        consume()
        seq.push({ kind: 'postfix', value: tok.value })
        continue
      }

      if (tok.kind === 'lparen') {
        consume()
        seq.push({ kind: 'paren', open: '(' })
        const inner = parseRangeUntil(true)
        const closeTok = peek()
        if (!closeTok || closeTok.kind !== 'rparen') {
          throw new CalcException('SYNTAX_ERROR', 'Lỗi cú pháp: Thiếu dấu đóng ngoặc')
        }
        consume()
        seq.push(...inner, { kind: 'paren', open: ')' })
        continue
      }

      if (tok.kind === 'ident') {
        consume()
        const lower = tok.value.toLowerCase()

        if (KNOWN_FUNCS.has(lower) && peek()?.kind === 'lparen') {
          const args = parseCallArgs()
          if (lower === 'sqrt') {
            if (args.length !== 1) {
              throw new CalcException('SYNTAX_ERROR', 'Lỗi cú pháp: sqrt cần 1 đối số')
            }
            seq.push({ kind: 'sqrt', radicand: args[0] })
          } else if (lower === 'cbrt') {
            if (args.length !== 1) {
              throw new CalcException('SYNTAX_ERROR', 'Lỗi cú pháp: cbrt cần 1 đối số')
            }
            seq.push({
              kind: 'nroot',
              index: [{ kind: 'num', value: '3' }],
              radicand: args[0],
            })
          } else if (lower === 'nroot') {
            if (args.length !== 2) {
              throw new CalcException('SYNTAX_ERROR', 'Lỗi cú pháp: nroot cần 2 đối số (n, x)')
            }
            seq.push({ kind: 'nroot', index: args[0], radicand: args[1] })
          } else if (lower === 'logbase') {
            if (args.length !== 2) {
              throw new CalcException('SYNTAX_ERROR', 'Lỗi cú pháp: logbase cần 2 đối số (cơ số, đối số)')
            }
            seq.push({ kind: 'logbase', base: args[0], arg: args[1] })
          } else if (lower === 'log') {
            if (args.length === 1) {
              seq.push({ kind: 'func', name: 'log', arg: args[0] })
            } else if (args.length === 2) {
              seq.push({ kind: 'logbase', base: args[0], arg: args[1] })
            } else {
              throw new CalcException('SYNTAX_ERROR', 'Lỗi cú pháp: log nhận 1 hoặc 2 đối số')
            }
          } else {
            if (args.length !== 1) {
              throw new CalcException('SYNTAX_ERROR', `Lỗi cú pháp: ${lower} cần 1 đối số`)
            }
            seq.push({ kind: 'func', name: normalizeFuncAlias(lower), arg: args[0] })
          }
          continue
        }

        if (isMemoryVar(tok.value)) {
          seq.push({ kind: 'var', name: tok.value })
          continue
        }
        // Implicit multiplication of adjacent uppercase memory vars (e.g. AB, AM) or with x (e.g. Ax)
        if (/^[ABCDEFM]+x?$/.test(tok.value)) {
          for (const ch of tok.value) {
            if (ch === 'x') seq.push({ kind: 'const', value: 'x' })
            else seq.push({ kind: 'var', name: ch as MemoryVar })
          }
          continue
        }
        if (lower === 'pi') {
          seq.push({ kind: 'const', value: 'pi' })
          continue
        }
        if (lower === 'e') {
          seq.push({ kind: 'const', value: 'e' })
          continue
        }
        if (lower === 'ans') {
          seq.push({ kind: 'const', value: 'ans' })
          continue
        }
        if (lower === 'x') {
          seq.push({ kind: 'const', value: 'x' })
          continue
        }

        // Support implicit concatenation like `2x` already handled via num+ident,
        // or `xe` / `pix`? Reject unknown multi-letter identifiers to catch typos like `sinn(1)` or `foo`.
        throw new CalcException('SYNTAX_ERROR', `Lỗi cú pháp: Hàm hoặc biến không hợp lệ '${tok.value}'`)
      }

      throw new CalcException('SYNTAX_ERROR', 'Lỗi cú pháp: Biểu thức không hợp lệ')
    }

    return seq
  }

  function parseCallArgs(): ExprSequence[] {
    const lp = consume()
    if (!lp || lp.kind !== 'lparen') {
      throw new CalcException('SYNTAX_ERROR', 'Lỗi cú pháp: Thiếu dấu mở ngoặc')
    }
    const args: ExprSequence[] = []
    while (true) {
      const arg = parseRangeUntil(true)
      args.push(arg)
      const next = peek()
      if (!next) {
        throw new CalcException('SYNTAX_ERROR', 'Lỗi cú pháp: Thiếu dấu đóng ngoặc')
      }
      if (next.kind === 'comma') {
        consume()
        continue
      }
      if (next.kind === 'rparen') {
        consume()
        break
      }
      throw new CalcException('SYNTAX_ERROR', 'Lỗi cú pháp: Đối số hàm không hợp lệ')
    }
    return args
  }

  function parseExponentOperand(): ExprSequence {
    const tok = peek()
    if (!tok) {
      throw new CalcException('SYNTAX_ERROR', 'Lỗi cú pháp: Thiếu số mũ sau ^')
    }
    if (tok.kind === 'op' && (tok.value === '+' || tok.value === '-')) {
      consume()
      return [{ kind: 'op', value: tok.value }, ...parseExponentOperand()]
    }
    let base: ExprSequence
    if (tok.kind === 'lparen') {
      consume()
      const inner = parseRangeUntil(true)
      const closeTok = peek()
      if (!closeTok || closeTok.kind !== 'rparen') {
        throw new CalcException('SYNTAX_ERROR', 'Lỗi cú pháp: Thiếu dấu đóng ngoặc')
      }
      consume()
      const next = peek()
      if (next && ((next.kind === 'op' && next.value === '^') || next.kind === 'postfix')) {
        base = [{ kind: 'paren', open: '(' }, ...inner, { kind: 'paren', open: ')' }]
      } else {
        base = inner
      }
    } else if (tok.kind === 'num') {
      consume()
      base = makeNumNodes(tok.value)
      if (peek()?.kind === 'sci') {
        const s = consume() as Extract<TextToken, { kind: 'sci' }>
        base.push({ kind: 'sci10', exp: makeSignedDigits(s.exp) })
      }
    } else if (tok.kind === 'ident') {
      // Parse single ident or func call as exponent
      base = parseSingleIdentAsSeq()
    } else {
      throw new CalcException('SYNTAX_ERROR', 'Lỗi cú pháp: Số mũ không hợp lệ')
    }

    while (peek()?.kind === 'postfix') {
      const pf = consume() as Extract<TextToken, { kind: 'postfix' }>
      base.push({ kind: 'postfix', value: pf.value })
    }

    const nextTok = peek()
    if (nextTok?.kind === 'op' && nextTok.value === '^') {
      consume()
      const rightExp = parseExponentOperand()
      base.push({ kind: 'pow', exp: rightExp })
    }

    return base
  }

  function parseSingleIdentAsSeq(): ExprSequence {
    const tok = consume()
    if (!tok || tok.kind !== 'ident') {
      throw new CalcException('SYNTAX_ERROR', 'Lỗi cú pháp: Biểu thức không hợp lệ')
    }
    const lower = tok.value.toLowerCase()
    if (KNOWN_FUNCS.has(lower) && peek()?.kind === 'lparen') {
      const args = parseCallArgs()
      if (lower === 'sqrt' && args.length === 1) return [{ kind: 'sqrt', radicand: args[0] }]
      if (lower === 'cbrt' && args.length === 1) {
        return [{ kind: 'nroot', index: [{ kind: 'num', value: '3' }], radicand: args[0] }]
      }
      if (lower === 'nroot' && args.length === 2) {
        return [{ kind: 'nroot', index: args[0], radicand: args[1] }]
      }
      if (lower === 'logbase' && args.length === 2) {
        return [{ kind: 'logbase', base: args[0], arg: args[1] }]
      }
      if (lower === 'log') {
        if (args.length === 1) return [{ kind: 'func', name: 'log', arg: args[0] }]
        if (args.length === 2) return [{ kind: 'logbase', base: args[0], arg: args[1] }]
      }
      if (args.length === 1) {
        return [{ kind: 'func', name: normalizeFuncAlias(lower), arg: args[0] }]
      }
      throw new CalcException('SYNTAX_ERROR', `Lỗi cú pháp: Số đối số không hợp lệ cho ${lower}`)
    }
    if (isMemoryVar(tok.value)) {
      return [{ kind: 'var', name: tok.value }]
    }
    if (/^[ABCDEFM]+x?$/.test(tok.value)) {
      return Array.from(tok.value).map((ch) =>
        ch === 'x'
          ? { kind: 'const' as const, value: 'x' as const }
          : { kind: 'var' as const, name: ch as MemoryVar },
      )
    }
    if (lower === 'pi' || lower === 'e' || lower === 'ans' || lower === 'x') {
      return [{ kind: 'const', value: lower }]
    }
    throw new CalcException('SYNTAX_ERROR', `Lỗi cú pháp: Hàm hoặc biến không hợp lệ '${tok.value}'`)
  }

  return parseRangeUntil(false)
}

// ---------- AST Sequence Evaluator ----------

type EvalToken =
  | { kind: 'literal'; text: string }
  | { kind: 'node'; node: ExprNode }

function coalesceSequence(seq: ExprSequence): EvalToken[] {
  const tokens: EvalToken[] = []
  let i = 0
  while (i < seq.length) {
    const n = seq[i]
    if (n.kind === 'num') {
      let text = n.value
      while (i + 1 < seq.length && seq[i + 1].kind === 'num') {
        i++
        text += (seq[i] as { kind: 'num'; value: string }).value
      }
      tokens.push({ kind: 'literal', text })
      i++
      continue
    }
    tokens.push({ kind: 'node', node: n })
    i++
  }
  return tokens
}

function canStartPrimary(tok: EvalToken | undefined): boolean {
  if (!tok) return false
  if (tok.kind === 'literal') return true
  const n = tok.node
  return (
    n.kind === 'const' ||
    n.kind === 'var' ||
    (n.kind === 'paren' && n.open === '(') ||
    n.kind === 'func' ||
    n.kind === 'frac' ||
    n.kind === 'sqrt' ||
    n.kind === 'nroot' ||
    n.kind === 'logbase'
  )
}

function checkFinite(val: number): number {
  if (!Number.isFinite(val)) {
    throw new CalcException('OVERFLOW_ERROR', 'Lỗi tràn số: Kết quả vượt quá giới hạn')
  }
  return val
}

function toRadians(val: number, angleUnit: AngleUnit): number {
  if (angleUnit === 'rad') return val
  const mod = ((val % 360) + 360) % 360
  return (mod * Math.PI) / 180
}

function fromRadians(rad: number, angleUnit: AngleUnit): number {
  return angleUnit === 'deg' ? (rad * 180) / Math.PI : rad
}

function snapTrigZero(v: number): number {
  return Math.abs(v) < 1e-15 ? 0 : v
}

function evalSinDegExact(deg: number): number | null {
  const mod = ((deg % 360) + 360) % 360
  if (mod === 0 || mod === 180) return 0
  if (mod === 90) return 1
  if (mod === 270) return -1
  if (mod === 30 || mod === 150) return 0.5
  if (mod === 210 || mod === 330) return -0.5
  return null
}

function evalCosDegExact(deg: number): number | null {
  const mod = ((deg % 360) + 360) % 360
  if (mod === 90 || mod === 270) return 0
  if (mod === 0) return 1
  if (mod === 180) return -1
  if (mod === 60 || mod === 300) return 0.5
  if (mod === 120 || mod === 240) return -0.5
  return null
}

function evalTanDegExact(deg: number): number | null {
  const mod = ((deg % 180) + 180) % 180
  if (mod === 0) return 0
  if (mod === 45) return 1
  if (mod === 135) return -1
  return null
}

function evalInternal(seq: ExprSequence, ctx: EvalContext): InternalValue {
  if (seq.length === 0) {
    throw new CalcException('SYNTAX_ERROR', 'Lỗi cú pháp: Biểu thức chưa đầy đủ')
  }

  const angleUnit: AngleUnit = ctx.angleUnit ?? 'rad'
  const tokens = coalesceSequence(seq)
  let pos = 0

  const peek = () => tokens[pos]
  const consume = () => tokens[pos++]

  function parseAdditive(): InternalValue {
    let left = parseMultiplicative()
    while (pos < tokens.length) {
      const tok = peek()
      if (tok?.kind === 'node' && tok.node.kind === 'op' && (tok.node.value === '+' || tok.node.value === '-')) {
        consume()
        const right = parseMultiplicative()
        if (tok.node.value === '+') {
          left = {
            num: checkFinite(left.num + right.num),
            rat: ratAdd(left.rat, right.rat),
          }
        } else {
          left = {
            num: checkFinite(left.num - right.num),
            rat: ratSub(left.rat, right.rat),
          }
        }
      } else {
        break
      }
    }
    return left
  }

  function parseMultiplicative(): InternalValue {
    let left = parseUnary()
    while (pos < tokens.length) {
      const tok = peek()
      if (tok?.kind === 'node' && tok.node.kind === 'op' && (tok.node.value === '*' || tok.node.value === '/')) {
        consume()
        const right = parseUnary()
        if (tok.node.value === '*') {
          left = {
            num: checkFinite(left.num * right.num),
            rat: ratMul(left.rat, right.rat),
          }
        } else {
          if (right.num === 0) {
            throw new CalcException('DOMAIN_ERROR', 'Lỗi toán học: Chia cho 0')
          }
          left = {
            num: checkFinite(left.num / right.num),
            rat: ratDiv(left.rat, right.rat),
          }
        }
      } else if (canStartPrimary(tok)) {
        // Implicit multiplication (e.g. 2pi, 2(3+4), 2x, 2sin(30))
        const right = parseUnary()
        left = {
          num: checkFinite(left.num * right.num),
          rat: ratMul(left.rat, right.rat),
        }
      } else {
        break
      }
    }
    return left
  }

  function parseUnary(): InternalValue {
    const tok = peek()
    if (tok?.kind === 'node' && tok.node.kind === 'op' && (tok.node.value === '+' || tok.node.value === '-')) {
      consume()
      const inner = parseUnary()
      if (tok.node.value === '+') return inner
      return {
        num: inner.num === 0 ? 0 : -inner.num,
        rat: inner.rat ? makeRational(-inner.rat.n, inner.rat.d) : undefined,
      }
    }
    return parsePower()
  }

  function parsePower(): InternalValue {
    const base = parsePostfix()
    const tok = peek()
    if (tok?.kind === 'node' && tok.node.kind === 'pow') {
      consume()
      const powNode = tok.node
      if (powNode.exp.length === 0) {
        throw new CalcException('SYNTAX_ERROR', 'Lỗi cú pháp: Biểu thức mũ chưa đầy đủ')
      }
      const expFirst = evalInternal(powNode.exp, ctx)
      // Right-associative chaining if consecutive pow nodes follow in sequence
      const expCombined = chainFollowingPow(expFirst)
      return applyPower(base, expCombined)
    }
    return base
  }

  function chainFollowingPow(currentExp: InternalValue): InternalValue {
    const next = peek()
    if (next?.kind === 'node' && next.node.kind === 'pow') {
      consume()
      const nextNode = next.node
      if (nextNode.exp.length === 0) {
        throw new CalcException('SYNTAX_ERROR', 'Lỗi cú pháp: Biểu thức mũ chưa đầy đủ')
      }
      const rightExp = chainFollowingPow(evalInternal(nextNode.exp, ctx))
      return applyPower(currentExp, rightExp)
    }
    return currentExp
  }

  function applyPower(base: InternalValue, exp: InternalValue): InternalValue {
    if (base.num === 0 && exp.num <= 0) {
      throw new CalcException('DOMAIN_ERROR', 'Lỗi toán học: Lũy thừa 0 với số mũ <= 0 không xác định')
    }
    if (base.num < 0) {
      const rounded = Math.round(exp.num)
      if (Math.abs(exp.num - rounded) >= 1e-12) {
        throw new CalcException('DOMAIN_ERROR', 'Lỗi toán học: Lũy thừa số âm với số mũ không nguyên')
      }
      const val = checkFinite(Math.pow(base.num, rounded))
      return {
        num: val,
        rat: ratPowInt(base.rat, exp.rat),
      }
    }
    const val = checkFinite(Math.pow(base.num, exp.num))
    return {
      num: val,
      rat: ratPowInt(base.rat, exp.rat),
    }
  }

  function parsePostfix(): InternalValue {
    let cur = parsePrimary()
    while (pos < tokens.length) {
      const tok = peek()
      if (tok?.kind === 'node' && tok.node.kind === 'sci10') {
        consume()
        if (tok.node.exp.length === 0) {
          throw new CalcException('SYNTAX_ERROR', 'Lỗi cú pháp: Thiếu số mũ cho ×10^')
        }
        const expVal = evalInternal(tok.node.exp, ctx)
        const pow10 = checkFinite(Math.pow(10, expVal.num))
        const val = checkFinite(cur.num * pow10)
        const rat =
          cur.rat && expVal.rat && expVal.rat.d === 1n
            ? ratMul(cur.rat, ratPowInt({ n: 10n, d: 1n }, expVal.rat))
            : undefined
        cur = { num: val, rat }
      } else if (tok?.kind === 'node' && tok.node.kind === 'postfix') {
        consume()
        if (tok.node.value === '%') {
          cur = {
            num: checkFinite(cur.num / 100),
            rat: ratDiv(cur.rat, { n: 100n, d: 1n }),
          }
        } else {
          // Factorial '!'
          const rounded = Math.round(cur.num)
          if (cur.num < 0 || Math.abs(cur.num - rounded) >= 1e-12) {
            throw new CalcException('DOMAIN_ERROR', 'Lỗi toán học: Giai thừa chỉ áp dụng cho số nguyên >= 0')
          }
          if (rounded > 170) {
            throw new CalcException('OVERFLOW_ERROR', 'Lỗi tràn số: Giai thừa vượt quá giới hạn (n <= 170)')
          }
          let prod = 1
          let bigProd = 1n
          for (let k = 2; k <= rounded; k++) {
            prod *= k
            if (rounded <= 20) bigProd *= BigInt(k)
          }
          cur = {
            num: checkFinite(prod),
            rat: rounded <= 20 ? { n: bigProd, d: 1n } : undefined,
          }
        }
      } else {
        break
      }
    }
    return cur
  }

  function parsePrimary(): InternalValue {
    const tok = peek()
    if (!tok) {
      throw new CalcException('SYNTAX_ERROR', 'Lỗi cú pháp: Biểu thức chưa đầy đủ')
    }

    if (tok.kind === 'literal') {
      consume()
      if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(tok.text) || tok.text === '.') {
        throw new CalcException('SYNTAX_ERROR', `Lỗi cú pháp: Số không hợp lệ '${tok.text}'`)
      }
      const num = Number(tok.text)
      if (!Number.isFinite(num)) {
        throw new CalcException('OVERFLOW_ERROR', 'Lỗi tràn số: Giá trị số quá lớn')
      }
      return {
        num,
        rat: parseDecimalToRational(tok.text),
      }
    }

    const node = tok.node
    if (node.kind === 'pow') {
      throw new CalcException('SYNTAX_ERROR', 'Thiếu cơ số cho lũy thừa')
    }
    if (node.kind === 'sci10') {
      throw new CalcException('SYNTAX_ERROR', 'Lỗi cú pháp: Thiếu hệ số trước ×10^')
    }
    if (node.kind === 'postfix') {
      throw new CalcException('SYNTAX_ERROR', `Lỗi cú pháp: Thiếu toán hạng trước '${node.value}'`)
    }
    if (node.kind === 'op') {
      throw new CalcException('SYNTAX_ERROR', `Lỗi cú pháp: Toán tử '${node.value}' không hợp lệ tại vị trí này`)
    }

    if (node.kind === 'var') {
      consume()
      const val = ctx.vars?.[node.name] ?? 0
      if (!Number.isFinite(val)) {
        throw new CalcException('OVERFLOW_ERROR', `Lỗi tràn số: Giá trị biến ${node.name} không hợp lệ`)
      }
      return { num: val }
    }

    if (node.kind === 'const') {
      consume()
      switch (node.value) {
        case 'pi':
          return { num: Math.PI }
        case 'e':
          return { num: Math.E }
        case 'ans': {
          const ansVal = ctx.ans ?? 0
          if (!Number.isFinite(ansVal)) {
            throw new CalcException('OVERFLOW_ERROR', 'Lỗi tràn số: Giá trị Ans không hợp lệ')
          }
          return { num: ansVal }
        }
        case 'x': {
          if (ctx.x === undefined) {
            throw new CalcException('SYNTAX_ERROR', 'Biểu thức chứa biến x chưa có giá trị')
          }
          if (!Number.isFinite(ctx.x)) {
            throw new CalcException('OVERFLOW_ERROR', 'Lỗi tràn số: Giá trị biến x không hợp lệ')
          }
          return { num: ctx.x }
        }
      }
    }

    if (node.kind === 'paren') {
      if (node.open !== '(') {
        throw new CalcException('SYNTAX_ERROR', 'Lỗi cú pháp: Dư dấu đóng ngoặc')
      }
      consume()
      const inner = parseAdditive()
      const closeTok = peek()
      if (!closeTok || closeTok.kind !== 'node' || closeTok.node.kind !== 'paren' || closeTok.node.open !== ')') {
        throw new CalcException('SYNTAX_ERROR', 'Thiếu dấu đóng ngoặc')
      }
      consume()
      return inner
    }

    if (node.kind === 'frac') {
      consume()
      if (node.num.length === 0 || node.den.length === 0) {
        throw new CalcException('SYNTAX_ERROR', 'Lỗi cú pháp: Phân số chưa đầy đủ')
      }
      const numVal = evalInternal(node.num, ctx)
      const denVal = evalInternal(node.den, ctx)
      if (denVal.num === 0) {
        throw new CalcException('DOMAIN_ERROR', 'Lỗi toán học: Chia cho 0')
      }
      return {
        num: checkFinite(numVal.num / denVal.num),
        rat: ratDiv(numVal.rat, denVal.rat),
      }
    }

    if (node.kind === 'sqrt') {
      consume()
      if (node.radicand.length === 0) {
        throw new CalcException('SYNTAX_ERROR', 'Lỗi cú pháp: Căn thức chưa đầy đủ')
      }
      const rad = evalInternal(node.radicand, ctx)
      if (rad.num < 0) {
        throw new CalcException('DOMAIN_ERROR', 'Lỗi toán học: Căn bậc hai của số âm')
      }
      return {
        num: checkFinite(Math.sqrt(rad.num)),
        rat: ratRoot(rad.rat, 2),
      }
    }

    if (node.kind === 'nroot') {
      consume()
      if (node.index.length === 0 || node.radicand.length === 0) {
        throw new CalcException('SYNTAX_ERROR', 'Lỗi cú pháp: Căn bậc n chưa đầy đủ')
      }
      const idx = evalInternal(node.index, ctx)
      const rad = evalInternal(node.radicand, ctx)
      if (idx.num === 0) {
        throw new CalcException('DOMAIN_ERROR', 'Lỗi toán học: Bậc căn phải khác 0')
      }
      const roundedIdx = Math.round(idx.num)
      const isIntIdx = Math.abs(idx.num - roundedIdx) < 1e-12
      if (rad.num < 0) {
        if (isIntIdx && Math.abs(roundedIdx) % 2 === 1) {
          return {
            num: checkFinite(-Math.pow(-rad.num, 1 / roundedIdx)),
            rat: roundedIdx > 0 ? ratRoot(rad.rat, roundedIdx) : undefined,
          }
        }
        throw new CalcException('DOMAIN_ERROR', 'Lỗi toán học: Căn bậc chẵn của số âm')
      }
      if (rad.num === 0 && idx.num < 0) {
        throw new CalcException('DOMAIN_ERROR', 'Lỗi toán học: Chia cho 0')
      }
      return {
        num: checkFinite(Math.pow(rad.num, 1 / idx.num)),
        rat: isIntIdx && roundedIdx > 0 ? ratRoot(rad.rat, roundedIdx) : undefined,
      }
    }

    if (node.kind === 'logbase') {
      consume()
      if (node.base.length === 0 || node.arg.length === 0) {
        throw new CalcException('SYNTAX_ERROR', 'Lỗi cú pháp: Biểu thức logarit chưa đầy đủ')
      }
      const base = evalInternal(node.base, ctx)
      const arg = evalInternal(node.arg, ctx)
      if (base.num <= 0 || Math.abs(base.num - 1) < 1e-14) {
        throw new CalcException('DOMAIN_ERROR', 'Lỗi toán học: Cơ số logarit phải > 0 và ≠ 1')
      }
      if (arg.num <= 0) {
        throw new CalcException('DOMAIN_ERROR', 'Lỗi toán học: Đối số logarit phải > 0')
      }
      const rawLog = Math.log(arg.num) / Math.log(base.num)
      const roundedLog = Math.round(rawLog)
      const exactLog =
        Number.isInteger(base.num) &&
        Number.isInteger(arg.num) &&
        Math.abs(rawLog - roundedLog) < 1e-12 &&
        Math.pow(base.num, roundedLog) === arg.num
          ? roundedLog
          : rawLog
      return {
        num: checkFinite(exactLog),
      }
    }

    if (node.kind === 'func') {
      consume()
      if (node.arg.length === 0) {
        throw new CalcException('SYNTAX_ERROR', `Lỗi cú pháp: Thiếu đối số cho ${node.name}`)
      }
      const arg = evalInternal(node.arg, ctx)
      const v = arg.num

      switch (node.name) {
        case 'sin': {
          if (angleUnit === 'deg') {
            const exact = evalSinDegExact(v)
            if (exact !== null) return { num: exact }
          }
          const rad = toRadians(v, angleUnit)
          return { num: checkFinite(snapTrigZero(Math.sin(rad))) }
        }
        case 'cos': {
          if (angleUnit === 'deg') {
            const exact = evalCosDegExact(v)
            if (exact !== null) return { num: exact }
          }
          const rad = toRadians(v, angleUnit)
          return { num: checkFinite(snapTrigZero(Math.cos(rad))) }
        }
        case 'tan': {
          if (angleUnit === 'deg') {
            const mod180 = ((v % 180) + 180) % 180
            if (Math.abs(mod180 - 90) < 1e-12) {
              throw new CalcException('DOMAIN_ERROR', 'Lỗi toán học: tan không xác định tại góc này')
            }
            const exact = evalTanDegExact(v)
            if (exact !== null) return { num: exact }
          }
          const rad = toRadians(v, angleUnit)
          const c = Math.cos(rad)
          if (Math.abs(c) < 1e-14) {
            throw new CalcException('DOMAIN_ERROR', 'Lỗi toán học: tan không xác định tại góc này')
          }
          return { num: checkFinite(snapTrigZero(Math.sin(rad) / c)) }
        }
        case 'asin': {
          if (Math.abs(v) > 1 + 1e-12) {
            throw new CalcException('DOMAIN_ERROR', 'Lỗi toán học: Giá trị ngoài miền [-1, 1]')
          }
          const clamped = Math.max(-1, Math.min(1, v))
          return { num: checkFinite(fromRadians(Math.asin(clamped), angleUnit)) }
        }
        case 'acos': {
          if (Math.abs(v) > 1 + 1e-12) {
            throw new CalcException('DOMAIN_ERROR', 'Lỗi toán học: Giá trị ngoài miền [-1, 1]')
          }
          const clamped = Math.max(-1, Math.min(1, v))
          return { num: checkFinite(fromRadians(Math.acos(clamped), angleUnit)) }
        }
        case 'atan': {
          return { num: checkFinite(fromRadians(Math.atan(v), angleUnit)) }
        }
        case 'ln': {
          if (v <= 0) {
            throw new CalcException('DOMAIN_ERROR', 'Lỗi toán học: Logarit của số <= 0')
          }
          return { num: checkFinite(Math.log(v)) }
        }
        case 'log': {
          if (v <= 0) {
            throw new CalcException('DOMAIN_ERROR', 'Lỗi toán học: Logarit của số <= 0')
          }
          return { num: checkFinite(Math.log10(v)) }
        }
        case 'abs': {
          return {
            num: checkFinite(Math.abs(v)),
            rat: arg.rat ? makeRational(absBig(arg.rat.n), arg.rat.d) : undefined,
          }
        }
      }
    }

    throw new CalcException('SYNTAX_ERROR', 'Lỗi cú pháp: Biểu thức không hợp lệ')
  }

  const result = parseAdditive()
  if (pos < tokens.length) {
    const leftover = tokens[pos]
    if (leftover.kind === 'node' && leftover.node.kind === 'paren' && leftover.node.open === ')') {
      throw new CalcException('SYNTAX_ERROR', 'Lỗi cú pháp: Dư dấu đóng ngoặc')
    }
    throw new CalcException('SYNTAX_ERROR', 'Lỗi cú pháp: Biểu thức chưa hợp lệ')
  }

  return result
}

export function evaluateExpr(seq: ExprSequence, ctx: EvalContext = {}): EvalResult {
  try {
    const res = evalInternal(seq, ctx)
    const value = Object.is(res.num, -0) ? 0 : res.num
    if (!Number.isFinite(value)) {
      return {
        ok: false,
        error: { code: 'OVERFLOW_ERROR', message: 'Lỗi tràn số: Kết quả vượt quá giới hạn' },
      }
    }
    return {
      ok: true,
      value,
      formatted: formatNumber(value),
      exact: res.rat,
      exactLatex: res.rat ? formatRationalLatex(res.rat) : undefined,
    }
  } catch (err) {
    if (err instanceof CalcException) {
      return {
        ok: false,
        error: { code: err.code, message: err.message },
      }
    }
    return {
      ok: false,
      error: { code: 'SYNTAX_ERROR', message: 'Lỗi cú pháp: Không thể tính biểu thức' },
    }
  }
}

export function evaluateText(input: string, ctx: EvalContext = {}): EvalResult {
  try {
    const seq = parseTextToExpr(input)
    return evaluateExpr(seq, ctx)
  } catch (err) {
    if (err instanceof CalcException) {
      return {
        ok: false,
        error: { code: err.code, message: err.message },
      }
    }
    return {
      ok: false,
      error: { code: 'SYNTAX_ERROR', message: 'Lỗi cú pháp: Không thể phân tích biểu thức' },
    }
  }
}

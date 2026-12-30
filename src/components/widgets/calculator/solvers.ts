import { evaluateExpr, formatNumber, parseTextToExpr } from './mathEngine'
import type { AngleUnit, CalcError, ExprSequence, MemoryVar } from './types'

export interface PolynomialRoot {
  value: number
  multiplicity: number
}

export interface PolynomialResult {
  degree: 2 | 3 | 4
  effectiveDegree: 0 | 1 | 2 | 3 | 4
  status: 'roots' | 'no_real_roots' | 'infinite' | 'no_solution'
  roots: PolynomialRoot[]
  message: string
}

export interface SolveResult {
  status: 'solved' | 'no_solution'
  root?: number
  residual?: number
  message: string
  error?: CalcError
}

export interface LinearSystemResult {
  size: 2 | 3 | 4
  status: 'unique' | 'no_solution' | 'infinite'
  solution?: number[]
  parametric?: string[]
  residual?: number
  message: string
}

const ROOT_RESIDUAL_TOL = 1e-6

function evalPolyHorner(coeffs: number[], x: number): { p: number; dp: number; d2p: number } {
  let p = coeffs[0]
  let dp = 0
  let d2p = 0
  for (let i = 1; i < coeffs.length; i++) {
    d2p = d2p * x + 2 * dp
    dp = dp * x + p
    p = p * x + coeffs[i]
  }
  return { p, dp, d2p }
}

/**
 * Polish a candidate root using u(x) = P(x)/P'(x) Newton (converts multiple roots
 * into simple roots), followed by direct Newton/Halley refinement on P(x), always
 * retaining the iterate with smallest |P(x)|.
 */
function polishPolynomialRoot(coeffs: number[], initialX: number): number {
  let bestX = initialX
  let bestAbsP = Math.abs(evalPolyHorner(coeffs, initialX).p)

  // Phase A: Newton on u(x) = P(x) / P'(x)
  let x = initialX
  for (let iter = 0; iter < 25; iter++) {
    const { p, dp, d2p } = evalPolyHorner(coeffs, x)
    const absP = Math.abs(p)
    if (absP < bestAbsP) {
      bestAbsP = absP
      bestX = x
    }
    if (absP < 1e-15) break
    if (Math.abs(dp) < 1e-30) break

    const denom = dp * dp - p * d2p
    if (Math.abs(denom) < 1e-30) break
    const step = (p * dp) / denom
    if (!Number.isFinite(step)) break
    const nextX = x - step
    if (!Number.isFinite(nextX)) break
    x = nextX
    if (Math.abs(step) <= 1e-14 * Math.max(1, Math.abs(x))) break
  }

  // Phase B: Direct Halley/Newton refinement from bestX
  x = bestX
  for (let iter = 0; iter < 15; iter++) {
    const { p, dp, d2p } = evalPolyHorner(coeffs, x)
    const absP = Math.abs(p)
    if (absP < bestAbsP) {
      bestAbsP = absP
      bestX = x
    }
    if (absP === 0) break
    if (Math.abs(dp) < 1e-30) break

    const halleyDen = 2 * dp * dp - p * d2p
    const step = Math.abs(halleyDen) > 1e-30 ? (2 * p * dp) / halleyDen : p / dp
    if (!Number.isFinite(step)) break
    const nextX = x - step
    if (!Number.isFinite(nextX)) break
    const nextAbsP = Math.abs(evalPolyHorner(coeffs, nextX).p)
    if (nextAbsP < bestAbsP) {
      bestAbsP = nextAbsP
      bestX = nextX
    }
    x = nextX
    if (Math.abs(step) <= 1e-14 * Math.max(1, Math.abs(x))) break
  }

  return Object.is(bestX, -0) ? 0 : bestX
}

function solveMonicQuadratic(b: number, c: number): PolynomialRoot[] {
  const disc = b * b - 4 * c
  const scale = b * b + 4 * Math.abs(c) + 1
  if (disc < 0 && Math.abs(disc) <= 1e-10 * scale) {
    const r = -b / 2
    return [{ value: Object.is(r, -0) ? 0 : r, multiplicity: 2 }]
  }
  if (disc < 0) return []
  if (disc === 0) {
    const r = -b / 2
    return [{ value: Object.is(r, -0) ? 0 : r, multiplicity: 2 }]
  }
  const sqrtD = Math.sqrt(disc)
  // Citardauq numerically stable quadratic formula
  const signB = b >= 0 ? 1 : -1
  const q = -0.5 * (b + signB * sqrtD)
  const r1 = q !== 0 ? q : (-b + sqrtD) / 2
  const r2 = q !== 0 ? c / q : (-b - sqrtD) / 2
  if (Math.abs(r1 - r2) <= 1e-7 * Math.max(1, Math.abs(r1))) {
    return [{ value: 0.5 * (r1 + r2), multiplicity: 2 }]
  }
  return r1 <= r2
    ? [
        { value: r1, multiplicity: 1 },
        { value: r2, multiplicity: 1 },
      ]
    : [
        { value: r2, multiplicity: 1 },
        { value: r1, multiplicity: 1 },
      ]
}

function solveMonicCubic(a: number, b: number, c: number): PolynomialRoot[] {
  const shift = a / 3
  const p = b - (a * a) / 3
  const q = (2 * a * a * a) / 27 - (a * b) / 3 + c

  const disc = (q * q) / 4 + (p * p * p) / 27
  const scale = Math.max((q * q) / 4, Math.abs(p * p * p) / 27, 1e-30)

  if (
    Math.abs(p) <= 1e-14 * Math.max(1, Math.abs(b), a * a) &&
    Math.abs(q) <= 1e-14 * Math.max(1, Math.abs(c), Math.abs(a * b), Math.abs(a * a * a)) &&
    disc >= -1e-14 * scale
  ) {
    return [{ value: -shift, multiplicity: 3 }]
  }

  if (disc < 0 && p < 0) {
    const r = 2 * Math.sqrt(-p / 3)
    const denom = Math.sqrt(-(p * p * p) / 27)
    const cosArg = denom > 0 ? Math.max(-1, Math.min(1, (-q / 2) / denom)) : 0
    const phi = Math.acos(cosArg)
    return [0, 1, 2].map((k) => ({
      value: r * Math.cos((phi + 2 * Math.PI * k) / 3) - shift,
      multiplicity: 1,
    }))
  }

  if (Math.abs(disc) <= 1e-14 * scale && p <= 0) {
    // Multiple root case: 3t^2 + p = 0 -> t1 = 2r, t2 = -r
    const r = Math.cbrt(-q / 2)
    return [
      { value: 2 * r - shift, multiplicity: 1 },
      { value: -r - shift, multiplicity: 2 },
    ]
  }

  // Cardano (1 real root)
  const sqrtD = Math.sqrt(Math.max(0, disc))
  const u = Math.cbrt(-q / 2 + sqrtD)
  const v = Math.cbrt(-q / 2 - sqrtD)
  return [{ value: u + v - shift, multiplicity: 1 }]
}

function solveMonicQuartic(a: number, b: number, c: number, d: number): PolynomialRoot[] {
  const shift = a / 4
  const p = b - (3 * a * a) / 8
  const q = c - (a * b) / 2 + (a * a * a) / 8
  const r = d - (a * c) / 4 + (a * a * b) / 16 - (3 * a * a * a * a) / 256

  const qScale = Math.max(1, Math.abs(c), Math.abs(a * b), Math.abs(a * a * a))

  // Biquadratic case: t^4 + p t^2 + r = 0
  if (Math.abs(q) <= 1e-11 * qScale) {
    const uRoots = solveMonicQuadratic(p, r)
    const out: PolynomialRoot[] = []
    const uScale = Math.max(1, Math.abs(p), Math.abs(r))
    for (const ur of uRoots) {
      if (ur.value < -1e-10 * uScale) continue
      const uVal = Math.max(0, ur.value)
      if (uVal <= 1e-14 * uScale) {
        out.push({ value: -shift, multiplicity: ur.multiplicity * 2 })
      } else {
        const sq = Math.sqrt(uVal)
        out.push({ value: -sq - shift, multiplicity: ur.multiplicity })
        out.push({ value: sq - shift, multiplicity: ur.multiplicity })
      }
    }
    return out
  }

  // Ferrari resolvent cubic: m^3 + p m^2 + (p^2/4 - r) m - q^2/8 = 0
  const resolventRoots = solveMonicCubic(p, (p * p) / 4 - r, -(q * q) / 8)
  let m = -Infinity
  for (const rr of resolventRoots) {
    if (rr.value > m) m = rr.value
  }
  if (!Number.isFinite(m) || m <= 0) {
    // Fallback positive root search on resolvent
    let lo = 0
    let hi = Math.max(1, Math.abs(p) + Math.sqrt(Math.abs(r)) + Math.abs(q))
    const fRes = (mv: number) => ((mv + p) * mv + (p * p) / 4 - r) * mv - (q * q) / 8
    while (fRes(hi) <= 0 && hi < 1e30) hi *= 2
    for (let i = 0; i < 60; i++) {
      const mid = 0.5 * (lo + hi)
      if (fRes(mid) <= 0) lo = mid
      else hi = mid
    }
    m = 0.5 * (lo + hi)
  }

  const s = Math.sqrt(Math.max(1e-30, 2 * m))
  const u1 = p / 2 + m - q / (2 * s)
  const u2 = p / 2 + m + q / (2 * s)

  const q1 = solveMonicQuadratic(s, u1)
  const q2 = solveMonicQuadratic(-s, u2)
  return [...q1, ...q2].map((rt) => ({
    value: rt.value - shift,
    multiplicity: rt.multiplicity,
  }))
}

function mergeAndVerifyRoots(coeffs: number[], candidates: PolynomialRoot[]): PolynomialRoot[] {
  const polished = candidates
    .map((cand) => ({
      value: polishPolynomialRoot(coeffs, cand.value),
      multiplicity: cand.multiplicity,
    }))
    .filter((cand) => {
      if (!Number.isFinite(cand.value)) return false
      const res = Math.abs(evalPolyHorner(coeffs, cand.value).p)
      return res < ROOT_RESIDUAL_TOL
    })

  polished.sort((a, b) => a.value - b.value)

  const merged: PolynomialRoot[] = []
  for (const item of polished) {
    const last = merged[merged.length - 1]
    if (last && Math.abs(item.value - last.value) < 1e-5) {
      const totalMult = last.multiplicity + item.multiplicity
      const avg = (last.value * last.multiplicity + item.value * item.multiplicity) / totalMult
      const refined = polishPolynomialRoot(coeffs, avg)
      if (Math.abs(evalPolyHorner(coeffs, refined).p) < ROOT_RESIDUAL_TOL) {
        last.value = refined
        last.multiplicity = totalMult
      } else {
        last.multiplicity = totalMult
      }
    } else {
      merged.push({ ...item })
    }
  }

  return merged
}

export function solvePolynomial(coeffs: number[]): PolynomialResult {
  if (coeffs.length < 3 || coeffs.length > 5) {
    throw new Error('solvePolynomial yêu cầu mảng hệ số bậc 2, 3 hoặc 4')
  }
  if (!coeffs.every((c) => Number.isFinite(c))) {
    throw new Error('Hệ số đa thức phải là số hữu hạn')
  }

  const degree = (coeffs.length - 1) as 2 | 3 | 4
  const maxCoeff = Math.max(...coeffs.map((c) => Math.abs(c)))

  if (maxCoeff === 0) {
    return {
      degree,
      effectiveDegree: 0,
      status: 'infinite',
      roots: [],
      message: 'Phương trình có vô số nghiệm (0 = 0)',
    }
  }

  const threshold = 1e-14 * maxCoeff
  const firstNonZero = coeffs.findIndex((c) => Math.abs(c) > threshold)
  if (firstNonZero === -1) {
    return {
      degree,
      effectiveDegree: 0,
      status: 'infinite',
      roots: [],
      message: 'Phương trình có vô số nghiệm',
    }
  }

  const eff = coeffs.slice(firstNonZero)
  const effectiveDegree = (eff.length - 1) as 0 | 1 | 2 | 3 | 4

  if (effectiveDegree === 0) {
    return {
      degree,
      effectiveDegree: 0,
      status: 'no_solution',
      roots: [],
      message: 'Phương trình vô nghiệm',
    }
  }

  if (effectiveDegree === 1) {
    const rootVal = -eff[1] / eff[0]
    const verified = mergeAndVerifyRoots(coeffs, [{ value: rootVal, multiplicity: 1 }])
    if (verified.length === 0) {
      return {
        degree,
        effectiveDegree: 1,
        status: 'no_real_roots',
        roots: [],
        message: 'Phương trình vô nghiệm thực',
      }
    }
    return {
      degree,
      effectiveDegree: 1,
      status: 'roots',
      roots: verified,
      message: 'Phương trình bậc nhất có 1 nghiệm',
    }
  }

  // Normalize to monic coefficients
  const lead = eff[0]
  const monic = eff.map((c) => c / lead)
  let rawRoots: PolynomialRoot[] = []

  if (effectiveDegree === 2) {
    rawRoots = solveMonicQuadratic(monic[1], monic[2])
  } else if (effectiveDegree === 3) {
    rawRoots = solveMonicCubic(monic[1], monic[2], monic[3])
  } else {
    rawRoots = solveMonicQuartic(monic[1], monic[2], monic[3], monic[4])
  }

  const verified = mergeAndVerifyRoots(coeffs, rawRoots)
  if (verified.length === 0) {
    return {
      degree,
      effectiveDegree,
      status: 'no_real_roots',
      roots: [],
      message: 'Phương trình vô nghiệm thực',
    }
  }

  return {
    degree,
    effectiveDegree,
    status: 'roots',
    roots: verified,
    message: `Tìm thấy ${verified.length} nghiệm thực phân biệt`,
  }
}

// ---------- General Numerical Equation Solver (SOLVE) ----------

function toExprSequence(input: ExprSequence | string): { seq?: ExprSequence; error?: CalcError } {
  if (typeof input !== 'string') {
    return { seq: input }
  }
  try {
    return { seq: parseTextToExpr(input) }
  } catch {
    return {
      error: { code: 'SYNTAX_ERROR', message: 'Lỗi cú pháp: Biểu thức phương trình không hợp lệ' },
    }
  }
}

function validateEquationSyntax(
  seq: ExprSequence,
  angleUnit: AngleUnit,
  extraCtx?: { vars?: Partial<Record<MemoryVar, number>>; ans?: number },
): CalcError | null {
  const probe = evaluateExpr(seq, { x: 1.234567, angleUnit, vars: extraCtx?.vars, ans: extraCtx?.ans })
  if (!probe.ok && probe.error.code === 'SYNTAX_ERROR') {
    return probe.error
  }
  return null
}

function buildSearchGrid(initialGuess: number): number[] {
  const pts = new Set<number>()
  pts.add(initialGuess)

  // Local window around initialGuess
  for (let i = -40; i <= 40; i++) {
    pts.add(initialGuess + i * 0.25)
  }
  for (let i = -30; i <= 30; i++) {
    pts.add(initialGuess + i * 2)
  }

  // Dense global [-20, 20]
  for (let i = -80; i <= 80; i++) {
    pts.add(i * 0.25)
  }

  // Symmetric [-1000, 1000]
  for (let i = -100; i <= 100; i++) {
    pts.add(i * 10)
  }

  // Positive logarithmic grid [1e-4, 1e4] for log/sqrt domains
  for (let exp = -4; exp <= 4; exp++) {
    const base = Math.pow(10, exp)
    for (let m = 1; m <= 9; m += 0.5) {
      pts.add(m * base)
    }
  }

  return Array.from(pts).sort((a, b) => a - b)
}

export function solveEquation(
  lhs: ExprSequence | string,
  rhs: ExprSequence | string,
  initialGuess = 0,
  angleUnit: AngleUnit = 'rad',
  extraCtx?: { vars?: Partial<Record<MemoryVar, number>>; ans?: number },
): SolveResult {
  const lhsParsed = toExprSequence(lhs)
  if (lhsParsed.error || !lhsParsed.seq) {
    return {
      status: 'no_solution',
      message: lhsParsed.error?.message ?? 'Lỗi cú pháp vế trái',
      error: lhsParsed.error,
    }
  }
  const rhsParsed = toExprSequence(rhs)
  if (rhsParsed.error || !rhsParsed.seq) {
    return {
      status: 'no_solution',
      message: rhsParsed.error?.message ?? 'Lỗi cú pháp vế phải',
      error: rhsParsed.error,
    }
  }

  const lhsSeq = lhsParsed.seq
  const rhsSeq = rhsParsed.seq

  const lhsSyntaxErr = validateEquationSyntax(lhsSeq, angleUnit, extraCtx)
  if (lhsSyntaxErr) {
    return { status: 'no_solution', message: lhsSyntaxErr.message, error: lhsSyntaxErr }
  }
  const rhsSyntaxErr = validateEquationSyntax(rhsSeq, angleUnit, extraCtx)
  if (rhsSyntaxErr) {
    return { status: 'no_solution', message: rhsSyntaxErr.message, error: rhsSyntaxErr }
  }

  const evalH = (x: number): number | null => {
    if (!Number.isFinite(x)) return null
    const l = evaluateExpr(lhsSeq, { x, angleUnit, vars: extraCtx?.vars, ans: extraCtx?.ans })
    if (!l.ok) return null
    const r = evaluateExpr(rhsSeq, { x, angleUnit, vars: extraCtx?.vars, ans: extraCtx?.ans })
    if (!r.ok) return null
    const diff = l.value - r.value
    return Number.isFinite(diff) ? diff : null
  }

  const isPoleFreeRoot = (x: number): { valid: boolean; residual: number } => {
    const fx = evalH(x)
    if (fx === null || Math.abs(fx) >= ROOT_RESIDUAL_TOL) {
      return { valid: false, residual: fx === null ? Infinity : Math.abs(fx) }
    }
    const delta = 1e-5 * Math.max(1, Math.abs(x))
    const fLeft = evalH(x - delta)
    const fRight = evalH(x + delta)
    if (fLeft === null && fRight === null) {
      return { valid: false, residual: Math.abs(fx) }
    }
    // Check local continuity: reject vertical asymptote poles
    const leftJump = fLeft !== null ? Math.abs(fLeft - fx) : 0
    const rightJump = fRight !== null ? Math.abs(fRight - fx) : 0
    if ((fLeft !== null && leftJump > 100) || (fRight !== null && rightJump > 100)) {
      const tiny = 1e-7 * Math.max(1, Math.abs(x))
      const tl = evalH(x - tiny)
      const tr = evalH(x + tiny)
      if ((tl !== null && Math.abs(tl - fx) > 10) || (tr !== null && Math.abs(tr - fx) > 10)) {
        return { valid: false, residual: Math.abs(fx) }
      }
    }

    // 1. Genuine sign-changing zero crossing
    const dCross = Math.max(1e-7, 1e-7 * Math.abs(x))
    const cl = evalH(x - dCross)
    const cr = evalH(x + dCross)
    if (cl !== null && cr !== null && cl * cr < 0) {
      return { valid: true, residual: Math.abs(fx) }
    }
    if (fLeft !== null && fRight !== null && fLeft * fRight < 0) {
      return { valid: true, residual: Math.abs(fx) }
    }

    // 2. Domain-boundary root (e.g. sqrt(x) = 0 at x = 0)
    if (
      Math.abs(fx) < 1e-10 &&
      ((fLeft === null && fRight !== null && Math.abs(fRight) > Math.abs(fx)) ||
        (fRight === null && fLeft !== null && Math.abs(fLeft) > Math.abs(fx)))
    ) {
      return { valid: true, residual: Math.abs(fx) }
    }

    // 3. Genuine non-monotone tangent / even-multiplicity root (strict local minimum of |h|).
    // Strictly rejects monotone asymptotic tails (1/x, 1/x^2, e^(-x), atan(x)-pi/2) and underflow 0.
    const absFx = Math.abs(fx)
    const scales = [
      Math.max(1e-5, 1e-5 * Math.abs(x)),
      Math.max(1e-3, 1e-3 * Math.abs(x)),
      Math.max(1e-2, 1e-2 * Math.abs(x)),
    ]
    for (const d of scales) {
      const hl = evalH(x - d)
      const hr = evalH(x + d)
      if (hl !== null && hr !== null && Math.abs(hl) > absFx && Math.abs(hr) > absFx) {
        return { valid: true, residual: absFx }
      }
    }

    return { valid: false, residual: absFx }
  }

  const dampedNewton = (start: number): number | null => {
    let x = start
    let fx = evalH(x)
    if (fx === null) return null
    let runawaySteps = 0

    for (let iter = 0; iter < 60; iter++) {
      if (Math.abs(fx) < 1e-12) return x
      const eps = 1e-6 * Math.max(1, Math.abs(x))
      const fp = evalH(x + eps)
      const fm = evalH(x - eps)

      let df: number | null = null
      if (fp !== null && fm !== null) {
        df = (fp - fm) / (2 * eps)
      } else if (fp !== null) {
        df = (fp - fx) / eps
      } else if (fm !== null) {
        df = (fx - fm) / eps
      }

      if (df === null || !Number.isFinite(df) || Math.abs(df) < 1e-14) {
        break
      }

      const rawStep = fx / df
      if (!Number.isFinite(rawStep)) break

      let alpha = 1
      let accepted = false
      while (alpha >= 1 / 1024) {
        const nextX = x - alpha * rawStep
        const nextFx = evalH(nextX)
        if (nextFx !== null && Math.abs(nextFx) < Math.abs(fx)) {
          if (Math.abs(nextX - start) > 1e5 && fx * nextFx > 0) {
            runawaySteps++
            if (runawaySteps >= 8) return null
          } else if (fx * nextFx <= 0) {
            runawaySteps = 0
          }
          x = nextX
          fx = nextFx
          accepted = true
          break
        }
        alpha *= 0.5
      }
      if (!accepted) break
      if (Math.abs(alpha * rawStep) <= 1e-13 * Math.max(1, Math.abs(x)) && Math.abs(fx) < 1e-9) {
        break
      }
    }

    return Math.abs(fx) < ROOT_RESIDUAL_TOL ? x : null
  }

  const brent = (a0: number, b0: number): number | null => {
    let a = a0
    let b = b0
    let fa = evalH(a)
    let fb = evalH(b)
    if (fa === null || fb === null) return null
    if (fa === 0) return a
    if (fb === 0) return b
    if (fa * fb > 0) return null

    let c = a
    let fc = fa
    let d = b - a
    let e = d

    for (let iter = 0; iter < 50; iter++) {
      if ((fb > 0 && fc > 0) || (fb < 0 && fc < 0)) {
        c = a
        fc = fa
        d = b - a
        e = d
      }
      if (Math.abs(fc) < Math.abs(fb)) {
        a = b
        b = c
        c = a
        fa = fb
        fb = fc
        fc = fa
      }
      const tol = 2e-13 * Math.abs(b) + 1e-13
      const m = 0.5 * (c - b)
      if (Math.abs(m) <= tol || Math.abs(fb) < 1e-13) {
        return b
      }
      if (Math.abs(e) >= tol && Math.abs(fa) > Math.abs(fb)) {
        const s = fb / fa
        let p: number
        let q: number
        if (a === c) {
          p = 2 * m * s
          q = 1 - s
        } else {
          const q1 = fa / fc
          const r = fb / fc
          p = s * (2 * m * q1 * (q1 - r) - (b - a) * (r - 1))
          q = (q1 - 1) * (r - 1) * (s - 1)
        }
        if (p > 0) q = -q
        p = Math.abs(p)
        if (2 * p < Math.min(3 * m * q - Math.abs(tol * q), Math.abs(e * q))) {
          e = d
          d = p / q
        } else {
          d = m
          e = d
        }
      } else {
        d = m
        e = d
      }
      a = b
      fa = fb
      b += Math.abs(d) > tol ? d : m >= 0 ? tol : -tol
      const nextFb = evalH(b)
      if (nextFb === null) return null
      fb = nextFb
    }

    return b
  }

  const goldenMinAbs = (a0: number, b0: number): number | null => {
    const invPhi = (Math.sqrt(5) - 1) / 2
    let a = a0
    let b = b0
    let c = b - invPhi * (b - a)
    let d = a + invPhi * (b - a)
    let fcVal = evalH(c)
    let fdVal = evalH(d)
    if (fcVal === null || fdVal === null) return null
    let fc = Math.abs(fcVal)
    let fd = Math.abs(fdVal)

    for (let iter = 0; iter < 55; iter++) {
      if (Math.abs(b - a) < 1e-12 * Math.max(1, Math.abs(a))) break
      if (fc < fd) {
        b = d
        d = c
        fd = fc
        c = b - invPhi * (b - a)
        const v = evalH(c)
        if (v === null) return null
        fc = Math.abs(v)
      } else {
        a = c
        c = d
        fc = fd
        d = a + invPhi * (b - a)
        const v = evalH(d)
        if (v === null) return null
        fd = Math.abs(v)
      }
    }
    const mid = 0.5 * (a + b)
    const polished = dampedNewton(mid)
    return polished ?? mid
  }

  // Phase 1: Damped Newton from initialGuess
  const candidateRoots: { root: number; residual: number; dist: number }[] = []

  const newtonX = dampedNewton(initialGuess)
  if (newtonX !== null) {
    const check = isPoleFreeRoot(newtonX)
    if (check.valid) {
      if (Math.abs(newtonX - initialGuess) < 1e-3) {
        return {
          status: 'solved',
          root: Object.is(newtonX, -0) ? 0 : newtonX,
          residual: check.residual,
          message: 'Đã tìm thấy nghiệm phương trình',
        }
      }
      candidateRoots.push({
        root: newtonX,
        residual: check.residual,
        dist: Math.abs(newtonX - initialGuess),
      })
    }
  }

  // Phase 2: Multi-scale bracket & local-minimum fallback sorted by distance to initialGuess
  const grid = buildSearchGrid(initialGuess)
  const samples: { x: number; fx: number | null }[] = grid.map((x) => ({
    x,
    fx: evalH(x),
  }))

  interface IntervalCandidate {
    type: 'bracket' | 'min'
    a: number
    b: number
    minDist: number
    dist: number
  }
  const intervals: IntervalCandidate[] = []

  const intervalMinDist = (a: number, b: number): number =>
    initialGuess >= a && initialGuess <= b
      ? 0
      : Math.min(Math.abs(a - initialGuess), Math.abs(b - initialGuess))

  for (let i = 0; i < samples.length; i++) {
    const cur = samples[i]
    if (cur.fx !== null && Math.abs(cur.fx) < 1e-12) {
      const check = isPoleFreeRoot(cur.x)
      if (check.valid) {
        candidateRoots.push({
          root: cur.x,
          residual: check.residual,
          dist: Math.abs(cur.x - initialGuess),
        })
      }
    }
    if (i + 1 < samples.length) {
      const nxt = samples[i + 1]
      if (cur.fx !== null && nxt.fx !== null && cur.fx * nxt.fx < 0) {
        const mid = 0.5 * (cur.x + nxt.x)
        intervals.push({
          type: 'bracket',
          a: cur.x,
          b: nxt.x,
          minDist: intervalMinDist(cur.x, nxt.x),
          dist: Math.abs(mid - initialGuess),
        })
      }
    }
    if (i >= 1 && i + 1 < samples.length) {
      const prev = samples[i - 1]
      const nxt = samples[i + 1]
      if (
        prev.fx !== null &&
        cur.fx !== null &&
        nxt.fx !== null &&
        Math.abs(cur.fx) <= Math.abs(prev.fx) &&
        Math.abs(cur.fx) <= Math.abs(nxt.fx)
      ) {
        intervals.push({
          type: 'min',
          a: prev.x,
          b: nxt.x,
          minDist: intervalMinDist(prev.x, nxt.x),
          dist: Math.abs(cur.x - initialGuess),
        })
      }
    }
  }

  intervals.sort((p, q) => p.minDist - q.minDist || p.dist - q.dist)

  for (const iv of intervals) {
    // Stop early if we already found a root strictly closer than the entire remaining interval
    if (candidateRoots.length > 0) {
      candidateRoots.sort((a, b) => a.dist - b.dist)
      if (candidateRoots[0].dist < iv.minDist) break
    }
    const solved = iv.type === 'bracket' ? brent(iv.a, iv.b) : goldenMinAbs(iv.a, iv.b)
    if (solved !== null) {
      const check = isPoleFreeRoot(solved)
      if (check.valid) {
        candidateRoots.push({
          root: solved,
          residual: check.residual,
          dist: Math.abs(solved - initialGuess),
        })
      }
    }
  }

  if (candidateRoots.length === 0) {
    return {
      status: 'no_solution',
      message: 'Không tìm thấy nghiệm thực phù hợp',
    }
  }

  candidateRoots.sort((a, b) => a.dist - b.dist || a.residual - b.residual)
  const best = candidateRoots[0]
  const cleanRoot = Object.is(best.root, -0) ? 0 : best.root

  return {
    status: 'solved',
    root: cleanRoot,
    residual: best.residual,
    message: 'Đã tìm thấy nghiệm phương trình',
  }
}

// ---------- Linear System Solver (2x2, 3x3, 4x4) ----------

const VAR_NAMES = ['x', 'y', 'z', 't']

function formatLinearCombination(coeffs: { name: string; coeff: number }[], constant: number): string {
  const parts: string[] = []
  const cClean = Math.abs(constant) < 1e-12 ? 0 : constant
  if (cClean !== 0 || coeffs.length === 0) {
    parts.push(formatNumber(cClean))
  }
  for (const term of coeffs) {
    const k = term.coeff
    if (Math.abs(k) < 1e-12) continue
    const absK = Math.abs(k)
    const coeffStr = Math.abs(absK - 1) < 1e-12 ? '' : `${formatNumber(absK)}`
    if (parts.length === 0) {
      parts.push(`${k < 0 ? '-' : ''}${coeffStr}${term.name}`)
    } else {
      parts.push(`${k < 0 ? ' - ' : ' + '}${coeffStr}${term.name}`)
    }
  }
  return parts.join('') || '0'
}

export function solveLinearSystem(matrixA: number[][], vectorB: number[]): LinearSystemResult {
  const n = matrixA.length
  if (n !== 2 && n !== 3 && n !== 4) {
    throw new Error('solveLinearSystem chỉ hỗ trợ hệ 2x2, 3x3 hoặc 4x4')
  }
  if (vectorB.length !== n) {
    throw new Error('Kích thước vector B không khớp ma trận A')
  }

  let normA = 0
  let normB = 0
  for (let i = 0; i < n; i++) {
    if (matrixA[i].length !== n) {
      throw new Error('Ma trận A phải là ma trận vuông')
    }
    for (let j = 0; j < n; j++) {
      const v = matrixA[i][j]
      if (!Number.isFinite(v)) throw new Error('Phần tử ma trận A phải hữu hạn')
      if (Math.abs(v) > normA) normA = Math.abs(v)
    }
    const bv = vectorB[i]
    if (!Number.isFinite(bv)) throw new Error('Phần tử vector B phải hữu hạn')
    if (Math.abs(bv) > normB) normB = Math.abs(bv)
  }

  const size = n as 2 | 3 | 4
  const pivotTol = normA > 0 ? 1e-10 * normA : 0
  const inconsistencyTol = 1e-10 * Math.max(normA, normB, 1e-15)

  // Build augmented matrix [A | b]
  const aug: number[][] = matrixA.map((row, i) => [...row, vectorB[i]])

  const pivotCols: number[] = []
  let pivotRow = 0

  for (let col = 0; col < n && pivotRow < n; col++) {
    let bestRow = pivotRow
    let bestVal = Math.abs(aug[pivotRow][col])
    for (let r = pivotRow + 1; r < n; r++) {
      const val = Math.abs(aug[r][col])
      if (val > bestVal) {
        bestVal = val
        bestRow = r
      }
    }

    if (normA === 0 || bestVal <= pivotTol) {
      continue
    }

    if (bestRow !== pivotRow) {
      const tmp = aug[pivotRow]
      aug[pivotRow] = aug[bestRow]
      aug[bestRow] = tmp
    }

    const pivotVal = aug[pivotRow][col]
    for (let c = col; c <= n; c++) {
      aug[pivotRow][c] /= pivotVal
    }
    aug[pivotRow][col] = 1

    for (let r = 0; r < n; r++) {
      if (r === pivotRow) continue
      const factor = aug[r][col]
      if (factor === 0) continue
      for (let c = col; c <= n; c++) {
        aug[r][c] -= factor * aug[pivotRow][c]
      }
      aug[r][col] = 0
    }

    pivotCols.push(col)
    pivotRow++
  }

  // Check rows below rank for inconsistency: [0 ... 0 | rhs != 0]
  for (let r = pivotCols.length; r < n; r++) {
    if (Math.abs(aug[r][n]) > inconsistencyTol) {
      return {
        size,
        status: 'no_solution',
        message: 'Hệ phương trình vô nghiệm',
      }
    }
  }

  if (pivotCols.length === n) {
    const solution = aug.map((row) => (Object.is(row[n], -0) ? 0 : row[n]))
    let maxResidual = 0
    for (let i = 0; i < n; i++) {
      let sum = 0
      for (let j = 0; j < n; j++) {
        sum += matrixA[i][j] * solution[j]
      }
      const err = Math.abs(sum - vectorB[i])
      if (err > maxResidual) maxResidual = err
    }

    return {
      size,
      status: 'unique',
      solution,
      residual: maxResidual,
      message: 'Hệ phương trình có nghiệm duy nhất',
    }
  }

  // Infinite solutions: build parametric equations
  const pivotSet = new Set(pivotCols)
  const freeCols: number[] = []
  for (let col = 0; col < n; col++) {
    if (!pivotSet.has(col)) freeCols.push(col)
  }

  const paramNames = new Map<number, string>()
  freeCols.forEach((col, idx) => {
    paramNames.set(col, freeCols.length === 1 ? 't' : `t${idx + 1}`)
  })

  const rowForPivotCol = new Map<number, number>()
  pivotCols.forEach((col, r) => rowForPivotCol.set(col, r))

  const parametric: string[] = []
  for (let col = 0; col < n; col++) {
    const vName = VAR_NAMES[col]
    const pName = paramNames.get(col)
    if (pName !== undefined) {
      parametric.push(`${vName} = ${pName} ∈ ℝ`)
    } else {
      const r = rowForPivotCol.get(col)!
      const terms = freeCols.map((fc) => ({
        name: paramNames.get(fc)!,
        coeff: -aug[r][fc],
      }))
      const exprStr = formatLinearCombination(terms, aug[r][n])
      parametric.push(`${vName} = ${exprStr}`)
    }
  }

  return {
    size,
    status: 'infinite',
    parametric,
    message: 'Hệ phương trình có vô số nghiệm',
  }
}

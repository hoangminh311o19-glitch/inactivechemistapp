import test from 'node:test'
import assert from 'node:assert/strict'
import { loadPureModule, assertApprox } from './helpers.mjs'

const {
  solvePolynomial,
  solveEquation,
  solveLinearSystem,
} = await loadPureModule('solvers.ts')
const { evaluateText } = await loadPureModule('mathEngine.ts')

function evalPoly(coeffs, x) {
  return coeffs.reduce((acc, c) => acc * x + c, 0)
}

function assertPolyRoots(coeffs, expectedValues, expectedStatus = 'roots') {
  const res = solvePolynomial(coeffs)
  assert.equal(res.status, expectedStatus, `Coeffs [${coeffs}] expected ${expectedStatus}, got ${res.status} (${res.message})`)
  assert.equal(res.roots.length, expectedValues.length, `Root count mismatch for [${coeffs}]: ${JSON.stringify(res.roots)}`)
  for (let i = 0; i < expectedValues.length; i++) {
    if (i > 0) {
      assert.ok(res.roots[i].value >= res.roots[i - 1].value, 'Roots must be sorted ascending')
    }
    assertApprox(res.roots[i].value, expectedValues[i], 1e-6, `poly [${coeffs}] root[${i}]`)
    const residual = Math.abs(evalPoly(coeffs, res.roots[i].value))
    assert.ok(residual < 1e-6, `Residual |P(${res.roots[i].value})| = ${residual} >= 1e-6`)
  }
  return res
}

test('R3: degree 2, 3, 4 polynomial solver covers distinct, multiple, degenerate, and no-real-root cases', () => {
  // Degree 2
  assertPolyRoots([1, -5, 6], [2, 3])
  const deg2Double = assertPolyRoots([1, -6, 9], [3])
  assert.equal(deg2Double.roots[0].multiplicity, 2)
  assertPolyRoots([1, 0, 1], [], 'no_real_roots')
  // Degenerate degree 2 -> linear & constant
  assertPolyRoots([0, 2, -6], [3])
  assertPolyRoots([0, 0, 5], [], 'no_solution')
  assertPolyRoots([0, 0, 0], [], 'infinite')

  // Degree 3: (x-1)(x-2)(x-3) = x^3 - 6x^2 + 11x - 6
  assertPolyRoots([1, -6, 11, -6], [1, 2, 3])
  // Triple root: (x-2)^3 = x^3 - 6x^2 + 12x - 8
  const deg3Triple = assertPolyRoots([1, -6, 12, -8], [2])
  assert.equal(deg3Triple.roots[0].multiplicity, 3)
  // 1 simple + 1 double root: (x-1)(x+2)^2 = x^3 + 3x^2 - 4
  assertPolyRoots([1, 3, 0, -4], [-2, 1])
  // 1 real root: x^3 - 1 = 0
  assertPolyRoots([1, 0, 0, -1], [1])
  // Scaled tiny coefficients
  assertPolyRoots([1e-8, -6e-8, 11e-8, -6e-8], [1, 2, 3])

  // Degree 4: (x+2)(x+1)(x-1)(x-3) = x^4 - x^3 - 7x^2 + x + 6
  assertPolyRoots([1, -1, -7, 1, 6], [-2, -1, 1, 3])
  // Two double roots: (x^2 - 1)^2 = x^4 - 2x^2 + 1
  const deg4TwoDouble = assertPolyRoots([1, 0, -2, 0, 1], [-1, 1])
  assert.equal(
    deg4TwoDouble.roots.reduce((s, r) => s + r.multiplicity, 0),
    4,
  )
  // Quadruple root: (x-1)^4 = x^4 - 4x^3 + 6x^2 - 4x + 1
  const deg4Quad = assertPolyRoots([1, -4, 6, -4, 1], [1])
  assert.equal(deg4Quad.roots[0].multiplicity, 4)
  // Biquadratic: x^4 - 3x^2 - 4 = 0 -> ±2
  assertPolyRoots([1, 0, -3, 0, -4], [-2, 2])
  // Triple + simple: (x-1)^3(x+2) = x^4 - x^3 - 3x^2 + 5x - 2
  assertPolyRoots([1, -1, -3, 5, -2], [-2, 1])
  // No real roots: x^4 + x^2 + 1 = 0
  assertPolyRoots([1, 0, 1, 0, 1], [], 'no_real_roots')
})

test('R3: general SOLVE finds roots accurately with |f(x)-g(x)| < 1e-6 and rejects poles/unsolvable', () => {
  const solvableCases = [
    { lhs: '2x + 5', rhs: '11', guess: 0, expected: 3, angleUnit: 'rad' },
    { lhs: 'x^3 - 2x - 5', rhs: '0', guess: 2, expected: 2.0945514815423265, angleUnit: 'rad' },
    { lhs: 'sin(x)', rhs: '0.5', guess: 25, expected: 30, angleUnit: 'deg' },
    { lhs: 'sin(x)', rhs: '0.5', guess: 0.4, expected: Math.PI / 6, angleUnit: 'rad' },
    { lhs: 'e^x', rhs: '5', guess: 1, expected: Math.log(5), angleUnit: 'rad' },
    { lhs: 'ln(x)', rhs: '2', guess: 5, expected: Math.exp(2), angleUnit: 'rad' },
    // Tangent root (even multiplicity, no sign change)
    { lhs: '(x - 3)^2', rhs: '0', guess: 1, expected: 3, angleUnit: 'rad' },
    // Guess selects nearest root
    { lhs: 'x^2 - 4', rhs: '0', guess: -3, expected: -2, angleUnit: 'rad' },
    { lhs: 'x^2 - 4', rhs: '0', guess: 3, expected: 2, angleUnit: 'rad' },
    // Chemistry weak-acid dissociation Ka = 1.8e-5, C = 0.1 M
    { lhs: 'x^2 / (0.1 - x)', rhs: '1.8e-5', guess: 0.001, expected: 0.00133267, tol: 1e-6, angleUnit: 'rad' },
  ]

  for (const tc of solvableCases) {
    const res = solveEquation(tc.lhs, tc.rhs, tc.guess, tc.angleUnit)
    assert.equal(res.status, 'solved', `SOLVE failed for ${tc.lhs} = ${tc.rhs}: ${res.message}`)
    assertApprox(res.root, tc.expected, tc.tol ?? 1e-6, `${tc.lhs}=${tc.rhs}`)
    const lVal = evaluateText(tc.lhs, { x: res.root, angleUnit: tc.angleUnit })
    const rVal = evaluateText(tc.rhs, { x: res.root, angleUnit: tc.angleUnit })
    assert.equal(lVal.ok, true)
    assert.equal(rVal.ok, true)
    const residual = Math.abs(lVal.value - rVal.value)
    assert.ok(residual < 1e-6, `Residual ${residual} >= 1e-6 for ${tc.lhs} = ${tc.rhs}`)
  }

  // Unsolvable & vertical asymptote pole rejection
  for (const [lhs, rhs, guess] of [
    ['x^2 + 1', '0', 0],
    ['e^x', '-1', 0],
    ['1/x', '0', 1],
  ]) {
    const res = solveEquation(lhs, rhs, guess, 'rad')
    assert.equal(res.status, 'no_solution', `Expected no_solution for ${lhs} = ${rhs}, got ${JSON.stringify(res)}`)
  }

  // Syntax error propagation
  const synErr = solveEquation('2x +', '1', 0, 'rad')
  assert.equal(synErr.status, 'no_solution')
  assert.equal(synErr.error?.code, 'SYNTAX_ERROR')
})

test('R3: linear system solver 2x2, 3x3, and 4x4 across unique, no_solution, and infinite cases', () => {
  const uniqueCases = [
    {
      name: '2x2 unique (with row swap)',
      A: [
        [0, 2],
        [3, 1],
      ],
      b: [6, 7],
      expected: [4 / 3, 3],
    },
    {
      name: '3x3 unique',
      A: [
        [2, 1, -1],
        [-3, -1, 2],
        [-2, 1, 2],
      ],
      b: [8, -11, -3],
      expected: [2, 3, -1],
    },
    {
      name: '4x4 unique',
      A: [
        [1, 1, 1, 1],
        [2, -1, 3, 0],
        [0, 2, -1, 1],
        [3, 0, 1, 2],
      ],
      b: [10, 9, 5, 14],
      expected: [1, 2, 3, 4],
    },
    {
      name: '2x2 tiny-scale 1e-12 system',
      A: [
        [2e-12, 1e-12],
        [1e-12, -1e-12],
      ],
      b: [5e-12, 1e-12],
      expected: [2, 1],
    },
  ]

  for (const tc of uniqueCases) {
    const res = solveLinearSystem(tc.A, tc.b)
    assert.equal(res.status, 'unique', `${tc.name} expected unique, got ${res.status}`)
    assert.equal(res.solution.length, tc.expected.length)
    for (let i = 0; i < tc.expected.length; i++) {
      assertApprox(res.solution[i], tc.expected[i], 1e-6, `${tc.name}[${i}]`)
    }
    // Check ||Ax - b||_inf < 1e-6
    let maxRes = 0
    for (let r = 0; r < tc.A.length; r++) {
      const sum = tc.A[r].reduce((acc, a, c) => acc + a * res.solution[c], 0)
      maxRes = Math.max(maxRes, Math.abs(sum - tc.b[r]))
    }
    assert.ok(maxRes < 1e-6, `${tc.name} residual ${maxRes} >= 1e-6`)
  }

  // No solution (2x2, 3x3, 4x4)
  const noSolCases = [
    [
      [
        [1, 2],
        [2, 4],
      ],
      [3, 7],
    ],
    [
      [
        [1, 1, 1],
        [2, 2, 2],
        [1, -1, 0],
      ],
      [3, 5, 1],
    ],
    [
      [
        [1, 0, 0, 1],
        [0, 1, 0, 1],
        [1, 1, 0, 2],
        [0, 0, 1, 1],
      ],
      [1, 2, 5, 3],
    ],
  ]
  for (const [A, b] of noSolCases) {
    const res = solveLinearSystem(A, b)
    assert.equal(res.status, 'no_solution', `Expected no_solution for size ${A.length}`)
  }

  // Infinite solutions (2x2, 3x3, 4x4)
  const infCases = [
    [
      [
        [1, 2],
        [2, 4],
      ],
      [3, 6],
    ],
    [
      [
        [1, 1, 1],
        [2, 2, 2],
        [0, 1, -1],
      ],
      [3, 6, 1],
    ],
    [
      [
        [1, 1, 0, 0],
        [0, 0, 1, 1],
        [1, 1, 1, 1],
        [0, 0, 0, 0],
      ],
      [2, 3, 5, 0],
    ],
  ]
  for (const [A, b] of infCases) {
    const res = solveLinearSystem(A, b)
    assert.equal(res.status, 'infinite', `Expected infinite for size ${A.length}`)
    assert.ok(Array.isArray(res.parametric) && res.parametric.length === A.length)
  }
})

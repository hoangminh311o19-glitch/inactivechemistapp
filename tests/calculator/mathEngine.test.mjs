import test from 'node:test'
import assert from 'node:assert/strict'
import { loadPureModule, assertApprox } from './helpers.mjs'

const {
  parseTextToExpr,
  evaluateExpr,
  evaluateText,
  formatNumber,
  formatRationalLatex,
} = await loadPureModule('mathEngine.ts')

test('R2: mixed arithmetic, precedence, implicit multiplication, and postfix operators', () => {
  const cases = [
    ['2 + 3 * 4', 14],
    ['(2 + 3) * 4', 20],
    ['-2^2', -4],
    ['(-2)^2', 4],
    ['2^3^2', 512],
    ['2pi', 2 * Math.PI],
    ['2(3 + 4)', 14],
    ['(1 + 2)(3 + 4)', 21],
    ['0!', 1],
    ['5!', 120],
    ['50%', 0.5],
    ['200 * 15%', 30],
    ['abs(-7.5)', 7.5],
  ]

  for (const [expr, expected] of cases) {
    const res = evaluateText(expr, { angleUnit: 'deg' })
    assert.equal(res.ok, true, `Expected "${expr}" to succeed, got ${res.ok ? '' : res.error.message}`)
    assertApprox(res.value, expected, 1e-12, expr)
  }

  const trigImplicit = evaluateText('2sin(30)', { angleUnit: 'deg' })
  assert.equal(trigImplicit.ok, true)
  assertApprox(trigImplicit.value, 1, 1e-12, '2sin(30)')
})

test('R2: exact rational arithmetic (S<=>D) and large factorial fallback', () => {
  const fracSum = evaluateText('1/2 + 1/3')
  assert.equal(fracSum.ok, true)
  assertApprox(fracSum.value, 5 / 6, 1e-12, '1/2 + 1/3')
  assert.deepEqual(fracSum.exact, { n: 5n, d: 6n })
  assert.equal(fracSum.exactLatex, '\\frac{5}{6}')
  assert.equal(formatRationalLatex({ n: 5n, d: 6n }), '\\frac{5}{6}')

  const decSum = evaluateText('0.125 + 0.375')
  assert.equal(decSum.ok, true)
  assert.deepEqual(decSum.exact, { n: 1n, d: 2n })

  const negInt = evaluateText('-3/4 - 1/4')
  assert.equal(negInt.ok, true)
  assert.equal(negInt.value, -1)
  assert.deepEqual(negInt.exact, { n: -1n, d: 1n })

  const ratPow = evaluateText('(1/2)^3')
  assert.equal(ratPow.ok, true)
  assert.deepEqual(ratPow.exact, { n: 1n, d: 8n })

  const bigFact = evaluateText('30!')
  assert.equal(bigFact.ok, true)
  assert.ok(Number.isFinite(bigFact.value) && bigFact.value > 1e32)
})

test('R2: roots, powers, trig (deg & rad), logarithms, constants, and Ans', () => {
  const degCases = [
    ['sqrt(16)', 4],
    ['sqrt(2)', Math.SQRT2],
    ['nroot(3, -8)', -2],
    ['cbrt(-27)', -3],
    ['nroot(4, 16)', 2],
    ['(-2)^3', -8],
    ['2^-2', 0.25],
    ['sin(30)', 0.5],
    ['cos(60)', 0.5],
    ['sin(180)', 0],
    ['cos(90)', 0],
    ['tan(45)', 1],
    ['asin(0.5)', 30],
    ['acos(0)', 90],
    ['atan(1)', 45],
    ['log(100)', 2],
    ['ln(e)', 1],
    ['ln(1)', 0],
    ['logbase(2, 8)', 3],
    ['log(2, 32)', 5],
  ]

  for (const [expr, expected] of degCases) {
    const res = evaluateText(expr, { angleUnit: 'deg' })
    assert.equal(res.ok, true, `deg "${expr}" failed: ${res.ok ? '' : res.error.message}`)
    assertApprox(res.value, expected, 1e-11, `deg ${expr}`)
  }

  const radCases = [
    ['sin(pi/6)', 0.5],
    ['cos(pi)', -1],
    ['tan(pi/4)', 1],
    ['asin(0.5)', Math.PI / 6],
    ['acos(0)', Math.PI / 2],
  ]

  for (const [expr, expected] of radCases) {
    const res = evaluateText(expr, { angleUnit: 'rad' })
    assert.equal(res.ok, true, `rad "${expr}" failed: ${res.ok ? '' : res.error.message}`)
    assertApprox(res.value, expected, 1e-11, `rad ${expr}`)
  }

  const ansRes = evaluateText('ans * 2 + 1', { ans: 20.5 })
  assert.equal(ansRes.ok, true)
  assertApprox(ansRes.value, 42, 1e-12, 'ans * 2 + 1')
})

test('R2: chemistry scientific notation and small values remain exact (no global near-zero snap)', () => {
  const kw = evaluateText('1e-14')
  assert.equal(kw.ok, true)
  assertApprox(kw.value, 1e-14, 1e-26, '1e-14')
  assert.notEqual(formatNumber(kw.value), '0')

  const hPlus = evaluateText('1e-14 / 1e-7')
  assert.equal(hPlus.ok, true)
  assertApprox(hPlus.value, 1e-7, 1e-19, '1e-14 / 1e-7')

  const ph = evaluateText('-log(1e-7)')
  assert.equal(ph.ok, true)
  assertApprox(ph.value, 7, 1e-12, '-log(1e-7)')

  const tinySum = evaluateText('1e-18 + 2e-18')
  assert.equal(tinySum.ok, true)
  assertApprox(tinySum.value, 3e-18, 1e-30, '1e-18 + 2e-18')
  assert.equal(formatNumber(0), '0')
})

test('R2: syntax, domain, and overflow errors are structured without throwing or NaN', () => {
  const syntaxCases = ['', '   ', '2 +', '(1 + 2', '1 + 2)', 'x + 1']
  for (const expr of syntaxCases) {
    const res = evaluateText(expr)
    assert.equal(res.ok, false, `Expected SYNTAX_ERROR for "${expr}"`)
    assert.equal(res.error.code, 'SYNTAX_ERROR', `Wrong error code for "${expr}": ${res.error.code}`)
    assert.ok(res.error.message.length > 0)
  }

  const domainCases = [
    ['1/0', 'deg'],
    ['1/(2-2)', 'deg'],
    ['sqrt(-1)', 'deg'],
    ['nroot(2, -9)', 'deg'],
    ['nroot(4, -16)', 'deg'],
    ['nroot(0, 8)', 'deg'],
    ['0^0', 'deg'],
    ['0^-2', 'deg'],
    ['(-2)^0.5', 'deg'],
    ['log(0)', 'deg'],
    ['log(-5)', 'deg'],
    ['ln(0)', 'deg'],
    ['logbase(1, 10)', 'deg'],
    ['logbase(-2, 8)', 'deg'],
    ['logbase(2, -8)', 'deg'],
    ['tan(90)', 'deg'],
    ['tan(pi/2)', 'rad'],
    ['asin(1.5)', 'deg'],
    ['acos(-1.2)', 'deg'],
    ['(-1)!', 'deg'],
    ['1.5!', 'deg'],
  ]

  for (const [expr, angleUnit] of domainCases) {
    const res = evaluateText(expr, { angleUnit })
    assert.equal(res.ok, false, `Expected DOMAIN_ERROR for "${expr}"`)
    assert.equal(res.error.code, 'DOMAIN_ERROR', `Wrong error code for "${expr}": ${res.error.code}`)
    assert.ok(res.error.message.length > 0)
  }

  for (const overflowExpr of ['171!', '10^400']) {
    const res = evaluateText(overflowExpr)
    assert.equal(res.ok, false, `Expected OVERFLOW_ERROR for "${overflowExpr}"`)
    assert.equal(res.error.code, 'OVERFLOW_ERROR', `Wrong code for "${overflowExpr}"`)
  }
})

test('R2: direct evaluateExpr on AST nodes including coalesced nums and empty slots', () => {
  const ast = [
    { kind: 'frac', num: [{ kind: 'num', value: '1' }, { kind: 'num', value: '2' }], den: [{ kind: 'num', value: '4' }] },
    { kind: 'op', value: '+' },
    { kind: 'sqrt', radicand: [{ kind: 'num', value: '9' }] },
    { kind: 'op', value: '+' },
    { kind: 'num', value: '3' },
    { kind: 'sci10', exp: [{ kind: 'num', value: '2' }] },
  ]
  const res = evaluateExpr(ast, { angleUnit: 'deg' })
  assert.equal(res.ok, true)
  assertApprox(res.value, 3 + 3 + 300, 1e-12, 'AST frac+sqrt+sci10')

  const orphanSci10 = evaluateExpr([{ kind: 'sci10', exp: [{ kind: 'num', value: '2' }] }])
  assert.equal(orphanSci10.ok, false)
  assert.equal(orphanSci10.error.code, 'SYNTAX_ERROR')

  const orphanPow = evaluateExpr([{ kind: 'pow', exp: [{ kind: 'num', value: '2' }] }])
  assert.equal(orphanPow.ok, false)
  assert.equal(orphanPow.error.code, 'SYNTAX_ERROR')

  const emptySlot = evaluateExpr([
    { kind: 'frac', num: [{ kind: 'num', value: '1' }], den: [] },
  ])
  assert.equal(emptySlot.ok, false)
  assert.equal(emptySlot.error.code, 'SYNTAX_ERROR')

  // Verify parseTextToExpr produces AST consumable by evaluateExpr
  const parsed = parseTextToExpr('2x^2 + 3')
  const withX = evaluateExpr(parsed, { x: 4 })
  assert.equal(withX.ok, true)
  assertApprox(withX.value, 35, 1e-12, 'parseTextToExpr with x=4')
})

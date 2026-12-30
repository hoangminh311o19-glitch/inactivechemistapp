import test from 'node:test'
import assert from 'node:assert/strict'
import katex from 'katex'
import { loadPureModule, dispatchActions, assertApprox } from './helpers.mjs'

const { evaluateExpr, evaluateText } = await loadPureModule('mathEngine.ts')
const { createEmptyEditor, applyEditorAction, exprToLatex } = await loadPureModule('naturalDisplay.ts')
const { solvePolynomial, solveEquation } = await loadPureModule('solvers.ts')

test('Challenger R2: dividing nonzero IEEE-754 sub-1e-300 numbers does not falsely throw division-by-zero', () => {
  const res = evaluateText('1e-305 / 1e-305')
  assert.equal(res.ok, true, `Expected 1e-305 / 1e-305 to succeed, got ${res.ok ? '' : res.error.message}`)
  assertApprox(res.value, 1, 1e-12, '1e-305 / 1e-305')
})

test('Challenger R1: consecutive power/square/reciprocal actions produce valid KaTeX LaTeX without Double superscript', () => {
  const sqSq = dispatchActions(applyEditorAction, createEmptyEditor(), [
    { type: 'insert_char', char: '2' },
    { type: 'insert_square' },
    { type: 'insert_square' },
  ])
  const texSqSq = exprToLatex(sqSq.seq)
  assert.doesNotThrow(
    () => katex.renderToString(texSqSq, { throwOnError: true }),
    `KaTeX rejected LaTeX "${texSqSq}"`,
  )

  const sqRecip = dispatchActions(applyEditorAction, createEmptyEditor(), [
    { type: 'insert_char', char: '3' },
    { type: 'insert_square' },
    { type: 'insert_reciprocal' },
  ])
  const texSqRecip = exprToLatex(sqRecip.seq)
  assert.doesNotThrow(
    () => katex.renderToString(texSqRecip, { throwOnError: true }),
    `KaTeX rejected LaTeX "${texSqRecip}"`,
  )
  const ev = evaluateExpr(sqRecip.seq)
  assert.equal(ev.ok, true)
  assertApprox(ev.value, 1 / 9, 1e-12, '(3^2)^(-1)')
})

test('Challenger R3: solvePolynomial preserves close distinct cubic roots without collapsing into a multiple root', () => {
  // (x - 2)(x - 2.001)(x - 2.002) = x^3 - 6.003x^2 + 12.012002x - 8.012004
  const res = solvePolynomial([1, -6.003, 12.012002, -8.012004])
  assert.equal(res.status, 'roots')
  assert.equal(res.roots.length, 3, `Expected 3 distinct roots, got ${JSON.stringify(res.roots)}`)
  assertApprox(res.roots[0].value, 2, 1e-5, 'root[0]')
  assertApprox(res.roots[1].value, 2.001, 1e-5, 'root[1]')
  assertApprox(res.roots[2].value, 2.002, 1e-5, 'root[2]')
})

test('Challenger R3: solveEquation rejects asymptotic tails and IEEE-754 underflow false roots', () => {
  const unsolvableAsymptotes = [
    ['1/x', '0', 1],
    ['1/(x-2)', '0', 1],
    ['1/x^2', '0', 1],
    ['1/(x^2+1)', '0', 1],
    ['e^(-x)', '0', 0],
    ['e^(-x)', '0', 100],
    ['atan(x)', 'pi/2', 1],
  ]

  for (const [lhs, rhs, guess] of unsolvableAsymptotes) {
    const res = solveEquation(lhs, rhs, guess, 'rad')
    assert.equal(
      res.status,
      'no_solution',
      `Expected no_solution for asymptotic equation ${lhs} = ${rhs} (guess=${guess}), got ${JSON.stringify(res)}`,
    )
  }
})

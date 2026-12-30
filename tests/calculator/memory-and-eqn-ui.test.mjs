import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import ReactDOMServer from 'react-dom/server'
import katex from 'katex'
import { loadPureModule, loadUiModule, dispatchActions, assertApprox } from './helpers.mjs'

const { evaluateText, evaluateExpr, isMemoryVar } = await loadPureModule('mathEngine.ts')
const { createEmptyEditor, applyEditorAction, exprToLatex, exprToPlainText } = await loadPureModule('naturalDisplay.ts')
const { solveEquation } = await loadPureModule('solvers.ts')
const { sampleFunction, evaluateTracePoint, DEFAULT_GRAPH_VIEWPORT } = await loadPureModule('graphMath.ts')

test('Memory vars: mathEngine evaluates A–F, M with implicit multiplication while preserving e and scientific notation', () => {
  for (const v of ['A', 'B', 'C', 'D', 'E', 'F', 'M']) {
    assert.equal(isMemoryVar(v), true)
  }
  assert.equal(isMemoryVar('e'), false)
  assert.equal(isMemoryVar('x'), false)

  const vars = { A: 2, B: 3, C: -4, D: 5, E: 10, F: 0.5, M: 7 }
  const cases = [
    ['A + B', 5],
    ['2A', 4],
    ['AB', 6],
    ['A(B + 1)', 8],
    ['2^A', 4],
    ['E + F + M', 17.5],
    ['C^2', 16],
    ['e', Math.E],
    ['1e-5', 1e-5],
    ['1E-5', 1e-5],
    ['E * 1E-2', 0.1],
  ]

  for (const [expr, expected] of cases) {
    const res = evaluateText(expr, { vars, angleUnit: 'deg' })
    assert.equal(res.ok, true, `Expected "${expr}" to succeed, got ${res.ok ? '' : res.error.message}`)
    assertApprox(res.value, expected, 1e-12, expr)
  }

  // Unset variable defaults to 0
  const unset = evaluateText('A + 5', { vars: {} })
  assert.equal(unset.ok, true)
  assertApprox(unset.value, 5, 1e-12, 'unset A defaults to 0')

  // Unbound lowercase x still throws SYNTAX_ERROR
  const unboundX = evaluateText('x + 1', { vars })
  assert.equal(unboundX.ok, false)
  assert.equal(unboundX.error.code, 'SYNTAX_ERROR')
})

test('Memory vars: naturalDisplay insert_var, exprToLatex (KaTeX valid), exprToPlainText, and frac wrapping', () => {
  const ed = dispatchActions(applyEditorAction, createEmptyEditor(), [
    { type: 'insert_var', name: 'A' },
    { type: 'insert_frac' },
    { type: 'insert_var', name: 'B' },
    { type: 'move_right' },
    { type: 'insert_op', op: '+' },
    { type: 'insert_var', name: 'M' },
  ])

  const tex = exprToLatex(ed.seq)
  assert.match(tex, /\\frac\{A\}\{B\}\+M/)
  assert.doesNotThrow(() => katex.renderToString(tex, { throwOnError: true }))
  assert.equal(exprToPlainText(ed.seq), '((A)/(B))+M')

  const ev = evaluateExpr(ed.seq, { vars: { A: 9, B: 3, M: 4 } })
  assert.equal(ev.ok, true)
  assertApprox(ev.value, 7, 1e-12, 'A/B + M')
})

test('Memory vars: solveEquation and graphMath accept vars context', () => {
  const solveRes = solveEquation('A*x - B', '0', 0, 'rad', { vars: { A: 2, B: 10 } })
  assert.equal(solveRes.status, 'solved')
  assertApprox(solveRes.root, 5, 1e-6, 'A*x - B = 0')

  const series = sampleFunction('A*x + B', DEFAULT_GRAPH_VIEWPORT, 21, 'rad', { vars: { A: 3, B: -1 } })
  for (const pt of series.samples) {
    assert.notEqual(pt.y, null)
    assertApprox(pt.y, 3 * pt.x - 1, 1e-11, `A*x + B at x=${pt.x}`)
  }
  assertApprox(evaluateTracePoint('A*x + B', 4, 'rad', { vars: { A: 3, B: -1 } }), 11, 1e-12)
})

test('calculatorState: COMP STO/recall, Natural Display Equation/System/SOLVE flows, and resetMemory', async () => {
  const stMod = await loadUiModule('components/widgets/calculator/calculatorState.ts')
  stMod.resetMemory()
  stMod.setCalculatorMode('comp')
  stMod.dispatchActiveEditor({ type: 'clear' })

  // 1. COMP: 3 + 4 = 7 -> STO A -> compute 2A + 1 = 15
  stMod.dispatchActiveEditor({ type: 'insert_char', char: '3' })
  stMod.dispatchActiveEditor({ type: 'insert_op', op: '+' })
  stMod.dispatchActiveEditor({ type: 'insert_char', char: '4' })
  stMod.toggleStoPending()
  assert.equal(stMod.getCalculatorState().stoPending, true)
  assert.equal(stMod.handleActiveAlphaKey('a'), true)
  assert.equal(stMod.getCalculatorState().stoPending, false)
  assertApprox(stMod.getCalculatorState().memory.A, 7, 1e-12, 'STO A = 7')
  assert.equal(stMod.getCalculatorState().assignedVars.A, true)

  stMod.dispatchActiveEditor({ type: 'clear' })
  stMod.dispatchActiveEditor({ type: 'insert_char', char: '2' })
  assert.equal(stMod.handleActiveAlphaKey('A'), true)
  stMod.dispatchActiveEditor({ type: 'insert_op', op: '+' })
  stMod.dispatchActiveEditor({ type: 'insert_char', char: '1' })
  const evA = stMod.evaluateCurrent()
  assert.equal(evA.ok, true)
  assertApprox(evA.value, 15, 1e-12, '2A + 1 = 15')

  // 2. Polynomial Natural Display: (1/2)x^2 + (-3/2)x + 1 = 0 -> roots 1, 2 -> store to B, C
  stMod.setCalculatorMode('eqn_poly')
  stMod.setEqnSubTab('poly')
  stMod.setPolyDegree(2)
  stMod.setActiveEqnField({ tab: 'poly', index: 0 }, true)
  // Fresh focus replaces default '1' with '1/2'
  stMod.dispatchActiveEditor({ type: 'insert_char', char: '1' })
  stMod.dispatchActiveEditor({ type: 'insert_frac' })
  stMod.dispatchActiveEditor({ type: 'insert_char', char: '2' })
  stMod.submitActiveEqnField() // advances to index 1 with fresh focus
  assert.deepEqual(stMod.getCalculatorState().activeEqnField, { tab: 'poly', index: 1 })
  stMod.dispatchActiveEditor({ type: 'insert_op', op: '-' })
  stMod.dispatchActiveEditor({ type: 'insert_char', char: '3' })
  stMod.dispatchActiveEditor({ type: 'insert_frac' })
  stMod.dispatchActiveEditor({ type: 'insert_char', char: '2' })
  stMod.moveEqnField(1) // advances to index 2 with fresh focus
  stMod.dispatchActiveEditor({ type: 'insert_char', char: '1' })
  stMod.submitActiveEqnField() // last field triggers solveCurrentPoly()

  const polyRes = stMod.getCalculatorState().polyResult
  assert.ok(polyRes && polyRes.status === 'roots')
  assert.equal(polyRes.roots.length, 2)
  assertApprox(polyRes.roots[0].value, 1, 1e-6, 'poly root 1')
  assertApprox(polyRes.roots[1].value, 2, 1e-6, 'poly root 2')

  stMod.storeManyToVars(
    [
      { variable: 'B', value: polyRes.roots[0].value },
      { variable: 'C', value: polyRes.roots[1].value },
    ],
    'nghiệm',
  )
  assertApprox(stMod.getCalculatorState().memory.B, 1, 1e-6, 'B = 1')
  assertApprox(stMod.getCalculatorState().memory.C, 2, 1e-6, 'C = 2')

  // 3. Linear System Natural Display using stored variable A=7: Ax + y = 8, x - y = 0 -> x=1, y=1
  stMod.setEqnSubTab('sys')
  stMod.setSysSize(2)
  stMod.setActiveEqnField({ tab: 'sys', row: 0, col: 0 }, true)
  stMod.dispatchActiveEditor({ type: 'insert_var', name: 'A' })
  stMod.setActiveEqnField({ tab: 'sys', row: 0, col: 1 }, true)
  stMod.dispatchActiveEditor({ type: 'insert_char', char: '1' })
  stMod.setActiveEqnField({ tab: 'sys', row: 0, col: 2 }, true)
  stMod.dispatchActiveEditor({ type: 'insert_char', char: '8' })
  stMod.setActiveEqnField({ tab: 'sys', row: 1, col: 0 }, true)
  stMod.dispatchActiveEditor({ type: 'insert_char', char: '1' })
  stMod.setActiveEqnField({ tab: 'sys', row: 1, col: 1 }, true)
  stMod.dispatchActiveEditor({ type: 'insert_op', op: '-' })
  stMod.dispatchActiveEditor({ type: 'insert_char', char: '1' })
  stMod.setActiveEqnField({ tab: 'sys', row: 1, col: 2 }, true)
  stMod.dispatchActiveEditor({ type: 'insert_char', char: '0' })
  stMod.solveCurrentSystem()

  const sysRes = stMod.getCalculatorState().sysResult
  assert.ok(sysRes && sysRes.status === 'unique')
  assertApprox(sysRes.solution[0], 1, 1e-6, 'sys x = 1')
  assertApprox(sysRes.solution[1], 1, 1e-6, 'sys y = 1')

  stMod.storeManyToVars(
    [
      { variable: 'C', value: sysRes.solution[0] },
      { variable: 'D', value: sysRes.solution[1] },
    ],
    'nghiệm',
  )
  assertApprox(stMod.getCalculatorState().memory.C, 1, 1e-6, 'C = 1')
  assertApprox(stMod.getCalculatorState().memory.D, 1, 1e-6, 'D = 1')

  // 4. SOLVE Natural Display using stored variable A=7: A*x = 14 -> x = 2
  stMod.setEqnSubTab('solve')
  stMod.setActiveEqnField({ tab: 'solve', field: 'lhs' }, false)
  stMod.dispatchActiveEditor({ type: 'clear' })
  stMod.dispatchActiveEditor({ type: 'insert_var', name: 'A' })
  stMod.dispatchActiveEditor({ type: 'insert_op', op: '*' })
  stMod.dispatchActiveEditor({ type: 'insert_const', value: 'x' })
  stMod.setActiveEqnField({ tab: 'solve', field: 'rhs' }, false)
  stMod.dispatchActiveEditor({ type: 'clear' })
  stMod.dispatchActiveEditor({ type: 'insert_char', char: '1' })
  stMod.dispatchActiveEditor({ type: 'insert_char', char: '4' })
  stMod.solveCurrentGeneral()

  const solveRes = stMod.getCalculatorState().solveResult
  assert.ok(solveRes && solveRes.status === 'solved')
  assertApprox(solveRes.root, 2, 1e-6, 'SOLVE A*x = 14 -> x = 2')

  // 5. resetMemory clears all variables back to 0
  stMod.resetMemory()
  assertApprox(stMod.getCalculatorState().memory.A, 0, 1e-12, 'reset A')
  assert.equal(Object.keys(stMod.getCalculatorState().assignedVars).length, 0)
  stMod.setCalculatorMode('comp')
})

test('SSR: CasioCalculatorModal renders STO, memory vars A–M, and Natural Display keypad in all modes', async () => {
  const modalMod = await loadUiModule('components/widgets/calculator/CasioCalculatorModal.tsx')
  const stMod = await loadUiModule('components/widgets/calculator/calculatorState.ts')
  const CasioCalculatorModal = modalMod.default

  const modes = [
    () => stMod.setCalculatorMode('comp'),
    () => {
      stMod.setCalculatorMode('eqn_poly')
      stMod.setEqnSubTab('poly')
    },
    () => {
      stMod.setCalculatorMode('eqn_poly')
      stMod.setEqnSubTab('solve')
    },
    () => {
      stMod.setCalculatorMode('eqn_sys')
      stMod.setEqnSubTab('sys')
    },
    () => stMod.setCalculatorMode('graph'),
  ]

  for (let i = 0; i < modes.length; i++) {
    modes[i]()
    const html = ReactDOMServer.renderToStaticMarkup(React.createElement(CasioCalculatorModal))
    assert.match(html, /STO/, `Mode index ${i} should render STO button`)
    assert.match(html, />M</, `Mode index ${i} should render memory variable M`)
    if (i >= 1 && i <= 3) {
      // Equation / SOLVE / System modes must embed CASIO natural display keypad
      assert.match(html, /□\/□/, `Equation mode index ${i} should render fraction key`)
      assert.match(html, /√□/, `Equation mode index ${i} should render sqrt key`)
      assert.match(html, />sin</, `Equation mode index ${i} should render sin key`)
    }
  }

  stMod.setCalculatorMode('comp')
})

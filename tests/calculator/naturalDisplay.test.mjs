import test from 'node:test'
import assert from 'node:assert/strict'
import { loadPureModule, dispatchActions, assertCursorValid, assertApprox } from './helpers.mjs'

const {
  createEmptyEditor,
  applyEditorAction,
  exprToLatex,
  exprToPlainText,
  classifyKeyboardBuffer,
} = await loadPureModule('naturalDisplay.ts')
const { evaluateExpr } = await loadPureModule('mathEngine.ts')

test('R1: single-char num nodes coalesce in LaTeX, plainText, and mathEngine evaluation', () => {
  const state = dispatchActions(applyEditorAction, createEmptyEditor(), [
    { type: 'insert_char', char: '1' },
    { type: 'insert_char', char: '2' },
    { type: 'insert_char', char: '.' },
    { type: 'insert_char', char: '5' },
  ])

  assert.equal(state.seq.length, 4)
  for (const n of state.seq) {
    assert.equal(n.kind, 'num')
    assert.equal(n.value.length, 1)
  }
  assert.equal(exprToPlainText(state.seq), '12.5')
  const ev = evaluateExpr(state.seq)
  assert.equal(ev.ok, true)
  assertApprox(ev.value, 12.5, 1e-12)
})

test('R1: insert_frac wraps preceding term or parenthesized group and enters denominator', () => {
  // 3 -> insert_frac -> 4  ==> 3/4
  const fracState = dispatchActions(applyEditorAction, createEmptyEditor(), [
    { type: 'insert_char', char: '3' },
    { type: 'insert_frac' },
    { type: 'insert_char', char: '4' },
  ])
  const tex = exprToLatex(fracState.seq)
  assert.match(tex, /\\frac\{3\}\{4\}/)
  const ev = evaluateExpr(fracState.seq)
  assert.equal(ev.ok, true)
  assertApprox(ev.value, 0.75, 1e-12)
  assert.deepEqual(ev.exact, { n: 3n, d: 4n })

  // (1+2) -> insert_frac -> 3 ==> (1+2)/3 = 1
  const parenFrac = dispatchActions(applyEditorAction, createEmptyEditor(), [
    { type: 'insert_paren', open: '(' },
    { type: 'insert_char', char: '1' },
    { type: 'insert_op', op: '+' },
    { type: 'insert_char', char: '2' },
    { type: 'insert_paren', open: ')' },
    { type: 'insert_frac' },
    { type: 'insert_char', char: '3' },
  ])
  const evParen = evaluateExpr(parenFrac.seq)
  assert.equal(evParen.ok, true)
  assertApprox(evParen.value, 1, 1e-12)
})

test('R1: justOpenedFunc consumes one redundant "(" and smart ")" exits func.arg to produce sin(30)+1', () => {
  const actions = [
    { type: 'insert_func', name: 'sin' },
    { type: 'insert_paren', open: '(' }, // redundant '(' immediately after insert_func
    { type: 'insert_char', char: '3' },
    { type: 'insert_char', char: '0' },
    { type: 'insert_paren', open: ')' }, // exits sin.arg back to parent sequence
    { type: 'insert_op', op: '+' },
    { type: 'insert_char', char: '1' },
  ]
  const state = dispatchActions(applyEditorAction, createEmptyEditor(), actions)
  assert.equal(state.cursor.segments.length, 0)
  assert.equal(exprToPlainText(state.seq), 'sin(30)+1')
  const tex = exprToLatex(state.seq)
  assert.match(tex, /\\sin/)
  assert.ok(!tex.includes('(('), `Should not double-wrap parens: ${tex}`)
  const ev = evaluateExpr(state.seq, { angleUnit: 'deg' })
  assert.equal(ev.ok, true)
  assertApprox(ev.value, 1.5, 1e-12)

  // Explicit inner parentheses inside function: sin((1+2)*3) = sin(9)
  const nestedParen = dispatchActions(applyEditorAction, createEmptyEditor(), [
    { type: 'insert_func', name: 'sin' },
    { type: 'insert_paren', open: '(' }, // consumed by justOpenedFunc
    { type: 'insert_paren', open: '(' }, // explicit inner '('
    { type: 'insert_char', char: '1' },
    { type: 'insert_op', op: '+' },
    { type: 'insert_char', char: '2' },
    { type: 'insert_paren', open: ')' }, // closes inner '('
    { type: 'insert_op', op: '*' },
    { type: 'insert_char', char: '3' },
    { type: 'insert_paren', open: ')' }, // exits sin.arg
  ])
  const evNested = evaluateExpr(nestedParen.seq, { angleUnit: 'deg' })
  assert.equal(evNested.ok, true)
  assertApprox(evNested.value, Math.sin((9 * Math.PI) / 180), 1e-12)
})

test('R1: slot navigation (left/right/up/down), backspace unwrapping, and templates', () => {
  // Build nroot(3, 8) + logbase(2, 8) + x^2 + sqrt(4)
  let state = createEmptyEditor()
  state = dispatchActions(applyEditorAction, state, [
    { type: 'insert_nroot' },
    { type: 'insert_char', char: '3' },
    { type: 'move_down' }, // index -> radicand
    { type: 'insert_char', char: '8' },
    { type: 'move_right' }, // exit nroot
    { type: 'insert_op', op: '+' },
    { type: 'insert_logbase' },
    { type: 'insert_char', char: '2' },
    { type: 'move_right' }, // base -> arg
    { type: 'insert_char', char: '8' },
    { type: 'move_up' }, // back to base and verify cursor valid
    { type: 'move_down' },
    { type: 'move_right' }, // exit logbase
  ])
  const tex = exprToLatex(state.seq, state.cursor, { showCursor: true })
  assert.match(tex, /\\sqrt\[3\]\{8\}/)
  assert.match(tex, /\\log_\{2\}/)

  const ev = evaluateExpr(state.seq)
  assert.equal(ev.ok, true)
  assertApprox(ev.value, 2 + 3, 1e-12)

  // Backspace in empty frac.den unwraps frac back into num in parent
  const unwrapped = dispatchActions(applyEditorAction, createEmptyEditor(), [
    { type: 'insert_char', char: '5' },
    { type: 'insert_frac' }, // puts 5 in num, cursor at den[0]
    { type: 'backspace' }, // unwraps frac back to 5
  ])
  assert.equal(unwrapped.cursor.segments.length, 0)
  assert.equal(exprToPlainText(unwrapped.seq), '5')

  // insert_square, insert_reciprocal, insert_sci10, insert_postfix
  const sci = dispatchActions(applyEditorAction, createEmptyEditor(), [
    { type: 'insert_char', char: '2' },
    { type: 'insert_square' }, // 2^2 = 4
    { type: 'insert_op', op: '+' },
    { type: 'insert_char', char: '3' },
    { type: 'insert_postfix', value: '!' }, // 3! = 6
  ])
  const evSci = evaluateExpr(sci.seq)
  assert.equal(evSci.ok, true)
  assertApprox(evSci.value, 10, 1e-12)

  const recip = dispatchActions(applyEditorAction, createEmptyEditor(), [
    { type: 'insert_char', char: '4' },
    { type: 'insert_reciprocal' },
  ])
  const evRecip = evaluateExpr(recip.seq)
  assert.equal(evRecip.ok, true)
  assertApprox(evRecip.value, 0.25, 1e-12)
})

test('R1: keyboard buffer classification and mouse-keyboard parity', () => {
  const prefixes = ['s', 'si', 'a', 'as', 'sqr', 'l', 'lo', 'p']
  for (const p of prefixes) {
    const res = classifyKeyboardBuffer(p)
    assert.equal(res.keepPrefix, true, `Expected keepPrefix=true for "${p}"`)
  }

  const commands = [
    ['sin', { type: 'insert_func', name: 'sin' }],
    ['cos', { type: 'insert_func', name: 'cos' }],
    ['tan', { type: 'insert_func', name: 'tan' }],
    ['asin', { type: 'insert_func', name: 'asin' }],
    ['acos', { type: 'insert_func', name: 'acos' }],
    ['atan', { type: 'insert_func', name: 'atan' }],
    ['sqrt', { type: 'insert_sqrt' }],
    ['ln', { type: 'insert_func', name: 'ln' }],
    ['log', { type: 'insert_func', name: 'log' }],
    ['abs', { type: 'insert_func', name: 'abs' }],
    ['pi', { type: 'insert_const', value: 'pi' }],
    ['ans', { type: 'insert_const', value: 'ans' }],
  ]
  for (const [text, expectedAction] of commands) {
    const res = classifyKeyboardBuffer(text)
    assert.deepEqual(res.matchedAction, expectedAction, `Mismatch for buffer "${text}"`)
  }

  // Parity: simulate physical keyboard typing "sqrt(16)+sin(30)" vs mouse keypad clicks
  const mouseActions = [
    { type: 'insert_sqrt' },
    { type: 'insert_char', char: '1' },
    { type: 'insert_char', char: '6' },
    { type: 'move_right' },
    { type: 'insert_op', op: '+' },
    { type: 'insert_func', name: 'sin' },
    { type: 'insert_char', char: '3' },
    { type: 'insert_char', char: '0' },
  ]
  const keyboardActions = [
    classifyKeyboardBuffer('sqrt').matchedAction,
    { type: 'insert_char', char: '1' },
    { type: 'insert_char', char: '6' },
    { type: 'move_right' },
    { type: 'insert_op', op: '+' },
    classifyKeyboardBuffer('sin').matchedAction,
    { type: 'insert_paren', open: '(' }, // user types '(' after 'sin'
    { type: 'insert_char', char: '3' },
    { type: 'insert_char', char: '0' },
    { type: 'insert_paren', open: ')' },
  ]

  const mouseState = dispatchActions(applyEditorAction, createEmptyEditor(), mouseActions)
  const kbState = dispatchActions(applyEditorAction, createEmptyEditor(), keyboardActions)
  assertCursorValid(mouseState)
  assertCursorValid(kbState)
  assert.equal(exprToLatex(mouseState.seq), exprToLatex(kbState.seq))
  assert.equal(evaluateExpr(mouseState.seq, { angleUnit: 'deg' }).value, evaluateExpr(kbState.seq, { angleUnit: 'deg' }).value)
})

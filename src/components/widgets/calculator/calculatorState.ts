import { useSyncExternalStore } from 'react'
import { evaluateExpr, evaluateText, formatNumber, isMemoryVar, parseTextToExpr } from './mathEngine'
import {
  applyEditorAction,
  classifyKeyboardBuffer,
  createEmptyEditor,
  exprToLatex,
  exprToPlainText,
} from './naturalDisplay'
import {
  solveEquation,
  solveLinearSystem,
  solvePolynomial,
  type LinearSystemResult,
  type PolynomialResult,
  type SolveResult,
} from './solvers'
import { DEFAULT_GRAPH_VIEWPORT, evaluateTracePoint, type GraphViewport } from './graphMath'
import type {
  AngleUnit,
  CalculatorMode,
  EditorAction,
  EditorState,
  EqnActiveField,
  EqnSubTab,
  EvalResult,
  ExprSequence,
  MemoryMap,
  MemoryVar,
} from './types'

export interface HistoryEntry {
  id: string
  latex: string
  plainText: string
  resultText: string
  exactLatex?: string
  value: number
  editorState: EditorState
}

export interface CalculatorState {
  mode: CalculatorMode
  eqnSubTab: EqnSubTab
  angleUnit: AngleUnit
  editor: EditorState
  lastResult: EvalResult | null
  ans: number
  showExact: boolean
  history: HistoryEntry[]
  keyboardBuffer: string
  // Memory variables (A–F, M) & STO flow
  memory: MemoryMap
  assignedVars: Partial<Record<MemoryVar, boolean>>
  stoPending: boolean
  stoMessage: string
  // Equation — Polynomial
  polyDegree: 2 | 3 | 4
  polyCoeffs: string[]
  polyEditors: EditorState[]
  polyResult: PolynomialResult | null
  polyError: string
  // Equation — General SOLVE
  solveLhs: string
  solveRhs: string
  solveGuess: string
  solveLhsEditor: EditorState
  solveRhsEditor: EditorState
  solveGuessEditor: EditorState
  solveResult: SolveResult | null
  // Equation — Linear System
  sysSize: 2 | 3 | 4
  sysMatrix: string[][]
  sysB: string[]
  sysMatrixEditors: EditorState[][]
  sysBEditors: EditorState[]
  sysResult: LinearSystemResult | null
  sysError: string
  // Active Natural Display field inside EquationView
  activeEqnField: EqnActiveField
  eqnCellFreshFocus: boolean
  // Graph 2D
  graphExpr: string
  graphAppliedExpr: string
  graphViewport: GraphViewport
  traceEnabled: boolean
  traceX: number
  // Floating window offset
  modalOffset: { x: number; y: number }
}

function createInitialMemory(): MemoryMap {
  return { A: 0, B: 0, C: 0, D: 0, E: 0, F: 0, M: 0 }
}

function editorFromText(raw: string): EditorState {
  const trimmed = raw.trim()
  if (!trimmed) return createEmptyEditor()
  try {
    const seq = parseTextToExpr(trimmed)
    return applyEditorAction(createEmptyEditor(), { type: 'set_seq', seq })
  } catch {
    return createEmptyEditor()
  }
}

function isSingleZeroSeq(seq: ExprSequence): boolean {
  return seq.length === 1 && seq[0].kind === 'num' && seq[0].value === '0'
}

function seqContainsX(seq: ExprSequence): boolean {
  for (const node of seq) {
    if (node.kind === 'const' && node.value === 'x') return true
    if (node.kind === 'func' && seqContainsX(node.arg)) return true
    if (node.kind === 'frac' && (seqContainsX(node.num) || seqContainsX(node.den))) return true
    if (node.kind === 'sqrt' && seqContainsX(node.radicand)) return true
    if (node.kind === 'nroot' && (seqContainsX(node.index) || seqContainsX(node.radicand))) return true
    if (node.kind === 'pow' && seqContainsX(node.exp)) return true
    if (node.kind === 'logbase' && (seqContainsX(node.base) || seqContainsX(node.arg))) return true
    if (node.kind === 'sci10' && seqContainsX(node.exp)) return true
  }
  return false
}

function shouldReplaceOnFreshFocus(
  field: EqnActiveField,
  current: EditorState,
  action: EditorAction,
): boolean {
  const isFreshStartAction =
    (action.type === 'insert_char' && action.char !== '.') ||
    action.type === 'insert_const' ||
    action.type === 'insert_var' ||
    action.type === 'insert_func' ||
    action.type === 'insert_sqrt' ||
    action.type === 'insert_nroot' ||
    action.type === 'insert_logbase' ||
    (action.type === 'insert_paren' && action.open === '(') ||
    (action.type === 'insert_op' && (action.op === '-' || action.op === '+'))

  if (action.type === 'insert_frac') {
    return isSingleZeroSeq(current.seq)
  }
  if (!isFreshStartAction) return false

  if (field.tab === 'poly' || field.tab === 'sys') return true
  if (field.tab === 'solve') {
    if (field.field === 'guess') return true
    if (field.field === 'rhs' && isSingleZeroSeq(current.seq)) return true
  }
  return false
}

function defaultFieldForSubTab(subTab: EqnSubTab): EqnActiveField {
  if (subTab === 'solve') return { tab: 'solve', field: 'lhs' }
  if (subTab === 'sys') return { tab: 'sys', row: 0, col: 0 }
  return { tab: 'poly', index: 0 }
}

function clampFieldToState(field: EqnActiveField, polyDegree: 2 | 3 | 4, sysSize: 2 | 3 | 4): EqnActiveField {
  if (field.tab === 'poly') {
    return { tab: 'poly', index: Math.max(0, Math.min(polyDegree, field.index)) }
  }
  if (field.tab === 'sys') {
    return {
      tab: 'sys',
      row: Math.max(0, Math.min(sysSize - 1, field.row)),
      col: Math.max(0, Math.min(sysSize, field.col)),
    }
  }
  return field
}

function createInitialState(): CalculatorState {
  const polyCoeffs = ['1', '-5', '6', '0', '0']
  const solveLhs = 'x^2 - 4'
  const solveRhs = '0'
  const solveGuess = '1'
  const sysMatrix = [
    ['2', '1', '0', '0'],
    ['1', '-1', '0', '0'],
    ['0', '0', '1', '0'],
    ['0', '0', '0', '1'],
  ]
  const sysB = ['5', '1', '0', '0']

  return {
    mode: 'comp',
    eqnSubTab: 'poly',
    angleUnit: 'deg',
    editor: createEmptyEditor(),
    lastResult: null,
    ans: 0,
    showExact: true,
    history: [],
    keyboardBuffer: '',
    memory: createInitialMemory(),
    assignedVars: {},
    stoPending: false,
    stoMessage: '',
    polyDegree: 2,
    polyCoeffs,
    polyEditors: polyCoeffs.map(editorFromText),
    polyResult: null,
    polyError: '',
    solveLhs,
    solveRhs,
    solveGuess,
    solveLhsEditor: editorFromText(solveLhs),
    solveRhsEditor: editorFromText(solveRhs),
    solveGuessEditor: editorFromText(solveGuess),
    solveResult: null,
    sysSize: 2,
    sysMatrix,
    sysB,
    sysMatrixEditors: sysMatrix.map((row) => row.map(editorFromText)),
    sysBEditors: sysB.map(editorFromText),
    sysResult: null,
    sysError: '',
    activeEqnField: { tab: 'poly', index: 0 },
    eqnCellFreshFocus: true,
    graphExpr: 'x^2 - 4',
    graphAppliedExpr: 'x^2 - 4',
    graphViewport: { ...DEFAULT_GRAPH_VIEWPORT },
    traceEnabled: false,
    traceX: 0,
    modalOffset: { x: 0, y: 0 },
  }
}

let state: CalculatorState = createInitialState()
const listeners = new Set<() => void>()

function emit(next: CalculatorState) {
  state = next
  listeners.forEach((l) => l())
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function getCalculatorState(): CalculatorState {
  return state
}

export function useCalculatorState(): CalculatorState {
  return useSyncExternalStore(subscribe, getCalculatorState, getCalculatorState)
}

function getEqnEditorForField(s: CalculatorState, field: EqnActiveField): EditorState {
  if (field.tab === 'poly') {
    return s.polyEditors[field.index] ?? createEmptyEditor()
  }
  if (field.tab === 'solve') {
    if (field.field === 'lhs') return s.solveLhsEditor
    if (field.field === 'rhs') return s.solveRhsEditor
    return s.solveGuessEditor
  }
  if (field.col >= s.sysSize) {
    return s.sysBEditors[field.row] ?? createEmptyEditor()
  }
  return s.sysMatrixEditors[field.row]?.[field.col] ?? createEmptyEditor()
}

function withUpdatedEqnEditor(
  s: CalculatorState,
  field: EqnActiveField,
  nextEditor: EditorState,
): CalculatorState {
  const plain = exprToPlainText(nextEditor.seq)
  if (field.tab === 'poly') {
    const polyEditors = [...s.polyEditors]
    polyEditors[field.index] = nextEditor
    const polyCoeffs = [...s.polyCoeffs]
    polyCoeffs[field.index] = plain
    return { ...s, polyEditors, polyCoeffs, polyError: '' }
  }
  if (field.tab === 'solve') {
    if (field.field === 'lhs') {
      return { ...s, solveLhsEditor: nextEditor, solveLhs: plain }
    }
    if (field.field === 'rhs') {
      return { ...s, solveRhsEditor: nextEditor, solveRhs: plain }
    }
    return { ...s, solveGuessEditor: nextEditor, solveGuess: plain }
  }
  if (field.col >= s.sysSize) {
    const sysBEditors = s.sysBEditors.map((ed, ri) => (ri === field.row ? nextEditor : ed))
    const sysB = s.sysB.map((v, ri) => (ri === field.row ? plain : v))
    return { ...s, sysBEditors, sysB, sysError: '' }
  }
  const sysMatrixEditors = s.sysMatrixEditors.map((r, ri) =>
    ri === field.row ? r.map((ed, ci) => (ci === field.col ? nextEditor : ed)) : r,
  )
  const sysMatrix = s.sysMatrix.map((r, ri) =>
    ri === field.row ? r.map((v, ci) => (ci === field.col ? plain : v)) : r,
  )
  return { ...s, sysMatrixEditors, sysMatrix, sysError: '' }
}

export function getActiveEditor(s: CalculatorState = state): EditorState {
  if (s.mode === 'eqn_poly' || s.mode === 'eqn_sys') {
    return getEqnEditorForField(s, s.activeEqnField)
  }
  return s.editor
}

export function setCalculatorMode(mode: CalculatorMode): void {
  const eqnSubTab: EqnSubTab =
    mode === 'eqn_poly'
      ? state.eqnSubTab === 'sys'
        ? 'poly'
        : state.eqnSubTab
      : mode === 'eqn_sys'
        ? 'sys'
        : state.eqnSubTab
  const nextActiveField =
    mode === 'eqn_poly' || mode === 'eqn_sys'
      ? state.activeEqnField.tab === eqnSubTab
        ? clampFieldToState(state.activeEqnField, state.polyDegree, state.sysSize)
        : defaultFieldForSubTab(eqnSubTab)
      : state.activeEqnField
  emit({
    ...state,
    mode,
    eqnSubTab,
    activeEqnField: nextActiveField,
    eqnCellFreshFocus: mode === 'eqn_poly' || mode === 'eqn_sys' ? true : state.eqnCellFreshFocus,
    keyboardBuffer: '',
    stoPending: false,
  })
}

export function setEqnSubTab(eqnSubTab: EqnSubTab): void {
  const mode: CalculatorMode = eqnSubTab === 'sys' ? 'eqn_sys' : 'eqn_poly'
  emit({
    ...state,
    mode,
    eqnSubTab,
    activeEqnField: defaultFieldForSubTab(eqnSubTab),
    eqnCellFreshFocus: true,
    keyboardBuffer: '',
    stoPending: false,
  })
}

export function setActiveEqnField(field: EqnActiveField, freshFocus = true): void {
  const clamped = clampFieldToState(field, state.polyDegree, state.sysSize)
  emit({
    ...state,
    activeEqnField: clamped,
    eqnCellFreshFocus: freshFocus,
    keyboardBuffer: '',
  })
}

export function moveEqnField(delta: 1 | -1): void {
  const sub = state.eqnSubTab
  if (sub === 'poly') {
    const count = state.polyDegree + 1
    const cur = state.activeEqnField.tab === 'poly' ? state.activeEqnField.index : 0
    const nextIdx = (cur + delta + count) % count
    emit({
      ...state,
      activeEqnField: { tab: 'poly', index: nextIdx },
      eqnCellFreshFocus: true,
      keyboardBuffer: '',
    })
    return
  }
  if (sub === 'solve') {
    const order: Array<'lhs' | 'rhs' | 'guess'> = ['lhs', 'rhs', 'guess']
    const cur = state.activeEqnField.tab === 'solve' ? order.indexOf(state.activeEqnField.field) : 0
    const nextField = order[(cur + delta + order.length) % order.length]
    emit({
      ...state,
      activeEqnField: { tab: 'solve', field: nextField },
      eqnCellFreshFocus: true,
      keyboardBuffer: '',
    })
    return
  }
  // Linear system: row-major over [0..n-1] x [0..n] (col === n is RHS b[row])
  const n = state.sysSize
  const cols = n + 1
  const total = n * cols
  const curPos =
    state.activeEqnField.tab === 'sys'
      ? state.activeEqnField.row * cols + state.activeEqnField.col
      : 0
  const nextPos = (curPos + delta + total) % total
  emit({
    ...state,
    activeEqnField: { tab: 'sys', row: Math.floor(nextPos / cols), col: nextPos % cols },
    eqnCellFreshFocus: true,
    keyboardBuffer: '',
  })
}

export function submitActiveEqnField(): void {
  const sub = state.eqnSubTab
  if (sub === 'poly') {
    const cur = state.activeEqnField.tab === 'poly' ? state.activeEqnField.index : 0
    if (cur < state.polyDegree) {
      emit({
        ...state,
        activeEqnField: { tab: 'poly', index: cur + 1 },
        eqnCellFreshFocus: true,
        keyboardBuffer: '',
      })
    } else {
      solveCurrentPoly()
    }
    return
  }
  if (sub === 'solve') {
    const curField = state.activeEqnField.tab === 'solve' ? state.activeEqnField.field : 'lhs'
    if (curField === 'lhs') {
      emit({
        ...state,
        activeEqnField: { tab: 'solve', field: 'rhs' },
        eqnCellFreshFocus: true,
        keyboardBuffer: '',
      })
    } else {
      solveCurrentGeneral()
    }
    return
  }
  // Linear system
  const n = state.sysSize
  const curRow = state.activeEqnField.tab === 'sys' ? state.activeEqnField.row : 0
  const curCol = state.activeEqnField.tab === 'sys' ? state.activeEqnField.col : 0
  if (curRow < n - 1 || curCol < n) {
    moveEqnField(1)
  } else {
    solveCurrentSystem()
  }
}

export function toggleAngleUnit(): void {
  emit({ ...state, angleUnit: state.angleUnit === 'deg' ? 'rad' : 'deg' })
}

export function toggleExactDisplay(): void {
  emit({ ...state, showExact: !state.showExact })
}

export function setModalOffset(modalOffset: { x: number; y: number }): void {
  emit({ ...state, modalOffset })
}

export function dispatchEditor(action: EditorAction): void {
  const nextEditor = applyEditorAction(state.editor, action)
  const shouldClearResult = action.type === 'clear'
  emit({
    ...state,
    editor: nextEditor,
    lastResult: shouldClearResult ? null : state.lastResult,
    keyboardBuffer: '',
    stoMessage: '',
  })
}

export function dispatchActiveEditor(action: EditorAction): void {
  if (state.mode === 'eqn_poly' || state.mode === 'eqn_sys') {
    const field = clampFieldToState(state.activeEqnField, state.polyDegree, state.sysSize)
    const current = getEqnEditorForField(state, field)
    const base =
      state.eqnCellFreshFocus && shouldReplaceOnFreshFocus(field, current, action)
        ? createEmptyEditor()
        : current
    const nextEditor = applyEditorAction(base, action)
    const updated = withUpdatedEqnEditor(state, field, nextEditor)
    emit({
      ...updated,
      activeEqnField: field,
      eqnCellFreshFocus: false,
      keyboardBuffer: '',
      stoMessage: '',
    })
    return
  }
  dispatchEditor(action)
}

export function evaluateCurrent(): EvalResult {
  const res = evaluateExpr(state.editor.seq, {
    angleUnit: state.angleUnit,
    ans: state.ans,
    vars: state.memory,
  })
  if (res.ok) {
    const latex = exprToLatex(state.editor.seq, null, { showCursor: false })
    const plainText = exprToPlainText(state.editor.seq)
    const entry: HistoryEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      latex,
      plainText,
      resultText: res.formatted,
      exactLatex: res.exactLatex,
      value: res.value,
      editorState: {
        seq: state.editor.seq,
        cursor: state.editor.cursor,
      },
    }
    const history = [entry, ...state.history].slice(0, 20)
    emit({
      ...state,
      lastResult: res,
      ans: res.value,
      history,
      keyboardBuffer: '',
      stoPending: false,
    })
  } else {
    emit({
      ...state,
      lastResult: res,
      keyboardBuffer: '',
      stoPending: false,
    })
  }
  return res
}

export function loadHistoryEntry(entry: HistoryEntry): void {
  const nextEditor = applyEditorAction(createEmptyEditor(), {
    type: 'set_seq',
    seq: entry.editorState.seq,
  })
  emit({
    ...state,
    mode: 'comp',
    editor: nextEditor,
    lastResult: {
      ok: true,
      value: entry.value,
      formatted: entry.resultText,
      exactLatex: entry.exactLatex,
    },
    keyboardBuffer: '',
    stoPending: false,
  })
}

export function clearHistory(): void {
  emit({ ...state, history: [] })
}

export function clearKeyboardBuffer(): void {
  if (!state.keyboardBuffer) return
  emit({ ...state, keyboardBuffer: '' })
}

export function handleActiveAlphaKey(ch: string): boolean {
  if (state.stoPending && /^[a-fmA-FM]$/.test(ch)) {
    const target = ch.toUpperCase() as MemoryVar
    storeCurrentToVar(target)
    return true
  }

  // Strict uppercase A..F, M inserts the corresponding memory variable directly
  if (isMemoryVar(ch)) {
    dispatchActiveEditor({ type: 'insert_var', name: ch })
    return true
  }

  const lower = ch.toLowerCase()
  const nextBuf = state.keyboardBuffer + lower
  const res = classifyKeyboardBuffer(nextBuf)

  if (res.matchedAction) {
    dispatchActiveEditor(res.matchedAction)
    return true
  }
  if (res.keepPrefix) {
    emit({ ...state, keyboardBuffer: nextBuf })
    return true
  }

  // Fallback for single-letter constants/variables (e, x) or starting a new command
  if (state.keyboardBuffer) {
    const retry = classifyKeyboardBuffer(lower)
    if (retry.matchedAction) {
      dispatchActiveEditor(retry.matchedAction)
      return true
    }
    if (retry.keepPrefix) {
      emit({ ...state, keyboardBuffer: lower })
      return true
    }
  }

  if (lower === 'e') {
    dispatchActiveEditor({ type: 'insert_const', value: 'e' })
    return true
  }
  if (lower === 'x') {
    dispatchActiveEditor({ type: 'insert_const', value: 'x' })
    return true
  }

  if (state.keyboardBuffer) {
    emit({ ...state, keyboardBuffer: '' })
  }
  return false
}

export function handleAlphaKey(ch: string): boolean {
  return handleActiveAlphaKey(ch)
}

// ---------- Memory Variables (STO / Recall) ----------

export function toggleStoPending(): void {
  emit({
    ...state,
    stoPending: !state.stoPending,
    stoMessage: '',
    keyboardBuffer: '',
  })
}

export function cancelSto(): void {
  if (!state.stoPending) return
  emit({ ...state, stoPending: false })
}

export function clearStoMessage(): void {
  if (!state.stoMessage) return
  emit({ ...state, stoMessage: '' })
}

export function storeValueToVar(variable: MemoryVar, value: number, label?: string): void {
  if (!Number.isFinite(value)) {
    emit({
      ...state,
      stoPending: false,
      stoMessage: 'Không thể lưu giá trị không hợp lệ',
    })
    return
  }
  const clean = Object.is(value, -0) ? 0 : value
  const memory: MemoryMap = { ...state.memory, [variable]: clean }
  const assignedVars = { ...state.assignedVars, [variable]: true }
  const msg = label
    ? `Đã lưu ${label} (${formatNumber(clean)}) → ${variable}`
    : `Đã lưu ${formatNumber(clean)} → ${variable}`
  emit({
    ...state,
    memory,
    assignedVars,
    stoPending: false,
    stoMessage: msg,
    keyboardBuffer: '',
  })
}

export function storeManyToVars(
  entries: Array<{ variable: MemoryVar; value: number }>,
  summaryLabel?: string,
): void {
  const valid = entries.filter((e) => Number.isFinite(e.value))
  if (valid.length === 0) return
  const memory: MemoryMap = { ...state.memory }
  const assignedVars = { ...state.assignedVars }
  for (const { variable, value } of valid) {
    memory[variable] = Object.is(value, -0) ? 0 : value
    assignedVars[variable] = true
  }
  const names = valid.map((e) => e.variable).join(', ')
  const stoMessage = summaryLabel ? `Đã lưu ${summaryLabel} → ${names}` : `Đã lưu nghiệm → ${names}`
  emit({
    ...state,
    memory,
    assignedVars,
    stoPending: false,
    stoMessage,
    keyboardBuffer: '',
  })
}

export function storeCurrentToVar(variable: MemoryVar): EvalResult | null {
  if (state.mode === 'comp') {
    if (state.editor.seq.length > 0) {
      const res = evaluateCurrent()
      if (res.ok) {
        storeValueToVar(variable, res.value)
      } else {
        emit({ ...state, stoPending: false, stoMessage: res.error.message })
      }
      return res
    }
    const fallback = state.lastResult?.ok ? state.lastResult.value : state.ans
    storeValueToVar(variable, fallback)
    return null
  }

  if (state.mode === 'eqn_poly' || state.mode === 'eqn_sys') {
    const activeEd = getEqnEditorForField(state, state.activeEqnField)
    if (activeEd.seq.length > 0 && !seqContainsX(activeEd.seq)) {
      const ev = evaluateExpr(activeEd.seq, {
        angleUnit: state.angleUnit,
        ans: state.ans,
        vars: state.memory,
      })
      if (ev.ok && Number.isFinite(ev.value)) {
        storeValueToVar(variable, ev.value)
        return ev
      }
    }
    if (state.eqnSubTab === 'poly' && state.polyResult?.status === 'roots' && state.polyResult.roots.length > 0) {
      storeValueToVar(variable, state.polyResult.roots[0].value, 'x₁')
      return null
    }
    if (state.eqnSubTab === 'solve' && state.solveResult?.status === 'solved' && state.solveResult.root !== undefined) {
      storeValueToVar(variable, state.solveResult.root, 'x')
      return null
    }
    if (state.eqnSubTab === 'sys' && state.sysResult?.status === 'unique' && state.sysResult.solution?.length) {
      storeValueToVar(variable, state.sysResult.solution[0], 'x')
      return null
    }
    storeValueToVar(variable, state.ans, 'Ans')
    return null
  }

  // Graph mode
  if (state.traceEnabled) {
    const y = evaluateTracePoint(state.graphAppliedExpr, state.traceX, state.angleUnit, {
      vars: state.memory,
      ans: state.ans,
    })
    if (y !== null && Number.isFinite(y)) {
      storeValueToVar(variable, y, 'y')
      return null
    }
  }
  storeValueToVar(variable, state.ans, 'Ans')
  return null
}

export function resetMemory(): void {
  emit({
    ...state,
    memory: createInitialMemory(),
    assignedVars: {},
    stoPending: false,
    stoMessage: 'Đã đặt lại tất cả biến A–M về 0',
  })
}

// ---------- Numeric input helper for Equation/System fields ----------

export function evalCoeffEditor(editor: EditorState, angleUnit: AngleUnit): number | null {
  if (editor.seq.length === 0) return 0
  const evaluated = evaluateExpr(editor.seq, {
    angleUnit,
    ans: state.ans,
    vars: state.memory,
  })
  if (evaluated.ok && Number.isFinite(evaluated.value)) return evaluated.value
  return null
}

function parseCoeffInput(raw: string, angleUnit: AngleUnit): number | null {
  const trimmed = raw.trim()
  if (!trimmed) return 0
  const direct = Number(trimmed)
  if (Number.isFinite(direct)) return direct
  const evaluated = evaluateText(trimmed, {
    angleUnit,
    ans: state.ans,
    vars: state.memory,
  })
  if (evaluated.ok && Number.isFinite(evaluated.value)) return evaluated.value
  return null
}

// ---------- Polynomial Solver State ----------

export function setPolyDegree(polyDegree: 2 | 3 | 4): void {
  const nextField = clampFieldToState(state.activeEqnField, polyDegree, state.sysSize)
  emit({
    ...state,
    polyDegree,
    activeEqnField: nextField,
    polyResult: null,
    polyError: '',
  })
}

export function setPolyCoeff(index: number, value: string): void {
  const next = [...state.polyCoeffs]
  next[index] = value
  const polyEditors = [...state.polyEditors]
  polyEditors[index] = editorFromText(value)
  emit({ ...state, polyCoeffs: next, polyEditors, polyError: '' })
}

export function solveCurrentPoly(): void {
  const count = state.polyDegree + 1
  const coeffs: number[] = []
  for (let i = 0; i < count; i++) {
    const ed = state.polyEditors[i]
    const parsed = ed
      ? evalCoeffEditor(ed, state.angleUnit)
      : parseCoeffInput(state.polyCoeffs[i] ?? '0', state.angleUnit)
    if (parsed === null) {
      emit({
        ...state,
        polyResult: null,
        polyError: `Hệ số thứ ${i + 1} không hợp lệ`,
      })
      return
    }
    coeffs.push(parsed)
  }
  const polyResult = solvePolynomial(coeffs)
  emit({ ...state, polyResult, polyError: '', stoPending: false })
}

// ---------- General SOLVE State ----------

export function setSolveField(field: 'lhs' | 'rhs' | 'guess', value: string): void {
  const ed = editorFromText(value)
  if (field === 'lhs') emit({ ...state, solveLhs: value, solveLhsEditor: ed })
  else if (field === 'rhs') emit({ ...state, solveRhs: value, solveRhsEditor: ed })
  else emit({ ...state, solveGuess: value, solveGuessEditor: ed })
}

export function solveCurrentGeneral(): void {
  const guessParsed = evalCoeffEditor(state.solveGuessEditor, state.angleUnit)
  const initialGuess = guessParsed ?? 0
  const lhsSeq: ExprSequence =
    state.solveLhsEditor.seq.length > 0 ? state.solveLhsEditor.seq : [{ kind: 'num', value: '0' }]
  const rhsSeq: ExprSequence =
    state.solveRhsEditor.seq.length > 0 ? state.solveRhsEditor.seq : [{ kind: 'num', value: '0' }]
  const solveResult = solveEquation(lhsSeq, rhsSeq, initialGuess, state.angleUnit, {
    vars: state.memory,
    ans: state.ans,
  })
  emit({ ...state, solveResult, stoPending: false })
}

// ---------- Linear System State ----------

export function setSysSize(sysSize: 2 | 3 | 4): void {
  const nextField = clampFieldToState(state.activeEqnField, state.polyDegree, sysSize)
  emit({
    ...state,
    sysSize,
    activeEqnField: nextField,
    sysResult: null,
    sysError: '',
  })
}

export function setSysCell(row: number, col: number, value: string): void {
  const next = state.sysMatrix.map((r, ri) =>
    ri === row ? r.map((c, ci) => (ci === col ? value : c)) : r,
  )
  const sysMatrixEditors = state.sysMatrixEditors.map((r, ri) =>
    ri === row ? r.map((ed, ci) => (ci === col ? editorFromText(value) : ed)) : r,
  )
  emit({ ...state, sysMatrix: next, sysMatrixEditors, sysError: '' })
}

export function setSysB(row: number, value: string): void {
  const next = state.sysB.map((v, ri) => (ri === row ? value : v))
  const sysBEditors = state.sysBEditors.map((ed, ri) =>
    ri === row ? editorFromText(value) : ed,
  )
  emit({ ...state, sysB: next, sysBEditors, sysError: '' })
}

export function solveCurrentSystem(): void {
  const n = state.sysSize
  const A: number[][] = []
  const b: number[] = []
  for (let i = 0; i < n; i++) {
    const row: number[] = []
    for (let j = 0; j < n; j++) {
      const ed = state.sysMatrixEditors[i]?.[j]
      const val = ed
        ? evalCoeffEditor(ed, state.angleUnit)
        : parseCoeffInput(state.sysMatrix[i]?.[j] ?? '0', state.angleUnit)
      if (val === null) {
        emit({
          ...state,
          sysResult: null,
          sysError: `Hệ số a[${i + 1},${j + 1}] không hợp lệ`,
        })
        return
      }
      row.push(val)
    }
    const bed = state.sysBEditors[i]
    const bv = bed
      ? evalCoeffEditor(bed, state.angleUnit)
      : parseCoeffInput(state.sysB[i] ?? '0', state.angleUnit)
    if (bv === null) {
      emit({
        ...state,
        sysResult: null,
        sysError: `Giá trị b[${i + 1}] không hợp lệ`,
      })
      return
    }
    A.push(row)
    b.push(bv)
  }

  const sysResult = solveLinearSystem(A, b)
  emit({ ...state, sysResult, sysError: '', stoPending: false })
}

// ---------- Graph 2D State ----------

export function setGraphExpr(graphExpr: string): void {
  emit({ ...state, graphExpr })
}

export function applyGraphExpr(expr?: string): void {
  const nextExpr = (expr ?? state.graphExpr).trim()
  emit({
    ...state,
    graphExpr: nextExpr,
    graphAppliedExpr: nextExpr,
  })
}

export function setGraphViewport(graphViewport: GraphViewport): void {
  emit({ ...state, graphViewport })
}

export function setTraceEnabled(traceEnabled: boolean): void {
  const center = 0.5 * (state.graphViewport.xMin + state.graphViewport.xMax)
  emit({
    ...state,
    traceEnabled,
    traceX: Number.isFinite(state.traceX) ? state.traceX : center,
  })
}

export function setTraceX(traceX: number): void {
  emit({ ...state, traceX })
}

export function formatExactOrDecimal(res: EvalResult | null, showExact: boolean): string {
  if (!res) return ''
  if (!res.ok) return res.error.message
  if (showExact && res.exactLatex) return res.exactLatex
  return formatNumber(res.value)
}

import { useMemo, useState } from 'react'
import katex from 'katex'
import { BookmarkPlus, Play } from 'lucide-react'
import { formatNumber } from './mathEngine'
import { exprToLatex, exprToPlainText } from './naturalDisplay'
import CasioKeypad from './CasioKeypad'
import MemoryBar from './MemoryBar'
import {
  dispatchActiveEditor,
  evalCoeffEditor,
  resetMemory,
  setActiveEqnField,
  setEqnSubTab,
  setPolyDegree,
  setSysSize,
  solveCurrentGeneral,
  solveCurrentPoly,
  solveCurrentSystem,
  storeCurrentToVar,
  storeManyToVars,
  storeValueToVar,
  submitActiveEqnField,
  toggleAngleUnit,
  toggleExactDisplay,
  toggleStoPending,
  useCalculatorState,
} from './calculatorState'
import { MEMORY_VARS, type AngleUnit, type EditorState, type EqnSubTab, type MemoryVar } from './types'

const POLY_LABELS = ['a', 'b', 'c', 'd', 'e']
const SYS_VARS = ['x', 'y', 'z', 't']

function renderEditorHtml(editor: EditorState, showCursor: boolean): string {
  const tex = exprToLatex(editor.seq, showCursor ? editor.cursor : null, { showCursor })
  const finalTex = tex || (showCursor ? '\\color{#B83227}{\\vert}' : '0')
  return katex.renderToString(finalTex, {
    throwOnError: false,
    displayMode: false,
    output: 'html',
  })
}

function isSimpleLiteral(editor: EditorState): boolean {
  if (editor.seq.length === 0) return true
  return editor.seq.every(
    (n, idx) =>
      n.kind === 'num' || (idx === 0 && n.kind === 'op' && (n.value === '-' || n.value === '+')),
  )
}

function formatCoeffPreview(editor: EditorState, angleUnit: AngleUnit): string {
  if (isSimpleLiteral(editor)) return ''
  const val = evalCoeffEditor(editor, angleUnit)
  if (val === null) return '= ?'
  return `= ${formatNumber(val)}`
}

function formatTermLatex(editor: EditorState, power: number, isFirst: boolean, isActive: boolean): string {
  const rawTex = exprToLatex(editor.seq, null, { showCursor: false }) || '0'
  const cTex = isActive ? `\\underline{\\color{#B83227}{${rawTex}}}` : rawTex
  const xPart = power === 0 ? '' : power === 1 ? 'x' : `x^{${power}}`
  const prefix = isFirst ? '' : ' + '
  if (!xPart) return `${prefix}${cTex}`
  if (isSimpleLiteral(editor) && !isActive && editor.seq.length > 0 && editor.seq[0].kind === 'num') {
    return `${prefix}${cTex}${xPart}`
  }
  return `${prefix}\\left(${cTex}\\right)${xPart}`
}

interface ResultStoreControlProps {
  value: number
  label: string
}

function ResultStoreControl({ value, label }: ResultStoreControlProps) {
  const [open, setOpen] = useState(false)

  return (
    <div className="flex flex-wrap items-center justify-end gap-1">
      {open ? (
        <div className="flex items-center gap-0.5 rounded border border-[#3E4A44] bg-[#232B27] p-0.5">
          {MEMORY_VARS.map((v) => (
            <button
              key={v}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                storeValueToVar(v, value, label)
                setOpen(false)
              }}
              title={`Lưu ${label} = ${formatNumber(value)} vào ${v}`}
              className="rounded px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#C8925A] transition hover:bg-[#C8925A] hover:text-[#162019]"
            >
              {v}
            </button>
          ))}
        </div>
      ) : (
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => setOpen(true)}
          title={`Lưu ${label} vào biến A–M`}
          className="flex items-center gap-0.5 rounded border border-[#3E4A44] bg-[#232B27] px-1.5 py-0.5 text-[10px] font-medium text-[#B9C0BC] transition hover:border-[#C8925A] hover:text-[#C8925A]"
        >
          <BookmarkPlus size={10} /> Lưu
        </button>
      )}
    </div>
  )
}

export default function EquationView() {
  const st = useCalculatorState()
  const preventFocusSteal = (e: React.MouseEvent<HTMLButtonElement>) => e.preventDefault()

  const subTabCls = (t: EqnSubTab) =>
    `flex-1 rounded-md px-2 py-1 text-[11px] font-medium transition ${
      st.eqnSubTab === t
        ? 'bg-[#B83227] text-[#F5F3EE]'
        : 'bg-[#232B27] text-[#B9C0BC] hover:bg-[#36423C] hover:text-[#F5F3EE]'
    }`

  const handlePressVar = (v: MemoryVar) => {
    if (st.stoPending) {
      storeCurrentToVar(v)
    } else {
      dispatchActiveEditor({ type: 'insert_var', name: v })
    }
  }

  const activePolyIdx = st.activeEqnField.tab === 'poly' ? st.activeEqnField.index : 0
  const activePolyEditor = st.polyEditors[activePolyIdx] ?? st.polyEditors[0]
  const activePolyPower = st.polyDegree - activePolyIdx

  const polyPreviewHtml = useMemo(() => {
    const deg = st.polyDegree
    const parts: string[] = []
    for (let i = 0; i <= deg; i++) {
      const ed = st.polyEditors[i]
      if (!ed) continue
      parts.push(formatTermLatex(ed, deg - i, i === 0, st.activeEqnField.tab === 'poly' && st.activeEqnField.index === i))
    }
    const tex = `${parts.join('')} = 0`
    return katex.renderToString(tex, { throwOnError: false, displayMode: false, output: 'html' })
  }, [st.polyDegree, st.polyEditors, st.activeEqnField])

  const activeSysRow = st.activeEqnField.tab === 'sys' ? st.activeEqnField.row : 0
  const activeSysCol = st.activeEqnField.tab === 'sys' ? st.activeEqnField.col : 0
  const activeSysIsB = activeSysCol >= st.sysSize
  const activeSysEditor = activeSysIsB
    ? (st.sysBEditors[activeSysRow] ?? st.sysBEditors[0])
    : (st.sysMatrixEditors[activeSysRow]?.[activeSysCol] ?? st.sysMatrixEditors[0][0])

  const activeSysLabel = activeSysIsB
    ? `b${activeSysRow + 1}`
    : `a${activeSysRow + 1}${activeSysCol + 1} (${SYS_VARS[activeSysCol]})`

  const polyPreviewHint = activePolyEditor ? formatCoeffPreview(activePolyEditor, st.angleUnit) : ''
  const sysPreviewHint = activeSysEditor ? formatCoeffPreview(activeSysEditor, st.angleUnit) : ''

  return (
    <div className="space-y-2">
      {/* Sub-tabs */}
      <div className="flex gap-1 rounded-lg border border-[#3E4A44] bg-[#232B27] p-1">
        <button type="button" onMouseDown={preventFocusSteal} onClick={() => setEqnSubTab('poly')} className={subTabCls('poly')}>
          Đa thức (2–4)
        </button>
        <button type="button" onMouseDown={preventFocusSteal} onClick={() => setEqnSubTab('solve')} className={subTabCls('solve')}>
          SOLVE f(x)=g(x)
        </button>
        <button type="button" onMouseDown={preventFocusSteal} onClick={() => setEqnSubTab('sys')} className={subTabCls('sys')}>
          Hệ PT (2–4 ẩn)
        </button>
      </div>

      {/* Polynomial Tab */}
      {st.eqnSubTab === 'poly' && (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-[#B9C0BC]">Bậc phương trình:</span>
            <div className="flex gap-1">
              {([2, 3, 4] as const).map((deg) => (
                <button
                  key={deg}
                  type="button"
                  onMouseDown={preventFocusSteal}
                  onClick={() => setPolyDegree(deg)}
                  className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold transition ${
                    st.polyDegree === deg
                      ? 'border-[#C8925A] bg-[#C8925A] text-[#162019]'
                      : 'border-[#3E4A44] bg-[#232B27] text-[#F5F3EE] hover:bg-[#36423C]'
                  }`}
                >
                  Bậc {deg}
                </button>
              ))}
            </div>
          </div>

          {/* LCD Natural Display */}
          <div className="space-y-1.5 rounded-lg border-2 border-[#3E4A44] bg-[#E6ECE3] p-2 text-[#162019] shadow-inner">
            <div className="flex items-center justify-between border-b border-[#C7D3C2] pb-1 text-[10px] font-semibold">
              <div className="flex items-center gap-1">
                <span className="rounded bg-[#162019] px-1.5 py-0.5 font-mono text-[#E6ECE3]">
                  {st.angleUnit === 'deg' ? 'D' : 'R'}
                </span>
                <span className="rounded border border-[#9EB09A] px-1.5 py-0.5 text-[#2C3E32]">
                  Math · Đa thức
                </span>
                {st.stoPending && (
                  <span className="rounded bg-[#C8925A] px-1.5 py-0.5 font-mono font-bold text-[#162019]">
                    STO
                  </span>
                )}
                {st.keyboardBuffer && (
                  <span className="rounded bg-[#B83227] px-1.5 py-0.5 font-mono text-[#F5F3EE]">
                    {st.keyboardBuffer}…
                  </span>
                )}
              </div>
              <span className="text-[10px] text-[#4A5950]">Tab / Enter chuyển ô</span>
            </div>

            <div
              className="overflow-x-auto py-0.5 text-center text-sm text-[#162019]"
              dangerouslySetInnerHTML={{ __html: polyPreviewHtml }}
            />

            <div className="grid grid-cols-5 gap-1">
              {Array.from({ length: st.polyDegree + 1 }).map((_, idx) => {
                const power = st.polyDegree - idx
                const isActive = st.activeEqnField.tab === 'poly' && st.activeEqnField.index === idx
                const ed = st.polyEditors[idx]
                const html = ed ? renderEditorHtml(ed, false) : '0'
                return (
                  <button
                    key={idx}
                    type="button"
                    onMouseDown={preventFocusSteal}
                    onClick={() => setActiveEqnField({ tab: 'poly', index: idx }, true)}
                    title={`Chọn hệ số ${POLY_LABELS[idx]} (${power === 0 ? 'tự do' : power === 1 ? 'x' : `x^${power}`})`}
                    className={`flex min-h-[38px] flex-col items-center justify-center rounded border px-1 py-0.5 transition ${
                      isActive
                        ? 'border-[#B83227] bg-[#F5F8F3] ring-1 ring-[#B83227]/40'
                        : 'border-[#B6C5B1] bg-[#DCE5D8] hover:border-[#6F826A]'
                    }`}
                  >
                    <span className="font-mono text-[9px] font-semibold text-[#4A5950]">
                      {POLY_LABELS[idx]} {power === 0 ? '' : power === 1 ? '· x' : `· x${power === 2 ? '²' : power === 3 ? '³' : '⁴'}`}
                    </span>
                    <div
                      className="max-w-full overflow-x-auto text-xs font-medium text-[#162019]"
                      dangerouslySetInnerHTML={{ __html: html }}
                    />
                  </button>
                )
              })}
            </div>

            {/* Active coefficient natural editor line */}
            <div className="flex items-center justify-between gap-2 rounded border border-[#B6C5B1] bg-[#F5F8F3] px-2 py-1">
              <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto text-sm">
                <span className="shrink-0 font-mono text-xs font-bold text-[#B83227]">
                  {POLY_LABELS[activePolyIdx]} ({activePolyPower === 0 ? 'c' : activePolyPower === 1 ? 'x' : `x^${activePolyPower}`}) =
                </span>
                {activePolyEditor && (
                  <div
                    className="whitespace-nowrap text-[#162019]"
                    dangerouslySetInnerHTML={{ __html: renderEditorHtml(activePolyEditor, true) }}
                  />
                )}
              </div>
              {polyPreviewHint && (
                <span className="shrink-0 font-mono text-[11px] font-semibold text-[#4E9A6F]">
                  {polyPreviewHint}
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            onMouseDown={preventFocusSteal}
            onClick={solveCurrentPoly}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#4E9A6F] px-3 py-1.5 text-xs font-semibold text-[#F5F3EE] transition hover:bg-[#3F815B]"
          >
            <Play size={13} /> Giải phương trình bậc {st.polyDegree}
          </button>

          {st.polyError && (
            <div className="rounded-lg border border-[#B83227] bg-[#B83227]/15 px-3 py-1.5 text-xs text-[#F5F3EE]">
              {st.polyError}
            </div>
          )}

          {st.polyResult && (
            <div className="space-y-1.5 rounded-lg border border-[#3E4A44] bg-[#232B27] p-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[#C8925A]">{st.polyResult.message}</span>
                {st.polyResult.status === 'roots' && st.polyResult.roots.length >= 2 && (
                  <button
                    type="button"
                    onMouseDown={preventFocusSteal}
                    onClick={() => {
                      const entries = st.polyResult!.roots
                        .slice(0, MEMORY_VARS.length)
                        .map((r, i) => ({ variable: MEMORY_VARS[i], value: r.value }))
                      storeManyToVars(entries, 'nghiệm')
                    }}
                    className="shrink-0 rounded border border-[#C8925A]/60 bg-[#2D3732] px-1.5 py-0.5 text-[10px] font-medium text-[#C8925A] hover:bg-[#C8925A] hover:text-[#162019]"
                  >
                    Lưu tất cả → {st.polyResult.roots.slice(0, MEMORY_VARS.length).map((_, i) => MEMORY_VARS[i]).join(', ')}
                  </button>
                )}
              </div>
              {st.polyResult.status === 'roots' && (
                <div className="space-y-1 pt-0.5">
                  {st.polyResult.roots.map((r, i) => (
                    <div
                      key={i}
                      className="flex flex-wrap items-center justify-between gap-1.5 rounded bg-[#2D3732] px-2 py-1 font-mono"
                    >
                      <div className="flex items-center gap-1.5">
                        <span>
                          x<sub>{i + 1}</sub> = {formatNumber(r.value)}
                        </span>
                        {r.multiplicity > 1 && (
                          <span className="rounded bg-[#C8925A]/20 px-1.5 py-0.5 text-[10px] text-[#C8925A]">
                            {r.multiplicity === 2 ? 'nghiệm kép' : `nghiệm bội ${r.multiplicity}`}
                          </span>
                        )}
                      </div>
                      <ResultStoreControl value={r.value} label={`x${i + 1}`} />
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* General SOLVE Tab */}
      {st.eqnSubTab === 'solve' && (
        <div className="space-y-2">
          <div className="space-y-1.5 rounded-lg border-2 border-[#3E4A44] bg-[#E6ECE3] p-2 text-[#162019] shadow-inner">
            <div className="flex items-center justify-between border-b border-[#C7D3C2] pb-1 text-[10px] font-semibold">
              <div className="flex items-center gap-1">
                <span className="rounded bg-[#162019] px-1.5 py-0.5 font-mono text-[#E6ECE3]">
                  {st.angleUnit === 'deg' ? 'D' : 'R'}
                </span>
                <span className="rounded border border-[#9EB09A] px-1.5 py-0.5 text-[#2C3E32]">
                  Math · SOLVE
                </span>
                {st.stoPending && (
                  <span className="rounded bg-[#C8925A] px-1.5 py-0.5 font-mono font-bold text-[#162019]">
                    STO
                  </span>
                )}
                {st.keyboardBuffer && (
                  <span className="rounded bg-[#B83227] px-1.5 py-0.5 font-mono text-[#F5F3EE]">
                    {st.keyboardBuffer}…
                  </span>
                )}
              </div>
              <span className="text-[10px] text-[#4A5950]">Nhấp vế trái / phải để nhập</span>
            </div>

            {/* Interactive natural equation f(x) = g(x) */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onMouseDown={preventFocusSteal}
                onClick={() => setActiveEqnField({ tab: 'solve', field: 'lhs' }, false)}
                title="Chỉnh sửa vế trái f(x)"
                className={`flex min-h-[42px] min-w-0 flex-1 items-center justify-center overflow-x-auto rounded border px-2 py-1 text-sm transition ${
                  st.activeEqnField.tab === 'solve' && st.activeEqnField.field === 'lhs'
                    ? 'border-[#B83227] bg-[#F5F8F3] ring-1 ring-[#B83227]/40'
                    : 'border-[#B6C5B1] bg-[#DCE5D8] hover:border-[#6F826A]'
                }`}
              >
                <div
                  className="whitespace-nowrap text-[#162019]"
                  dangerouslySetInnerHTML={{
                    __html: renderEditorHtml(
                      st.solveLhsEditor,
                      st.activeEqnField.tab === 'solve' && st.activeEqnField.field === 'lhs',
                    ),
                  }}
                />
              </button>
              <span className="shrink-0 font-mono text-base font-bold text-[#2C3E32]">=</span>
              <button
                type="button"
                onMouseDown={preventFocusSteal}
                onClick={() => setActiveEqnField({ tab: 'solve', field: 'rhs' }, true)}
                title="Chỉnh sửa vế phải g(x)"
                className={`flex min-h-[42px] min-w-0 flex-1 items-center justify-center overflow-x-auto rounded border px-2 py-1 text-sm transition ${
                  st.activeEqnField.tab === 'solve' && st.activeEqnField.field === 'rhs'
                    ? 'border-[#B83227] bg-[#F5F8F3] ring-1 ring-[#B83227]/40'
                    : 'border-[#B6C5B1] bg-[#DCE5D8] hover:border-[#6F826A]'
                }`}
              >
                <div
                  className="whitespace-nowrap text-[#162019]"
                  dangerouslySetInnerHTML={{
                    __html: renderEditorHtml(
                      st.solveRhsEditor,
                      st.activeEqnField.tab === 'solve' && st.activeEqnField.field === 'rhs',
                    ),
                  }}
                />
              </button>
            </div>

            {/* Guess x0 chip */}
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <button
                type="button"
                onMouseDown={preventFocusSteal}
                onClick={() => setActiveEqnField({ tab: 'solve', field: 'guess' }, true)}
                title="Giá trị dò nghiệm ban đầu x₀"
                className={`flex items-center gap-1.5 rounded border px-2 py-1 text-xs transition ${
                  st.activeEqnField.tab === 'solve' && st.activeEqnField.field === 'guess'
                    ? 'border-[#B83227] bg-[#F5F8F3] ring-1 ring-[#B83227]/40'
                    : 'border-[#B6C5B1] bg-[#DCE5D8] hover:border-[#6F826A]'
                }`}
              >
                <span className="font-mono font-semibold text-[#4A5950]">x₀ =</span>
                <div
                  className="text-xs font-medium text-[#162019]"
                  dangerouslySetInnerHTML={{
                    __html: renderEditorHtml(
                      st.solveGuessEditor,
                      st.activeEqnField.tab === 'solve' && st.activeEqnField.field === 'guess',
                    ),
                  }}
                />
              </button>
              <span className="truncate font-mono text-[10px] text-[#4A5950]">
                {exprToPlainText(st.solveLhsEditor.seq) || '0'} = {exprToPlainText(st.solveRhsEditor.seq) || '0'}
              </span>
            </div>
          </div>

          <button
            type="button"
            onMouseDown={preventFocusSteal}
            onClick={solveCurrentGeneral}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#4E9A6F] px-3 py-1.5 text-xs font-semibold text-[#F5F3EE] transition hover:bg-[#3F815B]"
          >
            <Play size={13} /> Giải phương trình (SOLVE)
          </button>

          {st.solveResult && (
            <div className="space-y-1 rounded-lg border border-[#3E4A44] bg-[#232B27] p-2.5 text-xs">
              <div
                className={`font-semibold ${
                  st.solveResult.status === 'solved' ? 'text-[#C8925A]' : 'text-[#F5F3EE]'
                }`}
              >
                {st.solveResult.error ? st.solveResult.error.message : st.solveResult.message}
              </div>
              {st.solveResult.status === 'solved' && st.solveResult.root !== undefined && (
                <div className="mt-1 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded bg-[#2D3732] px-2.5 py-1.5 font-mono text-sm font-bold text-[#F5F3EE]">
                    <span>x ≈ {formatNumber(st.solveResult.root)}</span>
                    <ResultStoreControl value={st.solveResult.root} label="x" />
                  </div>
                  {st.solveResult.residual !== undefined && (
                    <div className="font-mono text-[10px] text-[#B9C0BC]">
                      Sai số |f(x) − g(x)| = {st.solveResult.residual.toExponential(2)}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Linear System Tab */}
      {st.eqnSubTab === 'sys' && (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-[#B9C0BC]">Số ẩn của hệ tuyến tính:</span>
            <div className="flex gap-1">
              {([2, 3, 4] as const).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onMouseDown={preventFocusSteal}
                  onClick={() => setSysSize(sz)}
                  className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold transition ${
                    st.sysSize === sz
                      ? 'border-[#C8925A] bg-[#C8925A] text-[#162019]'
                      : 'border-[#3E4A44] bg-[#232B27] text-[#F5F3EE] hover:bg-[#36423C]'
                  }`}
                >
                  {sz}×{sz}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5 rounded-lg border-2 border-[#3E4A44] bg-[#E6ECE3] p-2 text-[#162019] shadow-inner">
            <div className="flex items-center justify-between border-b border-[#C7D3C2] pb-1 text-[10px] font-semibold">
              <div className="flex items-center gap-1">
                <span className="rounded bg-[#162019] px-1.5 py-0.5 font-mono text-[#E6ECE3]">
                  {st.angleUnit === 'deg' ? 'D' : 'R'}
                </span>
                <span className="rounded border border-[#9EB09A] px-1.5 py-0.5 text-[#2C3E32]">
                  Math · Hệ {st.sysSize}×{st.sysSize}
                </span>
                {st.stoPending && (
                  <span className="rounded bg-[#C8925A] px-1.5 py-0.5 font-mono font-bold text-[#162019]">
                    STO
                  </span>
                )}
                {st.keyboardBuffer && (
                  <span className="rounded bg-[#B83227] px-1.5 py-0.5 font-mono text-[#F5F3EE]">
                    {st.keyboardBuffer}…
                  </span>
                )}
              </div>
              <span className="text-[10px] text-[#4A5950]">Tab / Enter chuyển ô</span>
            </div>

            <div className="space-y-1">
              {Array.from({ length: st.sysSize }).map((_, r) => (
                <div key={r} className="flex items-center gap-0.5">
                  {Array.from({ length: st.sysSize }).map((__, c) => {
                    const isActive =
                      st.activeEqnField.tab === 'sys' &&
                      st.activeEqnField.row === r &&
                      st.activeEqnField.col === c
                    const ed = st.sysMatrixEditors[r]?.[c]
                    return (
                      <div key={c} className="flex min-w-0 flex-1 items-center gap-0.5">
                        <button
                          type="button"
                          onMouseDown={preventFocusSteal}
                          onClick={() => setActiveEqnField({ tab: 'sys', row: r, col: c }, true)}
                          title={`a[${r + 1},${c + 1}]`}
                          className={`flex h-7 min-w-0 flex-1 items-center justify-center overflow-x-auto rounded border px-1 text-[11px] transition ${
                            isActive
                              ? 'border-[#B83227] bg-[#F5F8F3] ring-1 ring-[#B83227]/40'
                              : 'border-[#B6C5B1] bg-[#DCE5D8] hover:border-[#6F826A]'
                          }`}
                        >
                          <div
                            className="whitespace-nowrap text-[#162019]"
                            dangerouslySetInnerHTML={{ __html: ed ? renderEditorHtml(ed, false) : '0' }}
                          />
                        </button>
                        <span className="shrink-0 font-mono text-[10px] font-semibold text-[#4A5950]">
                          {SYS_VARS[c]}
                          {c < st.sysSize - 1 ? '+' : ''}
                        </span>
                      </div>
                    )
                  })}
                  <span className="shrink-0 px-0.5 font-mono text-xs font-bold text-[#B83227]">=</span>
                  <button
                    type="button"
                    onMouseDown={preventFocusSteal}
                    onClick={() => setActiveEqnField({ tab: 'sys', row: r, col: st.sysSize }, true)}
                    title={`b[${r + 1}]`}
                    className={`flex h-7 w-14 shrink-0 items-center justify-center overflow-x-auto rounded border px-1 text-[11px] transition ${
                      st.activeEqnField.tab === 'sys' &&
                      st.activeEqnField.row === r &&
                      st.activeEqnField.col === st.sysSize
                        ? 'border-[#B83227] bg-[#F5F8F3] ring-1 ring-[#B83227]/40'
                        : 'border-[#B6C5B1] bg-[#DCE5D8] hover:border-[#6F826A]'
                    }`}
                  >
                    <div
                      className="whitespace-nowrap text-[#162019]"
                      dangerouslySetInnerHTML={{
                        __html: st.sysBEditors[r] ? renderEditorHtml(st.sysBEditors[r], false) : '0',
                      }}
                    />
                  </button>
                </div>
              ))}
            </div>

            {/* Active matrix cell expanded natural display line */}
            <div className="flex items-center justify-between gap-2 rounded border border-[#B6C5B1] bg-[#F5F8F3] px-2 py-1">
              <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto text-sm">
                <span className="shrink-0 font-mono text-xs font-bold text-[#B83227]">
                  {activeSysLabel} =
                </span>
                {activeSysEditor && (
                  <div
                    className="whitespace-nowrap text-[#162019]"
                    dangerouslySetInnerHTML={{ __html: renderEditorHtml(activeSysEditor, true) }}
                  />
                )}
              </div>
              {sysPreviewHint && (
                <span className="shrink-0 font-mono text-[11px] font-semibold text-[#4E9A6F]">
                  {sysPreviewHint}
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            onMouseDown={preventFocusSteal}
            onClick={solveCurrentSystem}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#4E9A6F] px-3 py-1.5 text-xs font-semibold text-[#F5F3EE] transition hover:bg-[#3F815B]"
          >
            <Play size={13} /> Giải hệ phương trình {st.sysSize}×{st.sysSize}
          </button>

          {st.sysError && (
            <div className="rounded-lg border border-[#B83227] bg-[#B83227]/15 px-3 py-1.5 text-xs text-[#F5F3EE]">
              {st.sysError}
            </div>
          )}

          {st.sysResult && (
            <div className="space-y-1.5 rounded-lg border border-[#3E4A44] bg-[#232B27] p-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[#C8925A]">{st.sysResult.message}</span>
                {st.sysResult.status === 'unique' && st.sysResult.solution && (
                  <button
                    type="button"
                    onMouseDown={preventFocusSteal}
                    onClick={() => {
                      const entries = st.sysResult!.solution!
                        .slice(0, MEMORY_VARS.length)
                        .map((val, i) => ({ variable: MEMORY_VARS[i], value: val }))
                      storeManyToVars(entries, 'nghiệm')
                    }}
                    className="shrink-0 rounded border border-[#C8925A]/60 bg-[#2D3732] px-1.5 py-0.5 text-[10px] font-medium text-[#C8925A] hover:bg-[#C8925A] hover:text-[#162019]"
                  >
                    Lưu → {st.sysResult.solution.slice(0, MEMORY_VARS.length).map((_, i) => MEMORY_VARS[i]).join(', ')}
                  </button>
                )}
              </div>
              {st.sysResult.status === 'unique' && st.sysResult.solution && (
                <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                  {st.sysResult.solution.map((val, i) => (
                    <div
                      key={i}
                      className="flex flex-wrap items-center justify-between gap-1 rounded bg-[#2D3732] px-2 py-1 font-mono text-xs font-semibold"
                    >
                      <span>
                        {SYS_VARS[i]} = {formatNumber(val)}
                      </span>
                      <ResultStoreControl value={val} label={SYS_VARS[i]} />
                    </div>
                  ))}
                  {st.sysResult.residual !== undefined && (
                    <div className="col-span-2 font-mono text-[10px] text-[#B9C0BC]">
                      Sai số ||Ax − b||∞ = {st.sysResult.residual.toExponential(2)}
                    </div>
                  )}
                </div>
              )}
              {st.sysResult.status === 'infinite' && st.sysResult.parametric && (
                <div className="space-y-1 pt-0.5">
                  {st.sysResult.parametric.map((line, i) => (
                    <div key={i} className="rounded bg-[#2D3732] px-2.5 py-1 font-mono text-xs">
                      {line}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Shared CASIO Memory Bar & Keypad for Equations / Systems / SOLVE */}
      <MemoryBar
        memory={st.memory}
        assignedVars={st.assignedVars}
        stoPending={st.stoPending}
        stoMessage={st.stoMessage}
        onToggleSto={toggleStoPending}
        onPressVar={handlePressVar}
        onResetMemory={resetMemory}
      />

      <CasioKeypad
        compact
        angleUnit={st.angleUnit}
        showExact={st.showExact}
        onAction={dispatchActiveEditor}
        onEvaluate={submitActiveEqnField}
        onToggleAngle={toggleAngleUnit}
        onToggleExact={toggleExactDisplay}
        equalsTitle="Ô tiếp theo hoặc Giải (Enter / =)"
      />
    </div>
  )
}

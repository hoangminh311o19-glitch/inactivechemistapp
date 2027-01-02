import { useEffect, useRef, useState } from 'react'
import { Calculator, GripHorizontal, LineChart, PenLine, Sigma, X } from 'lucide-react'
import { inkColor, insertImage, insertText } from '../../canvas/boardApi'
import { useAppStore } from '../../../store/useAppStore'
import { renderFormulaImage } from '../katexImage'
import CasioKeypad from './CasioKeypad'
import CasioScreen from './CasioScreen'
import EquationView from './EquationView'
import GraphView from './GraphView'
import MemoryBar from './MemoryBar'
import {
  cancelSto,
  clearKeyboardBuffer,
  clearStoMessage,
  dispatchActiveEditor,
  evaluateCurrent,
  handleActiveAlphaKey,
  moveEqnField,
  resetMemory,
  setCalculatorMode,
  setModalOffset,
  storeCurrentToVar,
  submitActiveEqnField,
  toggleAngleUnit,
  toggleExactDisplay,
  toggleStoPending,
  useCalculatorState,
} from './calculatorState'
import { exprToLatex, exprToPlainText } from './naturalDisplay'
import { formatNumber, parseTextToExpr } from './mathEngine'
import type { CalculatorMode, MemoryVar } from './types'

function formatExprLatex(raw: string): string {
  const trimmed = raw.trim() || '0'
  try {
    const seq = parseTextToExpr(trimmed)
    return exprToLatex(seq, null, { showCursor: false }) || trimmed
  } catch {
    return trimmed
  }
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!target || typeof HTMLElement === 'undefined') return false
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable
}

function clampModalOffset(x: number, y: number): { x: number; y: number } {
  if (typeof window === 'undefined') return { x, y }
  const maxX = Math.max(140, window.innerWidth / 2 - 120)
  const maxY = Math.max(80, window.innerHeight / 2 - 60)
  return {
    x: Math.max(-maxX, Math.min(maxX, x)),
    y: Math.max(-maxY, Math.min(maxY, y)),
  }
}

export default function CasioCalculatorModal({ standalone = false }: { standalone?: boolean }) {
  const closeWidget = useAppStore((s) => s.closeWidget)
  const st = useCalculatorState()

  const shellRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null)
  const [dragging, setDragging] = useState(false)
  const [shellFocused, setShellFocused] = useState(false)
  const [insertBusy, setInsertBusy] = useState(false)
  const [insertStatus, setInsertStatus] = useState('')

  useEffect(() => {
    if (
      (st.mode === 'comp' || st.mode === 'eqn_poly' || st.mode === 'eqn_sys') &&
      typeof document !== 'undefined'
    ) {
      shellRef.current?.focus()
      setShellFocused(true)
    }
  }, [st.mode])

  useEffect(() => {
    if (!st.stoMessage || typeof window === 'undefined') return
    const id = window.setTimeout(() => clearStoMessage(), 2500)
    return () => window.clearTimeout(id)
  }, [st.stoMessage])

  const handleHeaderPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: st.modalOffset.x,
      origY: st.modalOffset.y,
    }
    setDragging(true)
  }

  const handleHeaderPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return
    const next = clampModalOffset(
      dragRef.current.origX + (e.clientX - dragRef.current.startX),
      dragRef.current.origY + (e.clientY - dragRef.current.startY),
    )
    setModalOffset(next)
  }

  const handleHeaderPointerUp = () => {
    dragRef.current = null
    setDragging(false)
  }

  const handleShellPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isEditableElement(e.target)) {
      shellRef.current?.focus()
    }
  }

  const handleShellKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    // Allow Escape to cancel pending STO before closing widget
    if (e.key === 'Escape') {
      if (st.stoPending) {
        e.preventDefault()
        e.stopPropagation()
        cancelSto()
      }
      return
    }
    if (e.key === 'F1') return
    if (e.altKey && (e.key.toLowerCase() === 'm' || e.key.toLowerCase() === 'o')) return
    if (e.ctrlKey && e.key.toLowerCase() === 'p') return
    if (e.ctrlKey && e.key === 'Tab') return
    if (e.ctrlKey || e.altKey || e.metaKey) return

    if (isEditableElement(e.target)) return
    const hasFocus =
      typeof document !== 'undefined' &&
      Boolean(shellRef.current?.contains(document.activeElement))
    if (!hasFocus) return

    if (st.mode === 'graph') {
      // Prevent single-key Excalidraw shortcuts (1, 7, e, k, Delete, etc.) from leaking when interacting with buttons/tabs
      e.stopPropagation()
      return
    }

    const isEqnMode = st.mode === 'eqn_poly' || st.mode === 'eqn_sys'
    const key = e.key
    let handled = true

    if (isEqnMode && key === 'Tab') {
      moveEqnField(e.shiftKey ? -1 : 1)
    } else if (key >= '0' && key <= '9') {
      dispatchActiveEditor({ type: 'insert_char', char: key })
    } else if (key === '.') {
      dispatchActiveEditor({ type: 'insert_char', char: '.' })
    } else if (key === '+') {
      dispatchActiveEditor({ type: 'insert_op', op: '+' })
    } else if (key === '-') {
      dispatchActiveEditor({ type: 'insert_op', op: '-' })
    } else if (key === '*') {
      dispatchActiveEditor({ type: 'insert_op', op: '*' })
    } else if (key === '/') {
      dispatchActiveEditor({ type: 'insert_op', op: '/' })
    } else if (key === '\\') {
      dispatchActiveEditor({ type: 'insert_frac' })
    } else if (key === '^') {
      dispatchActiveEditor({ type: 'insert_pow' })
    } else if (key === '(' || key === ')') {
      dispatchActiveEditor({ type: 'insert_paren', open: key })
    } else if (key === '!') {
      dispatchActiveEditor({ type: 'insert_postfix', value: '!' })
    } else if (key === '%') {
      dispatchActiveEditor({ type: 'insert_postfix', value: '%' })
    } else if (key === 'Enter' || key === '=') {
      if (isEqnMode) submitActiveEqnField()
      else evaluateCurrent()
    } else if (key === 'Backspace') {
      if (st.keyboardBuffer) clearKeyboardBuffer()
      else dispatchActiveEditor({ type: 'backspace' })
    } else if (key === 'Delete') {
      dispatchActiveEditor({ type: 'clear' })
    } else if (key === 'ArrowLeft') {
      dispatchActiveEditor({ type: 'move_left' })
    } else if (key === 'ArrowRight') {
      dispatchActiveEditor({ type: 'move_right' })
    } else if (key === 'ArrowUp') {
      dispatchActiveEditor({ type: 'move_up' })
    } else if (key === 'ArrowDown') {
      dispatchActiveEditor({ type: 'move_down' })
    } else if (/^[a-zA-Z]$/.test(key)) {
      handled = handleActiveAlphaKey(key)
    } else {
      handled = false
    }

    if (handled) {
      e.preventDefault()
      e.stopPropagation()
    }
  }

  const buildInsertPayload = (): { latex: string; plain: string } | null => {
    if (st.mode === 'comp') {
      const exprLatex = exprToLatex(st.editor.seq, null, { showCursor: false })
      const plainExpr = exprToPlainText(st.editor.seq)
      if (!exprLatex && st.lastResult?.ok) {
        const resTex = st.showExact && st.lastResult.exactLatex ? st.lastResult.exactLatex : st.lastResult.formatted
        return { latex: resTex, plain: st.lastResult.formatted }
      }
      if (!exprLatex) return null
      if (st.lastResult?.ok) {
        const resTex = st.showExact && st.lastResult.exactLatex ? st.lastResult.exactLatex : st.lastResult.formatted
        return {
          latex: `${exprLatex} = ${resTex}`,
          plain: `${plainExpr} = ${st.lastResult.formatted}`,
        }
      }
      return { latex: exprLatex, plain: plainExpr }
    }

    if (st.mode === 'eqn_poly' && st.eqnSubTab === 'poly' && st.polyResult) {
      if (st.polyResult.status === 'roots') {
        const rootsTex = st.polyResult.roots
          .map((r, i) => `x_{${i + 1}} = ${formatNumber(r.value)}`)
          .join(',\\; ')
        return {
          latex: rootsTex,
          plain: st.polyResult.roots.map((r, i) => `x${i + 1} = ${formatNumber(r.value)}`).join(', '),
        }
      }
      return { latex: `\\text{${st.polyResult.message}}`, plain: st.polyResult.message }
    }

    if (st.mode === 'eqn_poly' && st.eqnSubTab === 'solve' && st.solveResult?.status === 'solved' && st.solveResult.root !== undefined) {
      const val = formatNumber(st.solveResult.root)
      return { latex: `x \\approx ${val}`, plain: `x ≈ ${val}` }
    }

    if (st.mode === 'eqn_sys' && st.sysResult) {
      if (st.sysResult.status === 'unique' && st.sysResult.solution) {
        const vars = ['x', 'y', 'z', 't']
        const tex = st.sysResult.solution.map((v, i) => `${vars[i]} = ${formatNumber(v)}`).join(',\\; ')
        const plain = st.sysResult.solution.map((v, i) => `${vars[i]} = ${formatNumber(v)}`).join(', ')
        return { latex: tex, plain }
      }
      if (st.sysResult.status === 'infinite' && st.sysResult.parametric?.length) {
        const texLines = st.sysResult.parametric.map((line) =>
          line.replace('∈ ℝ', '\\in \\mathbb{R}'),
        )
        return {
          latex: `\\begin{cases} ${texLines.join(' \\\\ ')} \\end{cases}`,
          plain: st.sysResult.parametric.join('; '),
        }
      }
      return { latex: `\\text{${st.sysResult.message}}`, plain: st.sysResult.message }
    }

    if (st.mode === 'graph' && st.graphAppliedExpr.trim()) {
      return {
        latex: `y = ${formatExprLatex(st.graphAppliedExpr)}`,
        plain: `y = ${st.graphAppliedExpr.trim()}`,
      }
    }

    return null
  }

  const handleInsertToBoard = async () => {
    const payload = buildInsertPayload()
    if (!payload) {
      setInsertStatus('Chưa có công thức hoặc kết quả để chèn')
      if (typeof window !== 'undefined') window.setTimeout(() => setInsertStatus(''), 1800)
      return
    }
    setInsertBusy(true)
    setInsertStatus('')
    try {
      // Prefix \\displaystyle so katexImage.ts toTex() sees '\\' and skips \ce{...} wrapping
      const img = await renderFormulaImage(`\\displaystyle ${payload.latex}`, inkColor())
      if (insertImage(img.dataURL, img.mimeType, img.width, img.height)) {
        setInsertStatus('Đã chèn lên bảng!')
      } else if (insertText(payload.plain)) {
        setInsertStatus('Đã chèn văn bản lên bảng!')
      }
    } catch {
      if (insertText(payload.plain)) {
        setInsertStatus('Đã chèn văn bản lên bảng!')
      }
    } finally {
      setInsertBusy(false)
      if (typeof window !== 'undefined') window.setTimeout(() => setInsertStatus(''), 1800)
    }
  }

  const modeTabCls = (active: boolean) =>
    `flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition ${
      active
        ? 'bg-[#B83227] text-[#F5F3EE]'
        : 'text-[#B9C0BC] hover:bg-[#3E4A44] hover:text-[#F5F3EE]'
    }`

  const isModeActive = (target: CalculatorMode) => {
    if (target === 'eqn_poly') return st.mode === 'eqn_poly' || st.mode === 'eqn_sys'
    return st.mode === target
  }

  const widthClass = st.mode === 'comp' ? 'w-[410px]' : 'w-[470px]'

  const shellClass = standalone
    ? 'flex h-screen w-screen flex-col bg-[#2D3732] text-[#F5F3EE] outline-none'
    : `pointer-events-auto flex max-h-[88vh] ${widthClass} max-w-[calc(100vw-24px)] flex-col rounded-2xl border border-[#3E4A44] bg-[#2D3732] text-[#F5F3EE] shadow-2xl outline-none`

  const shellContent = (
    <div
      ref={shellRef}
      tabIndex={-1}
      onPointerDown={handleShellPointerDown}
      onKeyDown={handleShellKeyDown}
      onFocus={() => setShellFocused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setShellFocused(false)
        }
      }}
      style={
        standalone
          ? undefined
          : {
              transform: `translate(${Math.round(st.modalOffset.x)}px, ${Math.round(st.modalOffset.y)}px)`,
            }
      }
      className={shellClass}
    >
      {/* Header (draggable in overlay mode, static bar in standalone native window) */}
      <div
        onPointerDown={standalone ? undefined : handleHeaderPointerDown}
        onPointerMove={standalone ? undefined : handleHeaderPointerMove}
        onPointerUp={standalone ? undefined : handleHeaderPointerUp}
        onPointerCancel={standalone ? undefined : handleHeaderPointerUp}
        onDoubleClick={standalone ? undefined : () => setModalOffset({ x: 0, y: 0 })}
        title={standalone ? undefined : 'Giữ và kéo để di chuyển · Nhấp đúp để đưa về giữa'}
        className={`flex select-none items-center justify-between gap-1.5 border-b border-[#3E4A44] bg-[#232B27] px-3 py-2 ${
          standalone ? '' : `rounded-t-2xl ${dragging ? 'cursor-grabbing' : 'cursor-grab'}`
        }`}
      >
        <div className="flex min-w-0 items-center gap-1.5">
          {!standalone && <GripHorizontal size={15} className="shrink-0 text-[#B9C0BC]/70" />}
          <Calculator size={15} className="shrink-0 text-[#C8925A]" />
          <span className="truncate text-xs font-bold tracking-wide text-[#F5F3EE]">
            Máy tính CASIO
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={toggleAngleUnit}
            title="Đổi đơn vị góc Độ (Deg) / Radian (Rad)"
            className="rounded border border-[#3E4A44] bg-[#2D3732] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#C8925A] hover:bg-[#3E4A44]"
          >
            {st.angleUnit === 'deg' ? 'Deg' : 'Rad'}
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={handleInsertToBoard}
            disabled={insertBusy}
            title="Chèn biểu thức / kết quả hiện tại lên bảng vẽ"
            className="flex items-center gap-1 rounded bg-[#4E9A6F] px-2 py-0.5 text-[11px] font-medium text-[#F5F3EE] hover:bg-[#3F815B] disabled:opacity-50"
          >
            <PenLine size={11} />
            <span className={standalone ? '' : 'hidden sm:inline'}>Chèn lên bảng</span>
          </button>
          <button
            type="button"
            onClick={closeWidget}
            title="Đóng máy tính (Esc hoặc Alt + M)"
            className="rounded p-1 text-[#B9C0BC] hover:bg-[#3E4A44] hover:text-[#F5F3EE]"
          >
            <X size={16} />
          </button>
        </div>
      </div>

        {/* Mode Switcher Bar */}
        <div className="flex items-center gap-1 border-b border-[#3E4A44] bg-[#28312C] px-3 py-1.5">
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setCalculatorMode('comp')}
            className={modeTabCls(isModeActive('comp'))}
          >
            <Calculator size={12} /> Tính toán
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setCalculatorMode('eqn_poly')}
            className={modeTabCls(isModeActive('eqn_poly'))}
          >
            <Sigma size={12} /> Phương trình / Hệ PT
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setCalculatorMode('graph')}
            className={modeTabCls(isModeActive('graph'))}
          >
            <LineChart size={12} /> Đồ thị 2D
          </button>
        </div>

        {/* Main Body */}
        <div className="min-h-0 flex-1 overflow-y-auto p-3">
          {st.mode === 'comp' && (
            <div className="space-y-2.5">
              <CasioScreen
                editor={st.editor}
                angleUnit={st.angleUnit}
                lastResult={st.lastResult}
                showExact={st.showExact}
                keyboardBuffer={st.keyboardBuffer}
                history={st.history}
                focused={shellFocused}
                stoPending={st.stoPending}
                onToggleAngle={toggleAngleUnit}
                onToggleExact={toggleExactDisplay}
              />
              <MemoryBar
                memory={st.memory}
                assignedVars={st.assignedVars}
                stoPending={st.stoPending}
                stoMessage={st.stoMessage}
                onToggleSto={toggleStoPending}
                onPressVar={(v: MemoryVar) => {
                  if (st.stoPending) storeCurrentToVar(v)
                  else dispatchActiveEditor({ type: 'insert_var', name: v })
                }}
                onResetMemory={resetMemory}
              />
              <CasioKeypad
                angleUnit={st.angleUnit}
                showExact={st.showExact}
                onAction={dispatchActiveEditor}
                onEvaluate={evaluateCurrent}
                onToggleAngle={toggleAngleUnit}
                onToggleExact={toggleExactDisplay}
              />
            </div>
          )}

          {(st.mode === 'eqn_poly' || st.mode === 'eqn_sys') && <EquationView />}

          {st.mode === 'graph' && <GraphView />}

          {insertStatus && (
            <div className="mt-2 text-center text-[11px] font-medium text-[#4E9A6F]">
              {insertStatus}
            </div>
          )}
        </div>
      </div>
  )

  if (standalone) return shellContent

  return (
    <div className="pointer-events-none fixed inset-0 z-[60] flex items-center justify-center p-3">
      {shellContent}
    </div>
  )
}

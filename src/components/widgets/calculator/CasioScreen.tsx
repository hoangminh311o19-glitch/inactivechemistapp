import { useMemo, useState } from 'react'
import katex from 'katex'
import 'katex/dist/katex.min.css'
import { History, Trash2 } from 'lucide-react'
import { exprToLatex } from './naturalDisplay'
import {
  clearHistory,
  loadHistoryEntry,
  type HistoryEntry,
} from './calculatorState'
import type { AngleUnit, EditorState, EvalResult } from './types'

interface CasioScreenProps {
  editor: EditorState
  angleUnit: AngleUnit
  lastResult: EvalResult | null
  showExact: boolean
  keyboardBuffer: string
  history: HistoryEntry[]
  focused: boolean
  stoPending?: boolean
  onToggleAngle: () => void
  onToggleExact: () => void
}

export default function CasioScreen({
  editor,
  angleUnit,
  lastResult,
  showExact,
  keyboardBuffer,
  history,
  focused,
  stoPending = false,
  onToggleAngle,
  onToggleExact,
}: CasioScreenProps) {
  const [showHistory, setShowHistory] = useState(false)

  const inputHtml = useMemo(() => {
    const tex = exprToLatex(editor.seq, editor.cursor, { showCursor: focused })
    if (!tex) return ''
    return katex.renderToString(tex, {
      throwOnError: false,
      displayMode: false,
      output: 'html',
    })
  }, [editor, focused])

  const resultHtml = useMemo(() => {
    if (lastResult && !lastResult.ok) return ''
    const tex = lastResult
      ? showExact && lastResult.exactLatex
        ? lastResult.exactLatex
        : lastResult.formatted
      : '0'
    return katex.renderToString(tex, {
      throwOnError: false,
      displayMode: false,
      output: 'html',
    })
  }, [lastResult, showExact])

  const hasExactToggle = Boolean(lastResult?.ok && lastResult.exactLatex)

  return (
    <div className="relative rounded-lg border-2 border-[#3E4A44] bg-[#E6ECE3] p-2.5 text-[#162019] shadow-inner">
      {/* Status bar */}
      <div className="mb-1.5 flex items-center justify-between gap-1.5 border-b border-[#C7D3C2] pb-1 text-[10px] font-semibold">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onToggleAngle}
            title="Chuyển đổi đơn vị góc Độ (Deg) / Radian (Rad)"
            className="rounded bg-[#162019] px-1.5 py-0.5 font-mono text-[10px] text-[#E6ECE3] hover:bg-[#2B3D31]"
          >
            {angleUnit === 'deg' ? 'D' : 'R'} · {angleUnit === 'deg' ? 'Độ' : 'Rad'}
          </button>
          <span className="rounded border border-[#9EB09A] px-1.5 py-0.5 text-[#2C3E32]">
            Math
          </span>
          {stoPending && (
            <span className="rounded bg-[#C8925A] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#162019]">
              STO
            </span>
          )}
          {hasExactToggle && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={onToggleExact}
              title="Đổi hiển thị phân số / thập phân (S⇔D)"
              className={`rounded px-1.5 py-0.5 transition ${
                showExact
                  ? 'bg-[#C8925A] text-[#162019]'
                  : 'border border-[#9EB09A] text-[#2C3E32] hover:bg-[#D5E0D0]'
              }`}
            >
              {showExact ? 'Phân số' : 'Thập phân'}
            </button>
          )}
          {keyboardBuffer && (
            <span className="rounded bg-[#B83227] px-1.5 py-0.5 font-mono text-[#F5F3EE]">
              {keyboardBuffer}…
            </span>
          )}
        </div>

        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => setShowHistory((v) => !v)}
          disabled={history.length === 0}
          title="Lịch sử phép tính"
          className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[#2C3E32] hover:bg-[#D5E0D0] disabled:opacity-40"
        >
          <History size={12} />
          <span>{history.length}</span>
        </button>
      </div>

      {/* Expression Natural Display */}
      <div className="flex min-h-[46px] items-center overflow-x-auto px-1 py-1 text-lg leading-snug text-[#162019]">
        {inputHtml ? (
          <div dangerouslySetInnerHTML={{ __html: inputHtml }} />
        ) : (
          <span className="text-sm text-[#5C6B61]">Nhập biểu thức...</span>
        )}
      </div>

      {/* Result / Error Display */}
      <div className="mt-1 flex min-h-[34px] items-center justify-end border-t border-[#C7D3C2]/70 pt-1">
        {lastResult && !lastResult.ok ? (
          <div className="w-full rounded bg-[#B83227]/12 px-2 py-1 text-right text-xs font-medium text-[#99261D]">
            {lastResult.error.message}
          </div>
        ) : (
          <div
            className={`max-w-full overflow-x-auto text-right font-bold ${
              lastResult ? 'text-xl text-[#0F1B13]' : 'text-sm text-[#6B7A70]'
            }`}
            dangerouslySetInnerHTML={{ __html: resultHtml }}
          />
        )}
      </div>

      {/* History dropdown overlay */}
      {showHistory && history.length > 0 && (
        <div className="absolute inset-x-1 top-8 z-20 max-h-52 overflow-y-auto rounded-lg border border-[#3E4A44] bg-[#232B27] p-1.5 text-[#F5F3EE] shadow-xl">
          <div className="mb-1 flex items-center justify-between px-1.5 text-[11px] text-[#B9C0BC]">
            <span>Lịch sử gần đây</span>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                clearHistory()
                setShowHistory(false)
              }}
              className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[#C8925A] hover:bg-[#3E4A44]"
            >
              <Trash2 size={11} /> Xóa
            </button>
          </div>
          <div className="space-y-1">
            {history.map((item) => (
              <button
                key={item.id}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  loadHistoryEntry(item)
                  setShowHistory(false)
                }}
                className="flex w-full items-center justify-between gap-2 rounded px-2 py-1 text-left text-xs hover:bg-[#3E4A44]"
              >
                <span className="truncate font-mono text-[#B9C0BC]">
                  {item.plainText || item.latex}
                </span>
                <span className="shrink-0 font-mono font-semibold text-[#C8925A]">
                  = {item.resultText}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

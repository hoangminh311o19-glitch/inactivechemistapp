import { RotateCcw } from 'lucide-react'
import { formatNumber } from './mathEngine'
import { MEMORY_VARS, type MemoryMap, type MemoryVar } from './types'

interface MemoryBarProps {
  memory: MemoryMap
  assignedVars: Partial<Record<MemoryVar, boolean>>
  stoPending: boolean
  stoMessage: string
  onToggleSto: () => void
  onPressVar: (v: MemoryVar) => void
  onResetMemory: () => void
  canStore?: boolean
}

function formatCompactVarValue(val: number): string {
  if (!Number.isFinite(val)) return '?'
  if (Object.is(val, -0) || val === 0) return '0'
  const abs = Math.abs(val)
  if (abs >= 1e5 || abs < 1e-3) return val.toExponential(1)
  return Number(val.toPrecision(4)).toString()
}

export default function MemoryBar({
  memory,
  assignedVars,
  stoPending,
  stoMessage,
  onToggleSto,
  onPressVar,
  onResetMemory,
  canStore = true,
}: MemoryBarProps) {
  const hasAnyAssigned = MEMORY_VARS.some((v) => assignedVars[v])

  return (
    <div className="space-y-1 select-none">
      <div className="flex items-center gap-1">
        {canStore && (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onToggleSto}
            title="Lưu kết quả vào biến A–M (sau đó chọn biến đích)"
            className={`flex h-8 shrink-0 items-center justify-center rounded-md border px-2 font-mono text-[10px] font-bold transition ${
              stoPending
                ? 'border-[#C8925A] bg-[#C8925A] text-[#162019] shadow-sm'
                : 'border-[#46534C] bg-[#232B27] text-[#C8925A] hover:bg-[#313B36]'
            }`}
          >
            STO
          </button>
        )}

        <div className="grid min-w-0 flex-1 grid-cols-7 gap-1">
          {MEMORY_VARS.map((v) => {
            const isSet = Boolean(assignedVars[v])
            const exactStr = formatNumber(memory[v] ?? 0)
            const compactStr = formatCompactVarValue(memory[v] ?? 0)
            const title = stoPending
              ? `Lưu giá trị vào biến ${v} (hiện tại: ${exactStr})`
              : `${v} = ${exactStr} · Nhấp để chèn ${v} (Shift+${v} trên bàn phím)`

            return (
              <button
                key={v}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onPressVar(v)}
                title={title}
                className={`flex h-8 min-w-0 flex-col items-center justify-center rounded-md border px-0.5 leading-none transition ${
                  stoPending
                    ? 'border-[#C8925A] bg-[#36413B] text-[#F5F3EE] hover:bg-[#C8925A] hover:text-[#162019]'
                    : isSet
                      ? 'border-[#C8925A]/60 bg-[#232B27] text-[#F5F3EE] hover:bg-[#313B36]'
                      : 'border-[#3E4A44] bg-[#232B27] text-[#B9C0BC] hover:bg-[#313B36] hover:text-[#F5F3EE]'
                }`}
              >
                <span className="font-mono text-[10px] font-bold">{v}</span>
                {isSet && (
                  <span
                    className={`mt-0.5 max-w-full truncate font-mono text-[8.5px] ${
                      stoPending ? 'opacity-80' : 'text-[#C8925A]'
                    }`}
                  >
                    {compactStr}
                  </span>
                )}
              </button>
            )
          })}
        </div>

        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={onResetMemory}
          disabled={!hasAnyAssigned}
          title="Đặt lại tất cả biến A–M về 0"
          className="flex h-8 w-7 shrink-0 items-center justify-center rounded-md border border-[#3E4A44] bg-[#232B27] text-[#B9C0BC] transition hover:bg-[#313B36] hover:text-[#F5F3EE] disabled:opacity-35"
        >
          <RotateCcw size={12} />
        </button>
      </div>

      {stoPending && (
        <div className="px-1 text-[10px] font-medium text-[#C8925A]">
          Chọn biến A–M để lưu giá trị (Esc để hủy)
        </div>
      )}
      {!stoPending && stoMessage && (
        <div className="px-1 text-[10px] font-medium text-[#4E9A6F]">{stoMessage}</div>
      )}
    </div>
  )
}

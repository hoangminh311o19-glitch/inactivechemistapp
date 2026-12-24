import { useEffect, useRef, useState } from 'react'
import { AlignJustify, Grid3X3, Hexagon, Square } from 'lucide-react'
import { useAppStore, type PagePattern } from '../../store/useAppStore'

export const PAGE_PATTERNS: { id: PagePattern; label: string; desc: string }[] = [
  { id: 'none', label: 'Trang trơn', desc: 'Không dòng kẻ' },
  { id: 'ruled', label: 'Dòng kẻ ngang', desc: 'Như vở viết hàng ngang' },
  { id: 'grid', label: 'Dòng kẻ ô li', desc: 'Ô vuông đều kẻ đồ thị' },
  { id: 'hex', label: 'Lưới lục giác đều', desc: 'Vẽ vòng Benzene & hữu cơ' },
]

function PatternIcon({ pattern, size = 15 }: { pattern: PagePattern; size?: number }) {
  if (pattern === 'ruled') return <AlignJustify size={size} />
  if (pattern === 'grid') return <Grid3X3 size={size} />
  if (pattern === 'hex') return <Hexagon size={size} />
  return <Square size={size} />
}

/**
 * Nút chọn kiểu dòng kẻ giấy (Trơn / Kẻ ngang / Ô li / Lục giác đều) cho trang hiện tại.
 */
export default function PagePatternButton({ align = 'down' }: { align?: 'down' | 'up' }) {
  const [open, setOpen] = useState(false)
  const currentPageId = useAppStore((s) => s.currentPageId)
  const pattern = useAppStore((s) => s.pages.find((p) => p.id === s.currentPageId)?.pattern ?? 'none')
  const setPagePattern = useAppStore((s) => s.setPagePattern)
  const wrapRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false)
    }
    window.addEventListener('mousedown', onDown)
    return () => window.removeEventListener('mousedown', onDown)
  }, [open])

  const active = pattern !== 'none'

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title="Chọn dòng kẻ trang (Kẻ ngang, Ô li, Lục giác đều)"
        className={`flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border px-2 text-[11px] font-medium transition ${
          active || open
            ? 'border-[#C8925A] bg-[#B83227] text-[#F5F3EE]'
            : 'border-[#3E4A44] bg-[#232B27] text-[#F5F3EE] hover:border-[#C8925A]'
        }`}
      >
        <PatternIcon pattern={pattern} size={14} />
        <span className="hidden xl:inline">
          {PAGE_PATTERNS.find((p) => p.id === pattern)?.label ?? 'Dòng kẻ'}
        </span>
      </button>

      {open && (
        <div
          className={`absolute right-0 z-50 w-56 rounded-xl border border-[#3E4A44] bg-[#2D3732] p-1.5 text-[#F5F3EE] shadow-2xl ${
            align === 'up' ? 'bottom-11' : 'top-11'
          }`}
        >
          <div className="px-2 py-1 text-[11px] font-semibold text-[#C8925A]">Kiểu dòng kẻ trang</div>
          <div className="space-y-0.5">
            {PAGE_PATTERNS.map((opt) => {
              const isCur = pattern === opt.id
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setPagePattern(currentPageId, opt.id)
                    setOpen(false)
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left transition ${
                    isCur
                      ? 'bg-[#B83227] text-[#F5F3EE]'
                      : 'text-[#F5F3EE] hover:bg-[#3E4A44]'
                  }`}
                >
                  <span className={isCur ? 'text-[#F5F3EE]' : 'text-[#C8925A]'}>
                    <PatternIcon pattern={opt.id} size={15} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-medium">{opt.label}</span>
                    <span className={`block text-[10px] ${isCur ? 'text-[#F5F3EE]/80' : 'text-[#B9C0BC]'}`}>
                      {opt.desc}
                    </span>
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}

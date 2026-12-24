import { useEffect, useRef, useState } from 'react'
import { Palette, RotateCcw } from 'lucide-react'
import { BOARD_BG_PRESETS, FULL_COLOR_PALETTE } from '../../data/colorPalette'
import { useAppStore } from '../../store/useAppStore'
import { inkColor, setBoardFillColor, setBoardStrokeColor } from '../canvas/boardApi'

/**
 * Nút mở bảng chọn màu đầy đủ (Full Color Palette + Hex Picker + Reset)
 * cho nét bút/chữ, màu nền shape/tô sáng, và màu nền bảng Excalidraw.
 */
export default function ColorPaletteButton({ align = 'down' }: { align?: 'down' | 'up' }) {
  const [open, setOpen] = useState(false)
  const [stroke, setStroke] = useState('#ef4444')
  const [fill, setFill] = useState('transparent')
  const background = useAppStore((s) => s.background)
  const customBoardBg = useAppStore((s) => s.customBoardBg)
  const setCustomBoardBg = useAppStore((s) => s.setCustomBoardBg)
  const setBackground = useAppStore((s) => s.setBackground)
  const wrapRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false)
    }
    window.addEventListener('mousedown', onDown)
    return () => window.removeEventListener('mousedown', onDown)
  }, [open])

  const pickStroke = (hex: string) => {
    setStroke(hex)
    setBoardStrokeColor(hex)
  }

  const pickFill = (hex: string) => {
    setFill(hex)
    setBoardFillColor(hex)
  }

  const pickBoardBg = (hex: string) => {
    if (hex.toLowerCase() === '#ffffff') {
      setCustomBoardBg(null)
      setBackground('white')
    } else if (hex.toLowerCase() === '#232b27') {
      setCustomBoardBg(null)
      setBackground('chalkboard')
    } else {
      setCustomBoardBg(hex)
    }
  }

  const currentBoardHex = customBoardBg ?? (background === 'chalkboard' ? '#232B27' : '#ffffff')

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title="Bảng màu đầy đủ (Bút, Tô sáng, Shape & Nền bảng)"
        className={`flex h-8 shrink-0 items-center gap-1 rounded-lg border px-2 text-[11px] font-medium transition ${
          open
            ? 'border-[#C8925A] bg-[#B83227] text-[#F5F3EE]'
            : 'border-[#3E4A44] bg-[#232B27] text-[#F5F3EE] hover:border-[#C8925A]'
        }`}
      >
        <Palette size={14} className={open ? 'text-[#F5F3EE]' : 'text-[#C8925A]'} />
        <span
          className="h-2.5 w-2.5 rounded-full border border-[#F5F3EE]/60"
          style={{ backgroundColor: stroke }}
        />
      </button>

      {open && (
        <div
          className={`absolute right-0 z-50 w-72 rounded-xl border border-[#3E4A44] bg-[#2D3732] p-3 text-[#F5F3EE] shadow-2xl ${
            align === 'up' ? 'bottom-11' : 'top-11'
          }`}
        >
          {/* 1. Màu nét bút / chữ */}
          <div className="mb-3">
            <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold text-[#C8925A]">
              <span>Màu bút / Nét vẽ / Chữ</span>
              <div className="flex items-center gap-1">
                <input
                  type="color"
                  title="Chọn màu nét tự do"
                  value={stroke}
                  onChange={(e) => pickStroke(e.target.value)}
                  className="h-5 w-5 cursor-pointer rounded border border-[#3E4A44] bg-transparent p-0"
                />
                <button
                  type="button"
                  title="Đặt lại màu nét mặc định"
                  onClick={() => pickStroke(inkColor())}
                  className="rounded p-1 text-[#B9C0BC] hover:bg-[#3E4A44] hover:text-[#F5F3EE]"
                >
                  <RotateCcw size={11} />
                </button>
              </div>
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {FULL_COLOR_PALETTE.map((c) => (
                <button
                  key={`s-${c.color}`}
                  type="button"
                  title={c.name}
                  onClick={() => pickStroke(c.color)}
                  style={{ backgroundColor: c.color }}
                  className={`h-6 w-6 rounded-full border transition ${
                    stroke.toLowerCase() === c.color.toLowerCase()
                      ? 'scale-110 border-[#F5F3EE] ring-2 ring-[#C8925A]'
                      : 'border-[#3E4A44] hover:scale-110'
                  }`}
                />
              ))}
            </div>
          </div>

          {/* 2. Màu nền shape / tô sáng */}
          <div className="mb-3 border-t border-[#3E4A44] pt-2.5">
            <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold text-[#C8925A]">
              <span>Màu nền Shape / Tô sáng</span>
              <div className="flex items-center gap-1">
                <input
                  type="color"
                  title="Chọn màu nền tự do"
                  value={fill === 'transparent' ? '#fef08a' : fill}
                  onChange={(e) => pickFill(e.target.value)}
                  className="h-5 w-5 cursor-pointer rounded border border-[#3E4A44] bg-transparent p-0"
                />
                <button
                  type="button"
                  title="Đặt lại trong suốt (mặc định)"
                  onClick={() => pickFill('transparent')}
                  className="rounded p-1 text-[#B9C0BC] hover:bg-[#3E4A44] hover:text-[#F5F3EE]"
                >
                  <RotateCcw size={11} />
                </button>
              </div>
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              <button
                type="button"
                title="Trong suốt (không tô nền)"
                onClick={() => pickFill('transparent')}
                className={`flex h-6 w-6 items-center justify-center rounded-full border text-[10px] font-bold transition ${
                  fill === 'transparent'
                    ? 'border-[#C8925A] bg-[#232B27] text-[#C8925A] ring-2 ring-[#C8925A]'
                    : 'border-[#3E4A44] bg-[#232B27] text-[#B9C0BC] hover:border-[#F5F3EE]'
                }`}
              >
                ∅
              </button>
              {FULL_COLOR_PALETTE.slice(0, 13).map((c) => (
                <button
                  key={`f-${c.color}`}
                  type="button"
                  title={c.name}
                  onClick={() => pickFill(c.color)}
                  style={{ backgroundColor: c.color }}
                  className={`h-6 w-6 rounded-full border transition ${
                    fill.toLowerCase() === c.color.toLowerCase()
                      ? 'scale-110 border-[#F5F3EE] ring-2 ring-[#C8925A]'
                      : 'border-[#3E4A44] hover:scale-110'
                  }`}
                />
              ))}
            </div>
          </div>

          {/* 3. Màu nền bảng */}
          <div className="border-t border-[#3E4A44] pt-2.5">
            <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold text-[#C8925A]">
              <span>Màu nền bảng</span>
              <div className="flex items-center gap-1">
                <input
                  type="color"
                  title="Chọn màu nền bảng tự do"
                  value={currentBoardHex}
                  onChange={(e) => pickBoardBg(e.target.value)}
                  className="h-5 w-5 cursor-pointer rounded border border-[#3E4A44] bg-transparent p-0"
                />
                <button
                  type="button"
                  title="Đặt lại nền bảng mặc định"
                  onClick={() => setCustomBoardBg(null)}
                  className="rounded p-1 text-[#B9C0BC] hover:bg-[#3E4A44] hover:text-[#F5F3EE]"
                >
                  <RotateCcw size={11} />
                </button>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              {BOARD_BG_PRESETS.map((c) => (
                <button
                  key={`bg-${c.color}`}
                  type="button"
                  title={c.name}
                  onClick={() => pickBoardBg(c.color)}
                  style={{ backgroundColor: c.color }}
                  className={`h-6 w-6 rounded-md border transition ${
                    currentBoardHex.toLowerCase() === c.color.toLowerCase()
                      ? 'scale-110 border-[#F5F3EE] ring-2 ring-[#C8925A]'
                      : 'border-[#3E4A44] hover:scale-105'
                  }`}
                />
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

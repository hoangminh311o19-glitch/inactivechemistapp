import { ChevronLeft, ChevronRight, Frame, Hexagon, Moon, PencilRuler, Sun, Wand2 } from 'lucide-react'
import { useAppStore } from '../../store/useAppStore'
import { activateBoardTool } from '../canvas/boardApi'
import ColorPaletteButton from '../widgets/ColorPaletteButton'
import PagePatternButton from '../widgets/PagePatternButton'
import WidgetButtons from '../widgets/WidgetButtons'

const btn =
  'flex h-9 items-center justify-center gap-1.5 rounded-lg px-3 text-sm text-[#F5F3EE] transition hover:bg-[#3E4A44] disabled:opacity-30 disabled:hover:bg-transparent'

export default function FloatingDock() {
  const pageCount = useAppStore((s) => s.pages.length)
  const index = useAppStore((s) => s.pages.findIndex((p) => p.id === s.currentPageId))
  const showFrame169 = useAppStore((s) => s.showFrame169)
  const background = useAppStore((s) => s.background)
  const activeBoardTool = useAppStore((s) => s.activeBoardTool)
  const widget = useAppStore((s) => s.widget)
  const toggleFrame169 = useAppStore((s) => s.toggleFrame169)
  const toggleBackground = useAppStore((s) => s.toggleBackground)
  const toggleWidget = useAppStore((s) => s.toggleWidget)
  const closeWidget = useAppStore((s) => s.closeWidget)
  const stepPage = useAppStore((s) => s.stepPage)
  const setMode = useAppStore((s) => s.setMode)

  const isOrganic = widget === 'organic'
  const isLaser = !isOrganic && activeBoardTool === 'laser'

  return (
    <div className="pointer-events-auto absolute bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-1 rounded-2xl border border-[#3E4A44] bg-[#2D3732] p-1.5 shadow-2xl">
      <button className={btn} onClick={() => stepPage(-1)} disabled={index <= 0} title="Trang trước">
        <ChevronLeft size={18} />
      </button>
      <span className="min-w-14 text-center text-xs font-medium text-[#B9C0BC]">
        {index + 1} / {pageCount}
      </span>
      <button
        className={btn}
        onClick={() => stepPage(1)}
        disabled={index >= pageCount - 1}
        title="Trang sau"
      >
        <ChevronRight size={18} />
      </button>
      <span className="mx-1 h-5 w-px bg-[#3E4A44]" />
      <button
        className={`${btn} ${isLaser ? 'bg-[#B83227] text-[#F5F3EE] hover:bg-[#99261D]' : ''}`}
        onClick={() => {
          if (isOrganic) closeWidget()
          activateBoardTool(isLaser ? 'freedraw' : 'laser')
        }}
        title="Con trỏ Laser chỉ bảng (Phím tắt: K)"
      >
        <Wand2 size={16} className={isLaser ? 'text-[#F5F3EE]' : 'text-[#C8925A]'} /> Laser
      </button>
      <button
        className={`${btn} ${isOrganic ? 'bg-[#B83227] text-[#F5F3EE] hover:bg-[#99261D]' : ''}`}
        onClick={() => toggleWidget('organic')}
        title="Chuyển sang chế độ Vẽ công thức hữu cơ (Alt + O)"
      >
        <Hexagon size={16} /> Hữu cơ
      </button>
      <span className="mx-1 h-5 w-px bg-[#3E4A44]" />
      <button
        className={`${btn} ${showFrame169 ? 'bg-[#B83227] text-[#F5F3EE] hover:bg-[#99261D]' : ''}`}
        onClick={toggleFrame169}
        title="Khung 16:9"
      >
        <Frame size={18} /> 16:9
      </button>
      <button className={btn} onClick={toggleBackground} title="Đổi nền">
        {background === 'white' ? <Moon size={18} className="text-[#C8925A]" /> : <Sun size={18} className="text-[#C8925A]" />}
        {background === 'white' ? 'Bảng đen' : 'Nền trắng'}
      </button>
      <PagePatternButton align="up" />
      <ColorPaletteButton align="up" />
      <span className="mx-1 h-5 w-px bg-[#3E4A44]" />
      <WidgetButtons variant="dark" />
      <span className="mx-1 h-5 w-px bg-[#3E4A44]" />
      <button className={btn} onClick={() => setMode('prep')} title="Ctrl + Tab">
        <PencilRuler size={18} /> Soạn bài
      </button>
    </div>
  )
}

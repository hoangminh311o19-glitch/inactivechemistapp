import { ChevronLeft, ChevronRight, Frame, Moon, PencilRuler, Sun } from 'lucide-react'
import { useAppStore } from '../../store/useAppStore'
import WidgetButtons from '../widgets/WidgetButtons'

const btn =
  'flex h-9 items-center justify-center gap-1.5 rounded-lg px-3 text-sm text-white transition hover:bg-white/20 disabled:opacity-30 disabled:hover:bg-transparent'

export default function FloatingDock() {
  const { pages, currentPageId, showFrame169, background } = useAppStore()
  const toggleFrame169 = useAppStore((s) => s.toggleFrame169)
  const toggleBackground = useAppStore((s) => s.toggleBackground)
  const stepPage = useAppStore((s) => s.stepPage)
  const setMode = useAppStore((s) => s.setMode)

  const index = pages.findIndex((p) => p.id === currentPageId)

  return (
    <div className="pointer-events-auto absolute bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-1 rounded-2xl bg-slate-900/85 p-1.5 shadow-xl backdrop-blur">
      <button className={btn} onClick={() => stepPage(-1)} disabled={index <= 0} title="Trang trước">
        <ChevronLeft size={18} />
      </button>
      <span className="min-w-14 text-center text-xs text-slate-300">
        {index + 1} / {pages.length}
      </span>
      <button
        className={btn}
        onClick={() => stepPage(1)}
        disabled={index >= pages.length - 1}
        title="Trang sau"
      >
        <ChevronRight size={18} />
      </button>
      <span className="mx-1 h-5 w-px bg-white/20" />
      <button
        className={`${btn} ${showFrame169 ? 'bg-white/25' : ''}`}
        onClick={toggleFrame169}
        title="Khung 16:9"
      >
        <Frame size={18} /> 16:9
      </button>
      <button className={btn} onClick={toggleBackground} title="Đổi nền">
        {background === 'white' ? <Moon size={18} /> : <Sun size={18} />}
        {background === 'white' ? 'Bảng đen' : 'Nền trắng'}
      </button>
      <span className="mx-1 h-5 w-px bg-white/20" />
      <WidgetButtons variant="dark" />
      <span className="mx-1 h-5 w-px bg-white/20" />
      <button className={btn} onClick={() => setMode('prep')} title="Ctrl + Tab">
        <PencilRuler size={18} /> Soạn bài
      </button>
    </div>
  )
}

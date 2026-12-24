import { lazy, Suspense, useEffect } from 'react'
import { ChevronRight } from 'lucide-react'
import { selectAllBoardElements } from './components/canvas/boardApi'
import DrawingCanvas from './components/canvas/DrawingCanvas'
import PenGallery from './components/canvas/PenGallery'
import Sidebar from './components/prep-mode/Sidebar'
import TopToolbar from './components/prep-mode/TopToolbar'
import FloatingDock from './components/teach-mode/FloatingDock'
import FrameOverlay from './components/teach-mode/FrameOverlay'
import WidgetHost from './components/widgets/WidgetHost'
import { useAppStore } from './store/useAppStore'

const OrganicCanvasOverlay = lazy(() => import('./components/widgets/OrganicCanvasOverlay'))

export default function App() {
  const mode = useAppStore((s) => s.mode)
  const currentPageId = useAppStore((s) => s.currentPageId)
  const showFrame169 = useAppStore((s) => s.showFrame169)
  const sidebarCollapsed = useAppStore((s) => s.sidebarCollapsed)
  const organicOpen = useAppStore((s) => s.widget === 'organic')
  const toggleMode = useAppStore((s) => s.toggleMode)
  const toggleSidebar = useAppStore((s) => s.toggleSidebar)

  // Phím tắt toàn cục:
  // - Ctrl + Tab: chuyển Prep <-> Teach
  // - Ctrl + A: chỉ chọn toàn bộ phần tử trên mặt bảng (không bôi đen chữ UI của app)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.key === 'Tab') {
        e.preventDefault()
        toggleMode()
        return
      }
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'a') {
        const target = e.target as HTMLElement | null
        const inInput = Boolean(
          target &&
            (target.tagName === 'INPUT' ||
              target.tagName === 'TEXTAREA' ||
              target.tagName === 'SELECT' ||
              target.isContentEditable),
        )
        if (inInput) return
        if (useAppStore.getState().widget === null) {
          e.preventDefault()
          selectAllBoardElements()
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [toggleMode])

  const teach = mode === 'teach'

  // Canvas luôn nằm cùng vị trí trong cây React => đổi mode không làm mất nét vẽ đang dở.
  return (
    <div className="flex h-full flex-col bg-[#232B27] text-[#F5F3EE]">
      {!teach && <TopToolbar />}
      <div className="flex min-h-0 flex-1">
        {!teach && !sidebarCollapsed && <Sidebar />}
        <main className="relative min-w-0 flex-1">
          {!teach && sidebarCollapsed && (
            <button
              type="button"
              onClick={toggleSidebar}
              title="Hiện thanh bên trái (Sổ tay & Trang)"
              className="pointer-events-auto absolute top-1/2 left-0 z-40 flex h-12 w-5 -translate-y-1/2 items-center justify-center rounded-r-lg border border-l-0 border-[#3E4A44] bg-[#2D3732] text-[#C8925A] shadow-lg transition hover:w-6 hover:bg-[#3E4A44] hover:text-[#F5F3EE]"
            >
              <ChevronRight size={14} />
            </button>
          )}
          <DrawingCanvas key={currentPageId} pageId={currentPageId} />
          {!organicOpen && <PenGallery />}
          {organicOpen && (
            <Suspense fallback={null}>
              <OrganicCanvasOverlay />
            </Suspense>
          )}
          {teach && showFrame169 && <FrameOverlay />}
          {teach && <FloatingDock />}
        </main>
      </div>
      <WidgetHost />
    </div>
  )
}

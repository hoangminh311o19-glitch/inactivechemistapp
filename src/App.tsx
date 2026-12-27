import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { ChevronRight, Eye, HelpCircle } from 'lucide-react'
import { focusPageCenter, isBoardTextEditing, redoBoard, selectAllBoardElements, undoBoard } from './components/canvas/boardApi'
import DrawingCanvas from './components/canvas/DrawingCanvas'
import PenGallery from './components/canvas/PenGallery'
import Sidebar from './components/prep-mode/Sidebar'
import TopToolbar from './components/prep-mode/TopToolbar'
import FloatingDock from './components/teach-mode/FloatingDock'
import FrameOverlay from './components/teach-mode/FrameOverlay'
import HelpModal from './components/widgets/HelpModal'
import WidgetHost from './components/widgets/WidgetHost'
import { useAppStore } from './store/useAppStore'

const OrganicCanvasOverlay = lazy(() => import('./components/widgets/OrganicCanvasOverlay'))

const COMPACT_SIDEBAR_BP = 1040
const RESTORE_SIDEBAR_BP = 1080
const TOOLBAR_FULL_WIDTH = 1180

export default function App() {
  const mode = useAppStore((s) => s.mode)
  const currentPageId = useAppStore((s) => s.currentPageId)
  const showFrame169 = useAppStore((s) => s.showFrame169)
  const sidebarCollapsed = useAppStore((s) => s.sidebarCollapsed)
  const teachBarsHidden = useAppStore((s) => s.teachBarsHidden)
  const organicOpen = useAppStore((s) => s.widget === 'organic')
  const toggleMode = useAppStore((s) => s.toggleMode)
  const toggleSidebar = useAppStore((s) => s.toggleSidebar)
  const setSidebarCollapsed = useAppStore((s) => s.setSidebarCollapsed)
  const toggleTeachBarsHidden = useAppStore((s) => s.toggleTeachBarsHidden)

  const mainRef = useRef<HTMLElement>(null)
  const autoCollapsedRef = useRef(false)
  const prevMainSizeRef = useRef<{ width: number; height: number } | null>(null)
  const firstSidebarEffectRef = useRef(true)
  const mountTimeRef = useRef(performance.now())
  const [showHelp, setShowHelp] = useState(false)

  // Tự động scale các thanh công cụ, tự ẩn Sidebar khi thu nhỏ cửa sổ và căn giữa trang
  useEffect(() => {
    let resizeTimer: number | undefined

    const applyResponsiveScale = () => {
      const w = window.innerWidth
      const scale = w >= TOOLBAR_FULL_WIDTH ? 1 : Math.max(0.7, Math.min(1, Number((w / TOOLBAR_FULL_WIDTH).toFixed(3))))
      document.documentElement.style.setProperty('--toolbar-scale', String(scale))
    }

    const syncSidebarForWidth = () => {
      const w = window.innerWidth
      const collapsed = useAppStore.getState().sidebarCollapsed
      if (w < COMPACT_SIDEBAR_BP && !collapsed) {
        autoCollapsedRef.current = true
        setSidebarCollapsed(true)
      } else if (w >= RESTORE_SIDEBAR_BP && collapsed && autoCollapsedRef.current) {
        autoCollapsedRef.current = false
        setSidebarCollapsed(false)
      }
    }

    applyResponsiveScale()
    syncSidebarForWidth()
    if (mainRef.current) {
      prevMainSizeRef.current = {
        width: mainRef.current.clientWidth,
        height: mainRef.current.clientHeight,
      }
    }

    const onResize = () => {
      const prevSize = prevMainSizeRef.current ?? undefined
      applyResponsiveScale()
      syncSidebarForWidth()
      window.clearTimeout(resizeTimer)
      resizeTimer = window.setTimeout(() => {
        requestAnimationFrame(() => {
          // Không ghi đè vị trí cuộn/zoom vừa khôi phục khi cửa sổ maximize lúc mới mở app (< 800ms)
          if (performance.now() - mountTimeRef.current >= 800) {
            focusPageCenter(prevSize)
          }
          if (mainRef.current) {
            prevMainSizeRef.current = {
              width: mainRef.current.clientWidth,
              height: mainRef.current.clientHeight,
            }
          }
        })
      }, 140)
    }

    window.addEventListener('resize', onResize)
    return () => {
      window.removeEventListener('resize', onResize)
      window.clearTimeout(resizeTimer)
    }
  }, [setSidebarCollapsed])

  // Khi Sidebar ẩn/hiện (tự động hoặc bấm nút), đợi layout cập nhật rồi căn lại giữa trang
  useEffect(() => {
    if (firstSidebarEffectRef.current) {
      firstSidebarEffectRef.current = false
      return
    }
    const prevSize = prevMainSizeRef.current ?? undefined
    const raf1 = requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        focusPageCenter(prevSize)
        if (mainRef.current) {
          prevMainSizeRef.current = {
            width: mainRef.current.clientWidth,
            height: mainRef.current.clientHeight,
          }
        }
      })
    })
    return () => cancelAnimationFrame(raf1)
  }, [sidebarCollapsed])

  // Phím tắt toàn cục:
  // - Ctrl + Tab: chuyển Prep <-> Teach
  // - Ctrl + A: chỉ chọn toàn bộ phần tử trên mặt bảng (không bôi đen chữ UI của app)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'F1') {
        e.preventDefault()
        setShowHelp((v) => !v)
        return
      }
      if ((e.key === 'F2' || (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'h')) && useAppStore.getState().mode === 'teach') {
        e.preventDefault()
        toggleTeachBarsHidden()
        return
      }
      if (e.key === 'Escape' && showHelp) {
        setShowHelp(false)
        return
      }
      if (e.ctrlKey && e.key === 'Tab') {
        e.preventDefault()
        toggleMode()
        return
      }
      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        const lower = e.key.toLowerCase()
        const target = e.target as HTMLElement | null
        const inInput = Boolean(
          target &&
            (target.tagName === 'INPUT' ||
              target.tagName === 'TEXTAREA' ||
              target.tagName === 'SELECT' ||
              target.isContentEditable),
        )
        if (!inInput && !showHelp && useAppStore.getState().widget === null && !isBoardTextEditing()) {
          if (lower === 'a' && !e.shiftKey) {
            e.preventDefault()
            selectAllBoardElements()
            return
          }
          if (lower === 'z' && !e.shiftKey) {
            e.preventDefault()
            e.stopPropagation()
            undoBoard()
            return
          }
          if ((lower === 'y' && !e.shiftKey) || (lower === 'z' && e.shiftKey)) {
            e.preventDefault()
            e.stopPropagation()
            redoBoard()
            return
          }
        }
      }
    }
    window.addEventListener('keydown', onKey, { capture: true })
    return () => window.removeEventListener('keydown', onKey, { capture: true })
  }, [toggleMode, showHelp])

  const teach = mode === 'teach'
  const hideTeachBars = teach && teachBarsHidden

  // Canvas luôn nằm cùng vị trí trong cây React => đổi mode không làm mất nét vẽ đang dở.
  return (
    <div className="flex h-full flex-col bg-[#232B27] text-[#F5F3EE]">
      {!teach && <TopToolbar />}
      <div className="flex min-h-0 flex-1">
        {!teach && !sidebarCollapsed && <Sidebar />}
        <main ref={mainRef} className={`relative min-w-0 flex-1 ${hideTeachBars ? 'teach-bars-hidden' : ''}`}>
          {!teach && sidebarCollapsed && (
            <button
              type="button"
              onClick={() => {
                autoCollapsedRef.current = false
                toggleSidebar()
              }}
              title="Hiện thanh bên trái (Sổ tay & Trang)"
              className="pointer-events-auto absolute top-1/2 left-0 z-40 flex h-12 w-5 -translate-y-1/2 items-center justify-center rounded-r-lg border border-l-0 border-[#3E4A44] bg-[#2D3732] text-[#C8925A] shadow-lg transition hover:w-6 hover:bg-[#3E4A44] hover:text-[#F5F3EE]"
            >
              <ChevronRight size={14} />
            </button>
          )}
          <DrawingCanvas key={currentPageId} pageId={currentPageId} />
          {!organicOpen && !hideTeachBars && <PenGallery />}
          {organicOpen && (
            <Suspense fallback={null}>
              <OrganicCanvasOverlay />
            </Suspense>
          )}
          {teach && showFrame169 && <FrameOverlay />}
          {teach && !hideTeachBars && <FloatingDock />}
          {hideTeachBars && (
            <button
              type="button"
              onClick={toggleTeachBarsHidden}
              title="Hiện lại thanh vẽ & thanh công cụ Giảng dạy (F2 hoặc Alt + H)"
              className="pointer-events-auto absolute right-12 bottom-3 z-50 flex items-center gap-1.5 rounded-lg border border-[#3E4A44] bg-[#2D3732]/85 px-2.5 py-1.5 text-xs font-medium text-[#C8925A] opacity-65 shadow-lg backdrop-blur-sm transition hover:border-[#C8925A] hover:bg-[#3E4A44] hover:text-[#F5F3EE] hover:opacity-100"
            >
              <Eye size={14} /> Hiện thanh công cụ
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowHelp(true)}
            title="Hướng dẫn sử dụng & Phím tắt Inactive Chemist (F1)"
            className={`pointer-events-auto absolute right-3 bottom-3 z-40 flex h-8 w-8 items-center justify-center rounded-lg border border-[#3E4A44] bg-[#2D3732] text-[#C8925A] shadow-lg transition hover:border-[#C8925A] hover:bg-[#3E4A44] hover:text-[#F5F3EE] ${
              hideTeachBars ? 'opacity-50 hover:opacity-100' : ''
            }`}
          >
            <HelpCircle size={16} />
          </button>
        </main>
      </div>
      <WidgetHost />
      {showHelp && <HelpModal onClose={() => setShowHelp(false)} />}
    </div>
  )
}

import { useEffect } from 'react'
import DrawingCanvas from './components/canvas/DrawingCanvas'
import Sidebar from './components/prep-mode/Sidebar'
import TopToolbar from './components/prep-mode/TopToolbar'
import FloatingDock from './components/teach-mode/FloatingDock'
import FrameOverlay from './components/teach-mode/FrameOverlay'
import OrganicCanvasOverlay from './components/widgets/OrganicCanvasOverlay'
import WidgetHost from './components/widgets/WidgetHost'
import { useAppStore } from './store/useAppStore'

export default function App() {
  const mode = useAppStore((s) => s.mode)
  const currentPageId = useAppStore((s) => s.currentPageId)
  const showFrame169 = useAppStore((s) => s.showFrame169)
  const organicOpen = useAppStore((s) => s.widget === 'organic')
  const toggleMode = useAppStore((s) => s.toggleMode)

  // Phím tắt Ctrl + Tab: chuyển Prep <-> Teach
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.key === 'Tab') {
        e.preventDefault()
        toggleMode()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [toggleMode])

  const teach = mode === 'teach'

  // Canvas luôn nằm cùng vị trí trong cây React => đổi mode không làm mất nét vẽ đang dở.
  return (
    <div className="flex h-full flex-col">
      {!teach && <TopToolbar />}
      <div className="flex min-h-0 flex-1">
        {!teach && <Sidebar />}
        <main className="relative min-w-0 flex-1">
          <DrawingCanvas key={currentPageId} pageId={currentPageId} />
          {organicOpen && <OrganicCanvasOverlay />}
          {teach && showFrame169 && <FrameOverlay />}
          {teach && <FloatingDock />}
        </main>
      </div>
      <WidgetHost />
    </div>
  )
}

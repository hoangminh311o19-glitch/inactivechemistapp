import { StrictMode, useEffect, Suspense, lazy } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { useAppStore } from './store/useAppStore'

type ActiveWidget = 'periodic' | 'formula' | 'labware' | 'organic' | 'calculator' | null

const PeriodicTableModal = lazy(() => import('./components/widgets/PeriodicTableModal'))
const ChemFormulaModal = lazy(() => import('./components/widgets/ChemFormulaModal'))
const LabwareLibrary = lazy(() => import('./components/widgets/LabwareLibrary'))
const OrganicCanvasOverlay = lazy(() => import('./components/widgets/OrganicCanvasOverlay'))
const CasioCalculatorModal = lazy(() => import('./components/widgets/calculator/CasioCalculatorModal'))

interface WebViewHost {
  postMessage: (msg: unknown) => void
  addEventListener: (type: 'message', listener: (ev: { data: unknown }) => void) => void
  removeEventListener: (type: 'message', listener: (ev: { data: unknown }) => void) => void
}

function getHost(): WebViewHost | null {
  const w = window as unknown as { chrome?: { webview?: WebViewHost } }
  return w.chrome?.webview ?? null
}

function WidgetsBridgeApp() {
  const widget = useAppStore((s) => s.widget)
  const background = useAppStore((s) => s.background)
  const isDark = background === 'chalkboard'
  const isStandalone = new URLSearchParams(window.location.search).get('standalone') === '1'

  // Preload all 4 widgets in idle time so switching is 0ms inside WinUI 3 WebView2
  useEffect(() => {
    const id = window.setTimeout(() => {
      void import('./components/widgets/ChemFormulaModal')
      void import('./components/widgets/LabwareLibrary')
      void import('./components/widgets/PeriodicTableModal')
      void import('./components/widgets/OrganicCanvasOverlay')
      void import('./components/widgets/calculator/CasioCalculatorModal')
    }, 300)
    return () => window.clearTimeout(id)
  }, [])

  // Listen to commands from WinUI 3 host: { type: 'open', widget, dark }
  useEffect(() => {
    const host = getHost()
    const onMsg = (ev: { data: unknown }) => {
      const msg = ev.data as { type?: string; widget?: ActiveWidget; dark?: boolean } | null
      if (!msg || typeof msg !== 'object') return
      if (msg.type === 'open') {
        useAppStore.setState({
          background: msg.dark ? 'chalkboard' : 'white',
          widget: msg.widget ?? null,
        })
      } else if (msg.type === 'close') {
        useAppStore.setState({ widget: null })
      } else if (msg.type === 'theme') {
        useAppStore.setState({ background: msg.dark ? 'chalkboard' : 'white' })
      }
    }
    host?.addEventListener('message', onMsg)

    const params = new URLSearchParams(window.location.search)
    const initial = params.get('widget') as ActiveWidget
    if (initial) useAppStore.setState({ widget: initial })

    host?.postMessage({ type: 'ready' })
    return () => host?.removeEventListener('message', onMsg)
  }, [])

  useEffect(() => {
    if (widget === null) {
      getHost()?.postMessage({ type: 'closed' })
    }
  }, [widget])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        useAppStore.setState({ widget: null })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Organic editor adapts dynamically to white paper (black strokes) vs chalkboard (chalk-white strokes)
  const containerBg =
    widget === 'organic'
      ? isDark
        ? 'bg-[#232B27] text-[#F5F3EE]'
        : 'bg-white text-[#111111]'
      : 'bg-[#1B221F] text-[#F5F3EE]'

  return (
    <div className={`w-screen h-screen overflow-hidden relative transition-colors ${containerBg}`}>
      <Suspense fallback={<div className="p-6 text-sm text-[#B9C0BC]">Đang tải công cụ Hóa học…</div>}>
        {widget === 'periodic' && <PeriodicTableModal />}
        {widget === 'formula' && <ChemFormulaModal />}
        {widget === 'labware' && <LabwareLibrary />}
        {widget === 'organic' && <OrganicCanvasOverlay />}
        {widget === 'calculator' && <CasioCalculatorModal standalone={isStandalone} />}
      </Suspense>

      {widget === 'organic' && (
        <div className="fixed bottom-3 left-3 z-[9999] flex items-center gap-1 rounded-lg border border-[#3E4A44] bg-[#2D3732]/95 p-1 shadow-lg text-xs text-[#F5F3EE]">
          <button
            type="button"
            onClick={() => useAppStore.setState({ background: 'white' })}
            className={`px-2.5 py-1 rounded-md transition ${!isDark ? 'bg-[#B83227] text-white font-medium' : 'hover:bg-[#3E4A44]'}`}
            title="Nền trắng · nét đen"
          >
            Nền trắng
          </button>
          <button
            type="button"
            onClick={() => useAppStore.setState({ background: 'chalkboard' })}
            className={`px-2.5 py-1 rounded-md transition ${isDark ? 'bg-[#B83227] text-white font-medium' : 'hover:bg-[#3E4A44]'}`}
            title="Bảng đen · nét phấn trắng"
          >
            Bảng đen
          </button>
        </div>
      )}
    </div>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <WidgetsBridgeApp />
  </StrictMode>,
)

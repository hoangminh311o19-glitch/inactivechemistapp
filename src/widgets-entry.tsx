import { StrictMode, useEffect, useRef, Suspense, lazy } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { useAppStore } from './store/useAppStore'

export type ActiveWidget = 'periodic' | 'formula' | 'labware' | 'organic' | 'calculator' | null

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
  if (typeof window === 'undefined') return null
  const w = window as unknown as { chrome?: { webview?: WebViewHost } }
  return w.chrome?.webview ?? null
}

const VALID_WIDGETS = new Set<NonNullable<ActiveWidget>>([
  'periodic',
  'formula',
  'labware',
  'organic',
  'calculator',
])

export function parseInitialWidgetSearch(search: string): {
  initialWidget: ActiveWidget
  isStandalone: boolean
} {
  const params = new URLSearchParams(search)
  const raw = params.get('widget') as NonNullable<ActiveWidget> | null
  return {
    initialWidget: raw && VALID_WIDGETS.has(raw) ? raw : null,
    isStandalone: params.get('standalone') === '1',
  }
}

export function shouldNotifyHostClosed(
  prevWidget: ActiveWidget,
  nextWidget: ActiveWidget,
): boolean {
  return prevWidget !== null && nextWidget === null
}

const { initialWidget: INITIAL_WIDGET, isStandalone: IS_STANDALONE } = parseInitialWidgetSearch(
  typeof window !== 'undefined' ? (window.location?.search ?? '') : '',
)

if (INITIAL_WIDGET !== null) {
  useAppStore.setState({ widget: INITIAL_WIDGET })
}

export function WidgetsBridgeApp() {
  const widget = useAppStore((s) => s.widget)
  const background = useAppStore((s) => s.background)
  const isDark = background === 'chalkboard'
  const prevWidgetRef = useRef<ActiveWidget>(widget)

  // Preload all widgets in idle time so switching is 0ms inside WinUI 3 WebView2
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
    host?.postMessage({ type: 'ready' })
    return () => host?.removeEventListener('message', onMsg)
  }, [])

  useEffect(() => {
    const prev = prevWidgetRef.current
    prevWidgetRef.current = widget
    if (shouldNotifyHostClosed(prev, widget)) {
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
        {widget === 'calculator' && <CasioCalculatorModal standalone={IS_STANDALONE} />}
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

const rootEl =
  typeof document !== 'undefined' && typeof document.getElementById === 'function'
    ? document.getElementById('root')
    : null

if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <WidgetsBridgeApp />
    </StrictMode>,
  )
}

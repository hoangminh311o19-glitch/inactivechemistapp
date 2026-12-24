import { lazy, Suspense, useEffect } from 'react'
import { useAppStore } from '../../store/useAppStore'
import LabwareInspector from './LabwareInspector'

const PeriodicTableModal = lazy(() => import('./PeriodicTableModal'))
const ChemFormulaModal = lazy(() => import('./ChemFormulaModal'))
const StickerDrawer = lazy(() => import('./StickerDrawer'))
const LabwareLibrary = lazy(() => import('./LabwareLibrary'))

/** Render các widget đang mở + phím tắt toàn cục (Ctrl+P, Alt+O, Esc). Gắn một lần ở App. */
export default function WidgetHost() {
  const widget = useAppStore((s) => s.widget)
  const toggleWidget = useAppStore((s) => s.toggleWidget)
  const closeWidget = useAppStore((s) => s.closeWidget)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'p') {
        e.preventDefault()
        toggleWidget('periodic')
      } else if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'o') {
        e.preventDefault()
        toggleWidget('organic')
      } else if (e.key === 'Escape' && useAppStore.getState().widget) {
        closeWidget()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [toggleWidget, closeWidget])

  return (
    <>
      <Suspense fallback={null}>
        {widget === 'periodic' && <PeriodicTableModal />}
        {(widget === 'formula' || widget === 'subscript') && (
          <ChemFormulaModal initialTab={widget === 'subscript' ? 'unicode' : 'katex'} />
        )}
        {widget === 'stickers' && <StickerDrawer />}
        {widget === 'labware' && <LabwareLibrary />}
      </Suspense>
      <LabwareInspector />
    </>
  )
}

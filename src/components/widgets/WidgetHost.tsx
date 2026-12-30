import { lazy, Suspense, useEffect } from 'react'
import { useAppStore } from '../../store/useAppStore'
import LabwareInspector from './LabwareInspector'

const loadPeriodic = () => import('./PeriodicTableModal')
const loadFormula = () => import('./ChemFormulaModal')
const loadLabware = () => import('./LabwareLibrary')
const loadCalculator = () => import('./calculator/CasioCalculatorModal')

const PeriodicTableModal = lazy(loadPeriodic)
const ChemFormulaModal = lazy(loadFormula)
const LabwareLibrary = lazy(loadLabware)
const CasioCalculatorModal = lazy(loadCalculator)

/** Render các widget đang mở + phím tắt toàn cục (Ctrl+P, Alt+O, Alt+M, Esc). Gắn một lần ở App. */
export default function WidgetHost() {
  const widget = useAppStore((s) => s.widget)
  const toggleWidget = useAppStore((s) => s.toggleWidget)
  const closeWidget = useAppStore((s) => s.closeWidget)

  // Nạp trước các chunk modal nhẹ trong lúc rảnh (idle) để khi bấm Công thức / Dụng cụ mở ra tức thì (0ms)
  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadFormula()
      void loadLabware()
      void loadPeriodic()
      void loadCalculator()
    }, 1500)
    return () => window.clearTimeout(id)
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'p') {
        e.preventDefault()
        toggleWidget('periodic')
      } else if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'o') {
        e.preventDefault()
        toggleWidget('organic')
      } else if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'm') {
        e.preventDefault()
        toggleWidget('calculator')
      } else if (e.key === 'Escape' && !e.defaultPrevented && useAppStore.getState().widget) {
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
        {widget === 'formula' && <ChemFormulaModal />}
        {widget === 'labware' && <LabwareLibrary />}
        {widget === 'calculator' && <CasioCalculatorModal />}
      </Suspense>
      <LabwareInspector />
    </>
  )
}

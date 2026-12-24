import { FlaskConical, Presentation } from 'lucide-react'
import { useAppStore } from '../../store/useAppStore'
import WidgetButtons from '../widgets/WidgetButtons'

export default function TopToolbar() {
  const notebooks = useAppStore((s) => s.notebooks)
  const activeNotebookId = useAppStore((s) => s.activeNotebookId)
  const pages = useAppStore((s) => s.pages)
  const currentPageId = useAppStore((s) => s.currentPageId)
  const setMode = useAppStore((s) => s.setMode)
  const notebookName = notebooks.find((nb) => nb.id === activeNotebookId)?.name
  const title = pages.find((p) => p.id === currentPageId)?.title

  return (
    <header className="flex h-12 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-4">
      <div className="flex items-center gap-2 font-semibold text-slate-800">
        <FlaskConical size={20} className="text-indigo-600" />
        Chem Teacher
        <span className="ml-3 text-sm font-normal text-slate-500">
          {notebookName ? `${notebookName} · ` : 'Soạn bài · '}
          {title}
        </span>
      </div>
      <div className="flex items-center gap-3">
        <WidgetButtons variant="light" />
        <button
        onClick={() => setMode('teach')}
        title="Ctrl + Tab"
        className="flex items-center gap-2 rounded-md bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-700"
      >
        <Presentation size={16} /> Chuyển sang Giảng dạy
      </button>
      </div>
    </header>
  )
}

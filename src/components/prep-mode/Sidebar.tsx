import { FileText, FileUp, Plus, ScanText } from 'lucide-react'
import { useAppStore } from '../../store/useAppStore'

export default function Sidebar() {
  const pages = useAppStore((s) => s.pages)
  const currentPageId = useAppStore((s) => s.currentPageId)
  const selectPage = useAppStore((s) => s.selectPage)
  const addPage = useAppStore((s) => s.addPage)

  return (
    <aside className="flex w-60 shrink-0 flex-col border-r border-slate-200 bg-slate-50">
      <div className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
        Trang / Bài học
      </div>
      <ul className="flex-1 space-y-1 overflow-y-auto px-2">
        {pages.map((p) => (
          <li key={p.id}>
            <button
              onClick={() => selectPage(p.id)}
              className={`flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm ${
                p.id === currentPageId
                  ? 'bg-indigo-100 font-medium text-indigo-700'
                  : 'text-slate-700 hover:bg-slate-200'
              }`}
            >
              <FileText size={16} />
              {p.title}
            </button>
          </li>
        ))}
      </ul>
      <div className="space-y-2 border-t border-slate-200 p-3">
        <button
          onClick={addPage}
          className="flex w-full items-center justify-center gap-2 rounded-md bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-700"
        >
          <Plus size={16} /> Thêm trang mới
        </button>
        <button
          disabled
          title="Sắp ra mắt"
          className="flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-400"
        >
          <FileUp size={16} /> Import PDF
        </button>
        <button
          disabled
          title="Sắp ra mắt"
          className="flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-400"
        >
          <ScanText size={16} /> OCR to Word
        </button>
      </div>
    </aside>
  )
}

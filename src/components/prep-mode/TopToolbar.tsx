import { useState } from 'react'
import { Check, Hexagon, Loader2, Moon, PenTool, Presentation, Save, Sun, Wand2 } from 'lucide-react'
import { useAppStore } from '../../store/useAppStore'
import { activateBoardTool } from '../canvas/boardApi'
import ColorPaletteButton from '../widgets/ColorPaletteButton'
import PagePatternButton from '../widgets/PagePatternButton'
import WidgetButtons from '../widgets/WidgetButtons'
import { renderPdfAnnotationOverlays } from './exportPagePng'

export default function TopToolbar() {
  const notebookName = useAppStore((s) => s.notebooks.find((nb) => nb.id === s.activeNotebookId)?.name ?? '')
  const title = useAppStore((s) => s.pages.find((p) => p.id === s.currentPageId)?.title ?? '')
  const sourcePdfPath = useAppStore((s) => s.pages.find((p) => p.id === s.currentPageId)?.sourcePdfPath ?? '')
  const canOverwritePdf = useAppStore((s) => {
    const p = s.pages.find((pg) => pg.id === s.currentPageId)
    return Boolean(p?.sourcePdfPath && p.hasWhiteMargin === false && (p.sourcePdfPages?.length ?? 0) > 0)
  })
  const background = useAppStore((s) => s.background)
  const widget = useAppStore((s) => s.widget)
  const activeBoardTool = useAppStore((s) => s.activeBoardTool)
  const toggleBackground = useAppStore((s) => s.toggleBackground)
  const toggleWidget = useAppStore((s) => s.toggleWidget)
  const closeWidget = useAppStore((s) => s.closeWidget)
  const setMode = useAppStore((s) => s.setMode)

  const isOrganic = widget === 'organic'
  const isLaser = !isOrganic && activeBoardTool === 'laser'

  const [savingPdf, setSavingPdf] = useState(false)
  const [saveNotice, setSaveNotice] = useState<{ ok: boolean; text: string } | null>(null)

  const handleOverwritePdf = async () => {
    const state = useAppStore.getState()
    const currentPage = state.pages.find((p) => p.id === state.currentPageId)
    if (!currentPage?.sourcePdfPath || !window.desktop?.overwritePdf) return
    setSavingPdf(true)
    setSaveNotice(null)
    try {
      const overlays = await renderPdfAnnotationOverlays(currentPage)
      if (overlays.length === 0) {
        setSaveNotice({ ok: false, text: 'Chưa có nét vẽ / ghi chú mới nào để lưu vào PDF gốc.' })
        return
      }
      const res = await window.desktop.overwritePdf({
        sourcePdfPath: currentPage.sourcePdfPath,
        overlays,
      })
      setSaveNotice({
        ok: true,
        text: `Đã lưu đè vào PDF gốc (${res.updatedPages ?? overlays.length} trang)!`,
      })
      setTimeout(() => setSaveNotice(null), 4000)
    } catch (err) {
      setSaveNotice({ ok: false, text: err instanceof Error ? err.message : String(err) })
    } finally {
      setSavingPdf(false)
    }
  }

  return (
    <header className="relative flex h-12 shrink-0 items-center justify-between gap-2 border-b border-[#3E4A44] bg-[#2D3732] px-3 text-[#F5F3EE]">
      <div className="flex min-w-0 items-center gap-2">
        <span className="hidden truncate text-sm font-medium text-[#F5F3EE] xl:inline">
          {notebookName ? `${notebookName}` : 'Soạn bài'}
        </span>
        <span className="hidden text-[#3E4A44] xl:inline">/</span>
        <span className="max-w-36 truncate text-xs text-[#B9C0BC] xl:text-sm">{title}</span>

        {/* Segmented Toggle rõ ràng: Bảng viết / PDF <-> Vẽ công thức hữu cơ */}
        <div
          role="tablist"
          aria-label="Chế độ vẽ"
          className="ml-1 flex shrink-0 items-center rounded-lg border border-[#3E4A44] bg-[#232B27] p-0.5 text-xs"
        >
          <button
            type="button"
            role="tab"
            aria-selected={!isOrganic}
            onClick={() => {
              if (isOrganic) closeWidget()
            }}
            title="Chế độ Bảng viết tự do / Giải đề PDF"
            className={`flex h-7 items-center gap-1.5 rounded-md px-2.5 font-medium transition ${
              !isOrganic
                ? 'bg-[#3E4A44] text-[#F5F3EE] shadow-sm'
                : 'text-[#B9C0BC] hover:text-[#F5F3EE]'
            }`}
          >
            <PenTool size={13} className={!isOrganic ? 'text-[#C8925A]' : ''} />
            <span>Bảng viết / PDF</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={isOrganic}
            onClick={() => {
              if (!isOrganic) toggleWidget('organic')
            }}
            title="Chế độ Vẽ công thức hữu cơ (Alt + O)"
            className={`flex h-7 items-center gap-1.5 rounded-md px-2.5 font-medium transition ${
              isOrganic
                ? 'bg-[#B83227] text-[#F5F3EE] shadow-sm'
                : 'text-[#B9C0BC] hover:bg-[#3E4A44]/60 hover:text-[#F5F3EE]'
            }`}
          >
            <Hexagon size={13} />
            <span>Vẽ công thức hữu cơ</span>
          </button>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        {canOverwritePdf && (
          <button
            type="button"
            onClick={() => void handleOverwritePdf()}
            disabled={savingPdf}
            title={`Lưu đè trực tiếp các nét vẽ & ghi chú vào file PDF gốc: ${sourcePdfPath}`}
            className="flex h-9 items-center gap-1.5 rounded-lg bg-[#B83227] px-2.5 text-xs font-medium text-[#F5F3EE] transition hover:bg-[#99261D] active:bg-[#7F1F18] disabled:opacity-50"
          >
            {savingPdf ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
            <span className="hidden 2xl:inline">Lưu vào PDF gốc</span>
          </button>
        )}

        {/* Laser pointer (K) đưa trực tiếp ra thanh công cụ chính */}
        <button
          type="button"
          onClick={() => {
            if (isOrganic) closeWidget()
            activateBoardTool(isLaser ? 'freedraw' : 'laser')
          }}
          title="Con trỏ Laser chỉ bảng (Phím tắt: K)"
          className={`flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition ${
            isLaser
              ? 'border-[#C8925A] bg-[#B83227] text-[#F5F3EE]'
              : 'border-[#3E4A44] bg-[#232B27] text-[#F5F3EE] hover:border-[#C8925A]'
          }`}
        >
          <Wand2 size={15} className={isLaser ? 'text-[#F5F3EE]' : 'text-[#C8925A]'} />
          <span className="hidden lg:inline">Laser (K)</span>
        </button>

        <WidgetButtons variant="dark" />
        <span className="h-5 w-px bg-[#3E4A44]" />
        <PagePatternButton align="down" />
        <ColorPaletteButton align="down" />
        <button
          onClick={toggleBackground}
          title={background === 'white' ? 'Chuyển bảng sang nền Bảng đen (#232B27)' : 'Chuyển bảng sang nền Trắng'}
          className="flex h-9 items-center gap-1.5 rounded-lg border border-[#3E4A44] bg-[#232B27] px-2.5 text-xs font-medium text-[#F5F3EE] transition hover:border-[#C8925A]"
        >
          {background === 'white' ? <Moon size={15} className="text-[#C8925A]" /> : <Sun size={15} className="text-[#C8925A]" />}
          <span className="hidden xl:inline">{background === 'white' ? 'Bảng đen' : 'Nền trắng'}</span>
        </button>
        <button
          onClick={() => setMode('teach')}
          title="Chuyển sang chế độ Giảng dạy (Ctrl + Tab)"
          className="flex h-9 items-center gap-2 rounded-lg bg-[#4E9A6F] px-3 text-sm font-medium text-[#F5F3EE] transition hover:bg-[#41825d]"
        >
          <Presentation size={16} /> Giảng dạy
        </button>
      </div>

      {saveNotice && (
        <div
          className={`absolute top-13 right-4 z-50 flex max-w-md items-center gap-2 rounded-lg border px-3 py-2 text-xs shadow-xl ${
            saveNotice.ok
              ? 'border-[#4E9A6F] bg-[#2D3732] text-[#F5F3EE]'
              : 'border-[#B83227] bg-[#2D3732] text-[#F5F3EE]'
          }`}
        >
          {saveNotice.ok && <Check size={14} className="shrink-0 text-[#4E9A6F]" />}
          <span>{saveNotice.text}</span>
          <button
            type="button"
            onClick={() => setSaveNotice(null)}
            className="ml-1 text-[#B9C0BC] hover:text-[#F5F3EE]"
          >
            ✕
          </button>
        </div>
      )}
    </header>
  )
}

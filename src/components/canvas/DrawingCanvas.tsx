import { useCallback, useEffect, useMemo, useRef } from 'react'
import { Excalidraw, MainMenu } from '@excalidraw/excalidraw'
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types'
import '@excalidraw/excalidraw/index.css'
import {
  FileDown,
  FileUp,
  FlaskConical,
  Moon,
  RotateCcw,
  Save,
  ScanText,
  Settings,
  Sun,
  Trash2,
} from 'lucide-react'
import { BOARD_BG_PRESETS, FULL_COLOR_PALETTE } from '../../data/colorPalette'
import { useAppStore, type PageScene } from '../../store/useAppStore'
import { centerViewportOnRect, resetBoardCanvas, setBoardApi } from './boardApi'

const SAVE_DEBOUNCE_MS = 500

/**
 * Vùng viết tay Excalidraw cho một trang.
 * Component được mount lại (key = pageId) mỗi khi đổi trang để nạp scene tương ứng.
 */
export default function DrawingCanvas({ pageId }: { pageId: string }) {
  const background = useAppStore((s) => s.background)
  const customBoardBg = useAppStore((s) => s.customBoardBg)
  const pages = useAppStore((s) => s.pages)
  const saveScene = useAppStore((s) => s.saveScene)
  const toggleBackground = useAppStore((s) => s.toggleBackground)
  const setBackground = useAppStore((s) => s.setBackground)
  const setCustomBoardBg = useAppStore((s) => s.setCustomBoardBg)
  const toggleWidget = useAppStore((s) => s.toggleWidget)
  const triggerAppAction = useAppStore((s) => s.triggerAppAction)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const pending = useRef<PageScene | null>(null)
  const centeredRef = useRef(false)

  const currentPage = pages.find((p) => p.id === pageId)
  const canOverwritePdf = Boolean(
    currentPage?.sourcePdfPath &&
      currentPage.hasWhiteMargin === false &&
      (currentPage.sourcePdfPages?.length ?? 0) > 0,
  )

  // Chỉ đọc scene lúc mount: đưa vào Excalidraw dưới dạng initialData, không điều khiển liên tục.
  const initialData = useMemo(() => {
    const scene = useAppStore.getState().pages.find((p) => p.id === pageId)?.scene
    return {
      elements: (scene?.elements ?? []) as never,
      files: (scene?.files ?? {}) as never,
      appState: { viewBackgroundColor: 'transparent' },
    }
  }, [pageId])

  const handleApiReady = useCallback(
    (api: ExcalidrawImperativeAPI) => {
      setBoardApi(api)
      if (centeredRef.current) return
      const page = useAppStore.getState().pages.find((p) => p.id === pageId)
      if (!page?.needsAutoCenter) return
      centeredRef.current = true
      const firstEl = (page.scene?.elements ?? []).find(
        (el): el is { x: number; y: number; width: number; height: number; isDeleted?: boolean } =>
          Boolean(el && typeof el === 'object' && !('isDeleted' in el && (el as { isDeleted?: boolean }).isDeleted)),
      )
      if (firstEl) {
        // Đợi 1 frame để Excalidraw đo chính xác kích thước viewport rồi căn giữa trang 1
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            centerViewportOnRect({
              x: firstEl.x,
              y: firstEl.y,
              width: firstEl.width,
              height: firstEl.height,
            })
            useAppStore.getState().clearAutoCenter(pageId)
          })
        })
      } else {
        useAppStore.getState().clearAutoCenter(pageId)
      }
    },
    [pageId],
  )

  const flush = () => {
    clearTimeout(timer.current)
    if (pending.current) {
      saveScene(pageId, pending.current)
      pending.current = null
    }
  }

  // Lưu nốt dữ liệu còn chờ khi đổi trang / đóng component.
  useEffect(() => () => flush(), []) // eslint-disable-line react-hooks/exhaustive-deps

  // Lưu nốt khi đóng cửa sổ.
  useEffect(() => {
    window.addEventListener('beforeunload', flush)
    return () => window.removeEventListener('beforeunload', flush)
  }) // eslint-disable-line react-hooks/exhaustive-deps

  const handleChange = (elements: readonly unknown[], appState: unknown, files: unknown) => {
    // Đồng bộ công cụ đang chọn (Laser K, Bút 7, Tẩy 0...) lên store để highlight nút trên Toolbar/Dock
    const activeToolType = (appState as { activeTool?: { type?: string } } | null)?.activeTool?.type
    if (activeToolType && activeToolType !== useAppStore.getState().activeBoardTool) {
      useAppStore.getState().setActiveBoardTool(activeToolType)
    }

    // Phát hiện khi người dùng chọn 1 dụng cụ thí nghiệm parametric ReShiki để hiện thanh chỉnh mực nước nổi
    const selMap = (appState as { selectedElementIds?: Record<string, boolean> } | null)?.selectedElementIds
    const selIds = selMap ? Object.keys(selMap).filter((k) => selMap[k]) : []
    const curSel = useAppStore.getState().selectedLabware
    if (selIds.length === 1) {
      const target = (elements as Array<{ id?: string; isDeleted?: boolean; customData?: { labware?: unknown } }>).find(
        (el) => el.id === selIds[0] && !el.isDeleted,
      )
      const lw = target?.customData?.labware
      if (lw && typeof lw === 'object') {
        if (curSel?.elementId !== selIds[0] || JSON.stringify(curSel.state) !== JSON.stringify(lw)) {
          useAppStore.getState().setSelectedLabware({ elementId: selIds[0], state: lw as never })
        }
      } else if (curSel !== null) {
        useAppStore.getState().setSelectedLabware(null)
      }
    } else if (curSel !== null) {
      useAppStore.getState().setSelectedLabware(null)
    }

    const saved = useAppStore.getState().pages.find((p) => p.id === pageId)?.scene
    // onChange cũng bắn khi chỉ đổi selection/scroll; bỏ qua nếu nét vẽ không đổi.
    if (saved && JSON.stringify(saved.elements) === JSON.stringify(elements)) return
    pending.current = { elements, files: files as PageScene['files'] }
    clearTimeout(timer.current)
    timer.current = setTimeout(flush, SAVE_DEBOUNCE_MS)
  }

  const pickBoardBg = (hex: string) => {
    if (hex.toLowerCase() === '#ffffff') {
      setCustomBoardBg(null)
      setBackground('white')
    } else if (hex.toLowerCase() === '#232b27') {
      setCustomBoardBg(null)
      setBackground('chalkboard')
    } else {
      setCustomBoardBg(hex)
    }
  }

  const handleResetCanvas = () => {
    if (!window.confirm('Xóa sạch toàn bộ nét vẽ và nội dung trên trang bảng hiện tại?')) return
    resetBoardCanvas()
    saveScene(pageId, { elements: [], files: {} })
  }

  const bgColor = customBoardBg ?? (background === 'chalkboard' ? '#232B27' : '#ffffff')

  return (
    <div className="chem-canvas h-full w-full" style={{ backgroundColor: bgColor }}>
      <Excalidraw
        initialData={initialData}
        excalidrawAPI={handleApiReady}
        theme={background === 'chalkboard' ? 'dark' : 'light'}
        langCode="vi-VN"
        UIOptions={{
          canvasActions: {
            loadScene: false,
            saveToActiveFile: false,
            saveAsImage: false,
            export: false,
            toggleTheme: false,
            clearCanvas: false,
          },
          tools: { image: true },
        }}
        onChange={handleChange as never}
      >
        <MainMenu>
          <MainMenu.Group title="Inactive Chemist">
            <MainMenu.Item icon={<FileUp size={15} />} onSelect={() => triggerAppAction('import-pdf')}>
              Nhập đề PDF
            </MainMenu.Item>
            <MainMenu.Item icon={<ScanText size={15} />} onSelect={() => triggerAppAction('ocr-word')}>
              OCR sang Word (.docx)
            </MainMenu.Item>
            {canOverwritePdf && (
              <MainMenu.Item icon={<Save size={15} />} onSelect={() => triggerAppAction('overwrite-pdf')}>
                Lưu / Ghi đè file PDF gốc
              </MainMenu.Item>
            )}
            <MainMenu.Item icon={<FileDown size={15} />} onSelect={() => triggerAppAction('export-pdf')}>
              Xuất ảnh / Xuất PDF
            </MainMenu.Item>
            <MainMenu.Item icon={<FlaskConical size={15} />} onSelect={() => toggleWidget('labware')}>
              Dụng cụ ReShiki &amp; Mẫu ChemDraw
            </MainMenu.Item>
          </MainMenu.Group>

          <MainMenu.Separator />

          <MainMenu.Item
            icon={background === 'white' ? <Moon size={15} /> : <Sun size={15} />}
            onSelect={toggleBackground}
          >
            {background === 'white' ? 'Chuyển sang Bảng đen (#232B27)' : 'Chuyển sang Nền Trắng'}
          </MainMenu.Item>

          <MainMenu.ItemCustom>
            <div className="px-2 py-1.5" onClick={(e) => e.stopPropagation()}>
              <div className="mb-1.5 flex items-center justify-between text-[11px] font-medium opacity-80">
                <span>Màu nền bảng</span>
                <div className="flex items-center gap-1">
                  <input
                    type="color"
                    title="Chọn màu nền bảng tự do"
                    value={bgColor}
                    onChange={(e) => pickBoardBg(e.target.value)}
                    className="h-4 w-4 cursor-pointer rounded border border-slate-400/50 bg-transparent p-0"
                  />
                  <button
                    type="button"
                    title="Đặt lại màu nền mặc định"
                    onClick={() => setCustomBoardBg(null)}
                    className="rounded p-0.5 hover:bg-black/10"
                  >
                    <RotateCcw size={11} />
                  </button>
                </div>
              </div>
              <div className="mb-1.5 flex flex-wrap gap-1">
                {BOARD_BG_PRESETS.map((c) => (
                  <button
                    key={c.color}
                    type="button"
                    title={c.name}
                    onClick={() => pickBoardBg(c.color)}
                    style={{ backgroundColor: c.color }}
                    className={`h-5 w-5 rounded border ${
                      bgColor.toLowerCase() === c.color.toLowerCase()
                        ? 'ring-2 ring-[#B83227]'
                        : 'border-slate-400/50'
                    }`}
                  />
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1">
                {FULL_COLOR_PALETTE.map((c) => (
                  <button
                    key={`mm-${c.color}`}
                    type="button"
                    title={c.name}
                    onClick={() => pickBoardBg(c.color)}
                    style={{ backgroundColor: c.color }}
                    className="h-4 w-4 rounded-full border border-slate-400/50 hover:scale-110"
                  />
                ))}
              </div>
            </div>
          </MainMenu.ItemCustom>

          <MainMenu.Separator />

          <MainMenu.Item icon={<Settings size={15} />} onSelect={() => triggerAppAction('settings')}>
            Cài đặt (Model Gemini &amp; Python)
          </MainMenu.Item>
          <MainMenu.Item icon={<Trash2 size={15} />} onSelect={handleResetCanvas}>
            Xóa sạch bảng vẽ
          </MainMenu.Item>
        </MainMenu>
      </Excalidraw>
    </div>
  )
}

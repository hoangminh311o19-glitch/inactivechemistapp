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
import DirectInkLayer from './DirectInkLayer'

const SAVE_DEBOUNCE_MS = 1500
const PALM_COOLDOWN_MS = 1200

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

  const containerRef = useRef<HTMLDivElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const rafSync = useRef<number | undefined>(undefined)
  const pending = useRef<PageScene | null>(null)
  const lastElementsRef = useRef<readonly unknown[] | null>(null)
  const centeredRef = useRef(false)

  // Trạng thái theo dõi bút vẽ điện tử (Stylus / Palm Rejection / Chống dính nét)
  const isDrawingRef = useRef(false)
  const penDetectedRef = useRef(false)
  const lastPenTimeRef = useRef(0)
  const activePointerRef = useRef<{
    pointerId: number
    pointerType: string
    clientX: number
    clientY: number
  } | null>(null)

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
      appState: {
        viewBackgroundColor: 'transparent',
        currentItemStrokeWidth: 0.5,
        currentItemRoughness: 0,
        currentItemStrokeStyle: 'solid' as const,
      },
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
    if (rafSync.current !== undefined) {
      cancelAnimationFrame(rafSync.current)
      rafSync.current = undefined
    }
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

  // Palm Rejection & bảo vệ ngắt nét an toàn cho các công cụ Excalidraw (Tẩy, Chọn, Laser...)
  useEffect(() => {
    const el = containerRef.current
    if (!el) return

    const isPalmTouch = (e: PointerEvent): boolean => {
      if (e.pointerType !== 'touch') return false
      const now = performance.now()
      const tool = useAppStore.getState().activeBoardTool
      const inDrawOrErase = tool === 'freedraw' || tool === 'eraser'
      if (penDetectedRef.current && (isDrawingRef.current || now - lastPenTimeRef.current < PALM_COOLDOWN_MS)) {
        return true
      }
      if (inDrawOrErase && (e.width > 18 || e.height > 18)) {
        return true
      }
      return false
    }

    const releaseStuckStroke = () => {
      if (!isDrawingRef.current) return
      isDrawingRef.current = false
      activePointerRef.current = null
      if (pending.current) {
        clearTimeout(timer.current)
        timer.current = setTimeout(flush, SAVE_DEBOUNCE_MS)
      }
    }

    const onPointerDownCapture = (e: PointerEvent) => {
      if (isPalmTouch(e)) {
        e.preventDefault()
        e.stopPropagation()
        return
      }
      if (e.pointerType === 'pen') {
        penDetectedRef.current = true
        lastPenTimeRef.current = performance.now()
      }
      const target = e.target as HTMLElement | null
      if (target && target.tagName === 'CANVAS') {
        isDrawingRef.current = true
        activePointerRef.current = {
          pointerId: e.pointerId,
          pointerType: e.pointerType,
          clientX: e.clientX,
          clientY: e.clientY,
        }
      }
    }

    const onPointerMoveCapture = (e: PointerEvent) => {
      if (isPalmTouch(e)) {
        e.preventDefault()
        e.stopPropagation()
        return
      }
      if (e.pointerType === 'pen') {
        penDetectedRef.current = true
        lastPenTimeRef.current = performance.now()
      }
    }

    const onPointerEnd = (e: PointerEvent) => {
      if (e.pointerType === 'pen') {
        lastPenTimeRef.current = performance.now()
      }
      if (isDrawingRef.current) {
        isDrawingRef.current = false
        activePointerRef.current = null
        if (pending.current) {
          clearTimeout(timer.current)
          timer.current = setTimeout(flush, SAVE_DEBOUNCE_MS)
        }
      }
    }

    el.addEventListener('pointerdown', onPointerDownCapture, { capture: true })
    el.addEventListener('pointermove', onPointerMoveCapture, { capture: true })
    window.addEventListener('pointerup', onPointerEnd, { capture: true })
    window.addEventListener('pointercancel', releaseStuckStroke, { capture: true })
    window.addEventListener('blur', releaseStuckStroke)

    return () => {
      el.removeEventListener('pointerdown', onPointerDownCapture, { capture: true })
      el.removeEventListener('pointermove', onPointerMoveCapture, { capture: true })
      window.removeEventListener('pointerup', onPointerEnd, { capture: true })
      window.removeEventListener('pointercancel', releaseStuckStroke, { capture: true })
      window.removeEventListener('blur', releaseStuckStroke)
    }
  }, [pageId]) // eslint-disable-line react-hooks/exhaustive-deps

  const handleChange = (elements: readonly unknown[], appState: unknown, files: unknown) => {
    // Trong lúc đang kéo ngòi bút vẽ nét: KHÔNG chạy setState / JSON.stringify đồng bộ để tránh giật & rớt nét
    if (isDrawingRef.current) {
      pending.current = { elements, files: files as PageScene['files'] }
      lastElementsRef.current = elements
      return
    }

    if (rafSync.current !== undefined) cancelAnimationFrame(rafSync.current)
    rafSync.current = requestAnimationFrame(() => {
      rafSync.current = undefined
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

      if (lastElementsRef.current === elements) return
      lastElementsRef.current = elements
      pending.current = { elements, files: files as PageScene['files'] }
      clearTimeout(timer.current)
      timer.current = setTimeout(flush, SAVE_DEBOUNCE_MS)
    })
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

  const handleContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    const tool = useAppStore.getState().activeBoardTool
    // Chặn menu chuột phải (Windows Ink press-and-hold) khi đang viết hoặc tẩy để tránh giữ/dính nét
    if (tool === 'freedraw' || tool === 'eraser') {
      e.preventDefault()
    }
  }

  const bgColor = customBoardBg ?? (background === 'chalkboard' ? '#232B27' : '#ffffff')

  return (
    <div
      ref={containerRef}
      onContextMenu={handleContextMenu}
      className="chem-canvas relative h-full w-full"
      style={{ backgroundColor: bgColor }}
    >
      <Excalidraw
        initialData={initialData}
        excalidrawAPI={handleApiReady}
        theme={background === 'chalkboard' ? 'dark' : 'light'}
        langCode="vi-VN"
        renderTopRightUI={() => null}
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
      <DirectInkLayer />
    </div>
  )
}

import { useEffect, useMemo, useRef } from 'react'
import { Excalidraw } from '@excalidraw/excalidraw'
import '@excalidraw/excalidraw/index.css'
import { useAppStore, type PageScene } from '../../store/useAppStore'
import { setBoardApi } from './boardApi'

const SAVE_DEBOUNCE_MS = 500

/**
 * Vùng viết tay Excalidraw cho một trang.
 * Component được mount lại (key = pageId) mỗi khi đổi trang để nạp scene tương ứng.
 */
export default function DrawingCanvas({ pageId }: { pageId: string }) {
  const background = useAppStore((s) => s.background)
  const saveScene = useAppStore((s) => s.saveScene)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const pending = useRef<PageScene | null>(null)

  // Chỉ đọc scene lúc mount: đưa vào Excalidraw dưới dạng initialData, không điều khiển liên tục.
  const initialData = useMemo(() => {
    const scene = useAppStore.getState().pages.find((p) => p.id === pageId)?.scene
    return {
      elements: (scene?.elements ?? []) as never,
      files: (scene?.files ?? {}) as never,
      appState: { viewBackgroundColor: 'transparent' },
    }
  }, [pageId])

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

  return (
    <div
      className={`chem-canvas h-full w-full ${background === 'chalkboard' ? 'bg-[#1f2d28]' : 'bg-white'}`}
    >
      <Excalidraw
        initialData={initialData}
        excalidrawAPI={setBoardApi}
        theme={background === 'chalkboard' ? 'dark' : 'light'}
        langCode="vi-VN"
        onChange={handleChange as never}
      />
    </div>
  )
}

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
import {
  centerViewportOnRect,
  getViewport,
  initBoardHistory,
  isBoardEditingOrSelected,
  recordBoardHistory,
  resetBoardCanvas,
  scrollBoardBy,
  setBoardApi,
  setBoardScroll,
  setBoardViewport,
} from './boardApi'
import DirectInkLayer from './DirectInkLayer'

const SAVE_DEBOUNCE_MS = 1500
const PALM_COOLDOWN_MS = 1200
const VIEWPORT_STORAGE_KEY = 'chem-page-viewports-v1'

interface SavedViewport {
  scrollX: number
  scrollY: number
  zoom: number
}

function loadSavedViewport(pageId: string): SavedViewport | null {
  try {
    const raw = localStorage.getItem(VIEWPORT_STORAGE_KEY)
    if (!raw) return null
    const map = JSON.parse(raw) as Record<string, SavedViewport>
    const v = map?.[pageId]
    if (
      v &&
      Number.isFinite(v.scrollX) &&
      Number.isFinite(v.scrollY) &&
      Number.isFinite(v.zoom) &&
      v.zoom > 0
    ) {
      return v
    }
  } catch {
    // Bỏ qua lỗi đọc localStorage
  }
  return null
}

function persistSavedViewport(pageId: string, vp: SavedViewport): void {
  if (!Number.isFinite(vp.scrollX) || !Number.isFinite(vp.scrollY) || !Number.isFinite(vp.zoom) || vp.zoom <= 0) {
    return
  }
  try {
    const raw = localStorage.getItem(VIEWPORT_STORAGE_KEY)
    const map: Record<string, SavedViewport> = raw ? (JSON.parse(raw) as Record<string, SavedViewport>) : {}
    map[pageId] = {
      scrollX: Math.round(vp.scrollX * 100) / 100,
      scrollY: Math.round(vp.scrollY * 100) / 100,
      zoom: Math.round(vp.zoom * 1000) / 1000,
    }
    const keys = Object.keys(map)
    if (keys.length > 120) {
      for (const k of keys.slice(0, keys.length - 120)) delete map[k]
    }
    localStorage.setItem(VIEWPORT_STORAGE_KEY, JSON.stringify(map))
  } catch {
    // Bỏ qua lỗi ghi localStorage
  }
}

/**
 * Vùng viết tay Excalidraw cho một trang.
 * Component được mount lại (key = pageId) mỗi khi đổi trang để nạp scene tương ứng.
 */
export default function DrawingCanvas({ pageId }: { pageId: string }) {
  const background = useAppStore((s) => s.background)
  const customBoardBg = useAppStore((s) => s.customBoardBg)
  const pagePattern = useAppStore((s) => s.pages.find((p) => p.id === pageId)?.pattern ?? 'none')
  const isFullResPdf = useAppStore((s) => {
    const pg = s.pages.find((p) => p.id === pageId)
    return Boolean(pg?.fullResolution && (pg.sourcePdfPages?.length ?? 0) > 0)
  })
  const canOverwritePdf = useAppStore((s) => {
    const pg = s.pages.find((p) => p.id === pageId)
    return Boolean(pg?.sourcePdfPath && pg.hasWhiteMargin === false && (pg.sourcePdfPages?.length ?? 0) > 0)
  })
  const saveScene = useAppStore((s) => s.saveScene)
  const toggleBackground = useAppStore((s) => s.toggleBackground)
  const setBackground = useAppStore((s) => s.setBackground)
  const setCustomBoardBg = useAppStore((s) => s.setCustomBoardBg)
  const toggleWidget = useAppStore((s) => s.toggleWidget)
  const triggerAppAction = useAppStore((s) => s.triggerAppAction)

  const containerRef = useRef<HTMLDivElement>(null)
  const patternRef = useRef<SVGPatternElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const rafSync = useRef<number | undefined>(undefined)
  const pending = useRef<PageScene | null>(null)
  const lastElementsRef = useRef<readonly unknown[] | null>(null)
  const centeredRef = useRef(false)
  const lastVpSaveRef = useRef(0)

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

  // Chỉ đọc scene lúc mount: đưa vào Excalidraw dưới dạng initialData, đồng thời khôi phục đúng vị trí cuộn/zoom đã dừng trước đó.
  const initialData = useMemo(() => {
    const page = useAppStore.getState().pages.find((p) => p.id === pageId)
    const scene = page?.scene
    const savedVp = page?.needsAutoCenter ? null : loadSavedViewport(pageId)
    return {
      elements: (scene?.elements ?? []) as never,
      files: (scene?.files ?? {}) as never,
      appState: {
        viewBackgroundColor: 'transparent',
        currentItemStrokeWidth: 0.5,
        currentItemRoughness: 0,
        currentItemStrokeStyle: 'solid' as const,
        ...(savedVp
          ? {
              scrollX: savedVp.scrollX,
              scrollY: savedVp.scrollY,
              zoom: { value: savedVp.zoom as never },
            }
          : {}),
      },
    }
  }, [pageId])

  const handleApiReady = useCallback(
    (api: ExcalidrawImperativeAPI) => {
      setBoardApi(api)
      initBoardHistory(pageId, api.getSceneElements())
      if (centeredRef.current) return
      const page = useAppStore.getState().pages.find((p) => p.id === pageId)
      if (!page?.needsAutoCenter) {
        const savedVp = loadSavedViewport(pageId)
        if (savedVp) {
          centeredRef.current = true
          requestAnimationFrame(() => {
            setBoardViewport(savedVp)
          })
        }
        return
      }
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
    const vp = getViewport()
    persistSavedViewport(pageId, { scrollX: vp.scrollX, scrollY: vp.scrollY, zoom: vp.zoom })
  }

  // Lưu nốt dữ liệu còn chờ khi đổi trang / đóng component.
  useEffect(() => () => flush(), []) // eslint-disable-line react-hooks/exhaustive-deps

  // Cho phép kéo di chuyển thanh công cụ chính phía trên của Excalidraw tới bất kỳ vị trí nào (double-click để đặt lại giữa)
  useEffect(() => {
    const root = containerRef.current
    if (!root) return

    const STORAGE_KEY = 'chem-ex-toolbar-pos'
    let pos = { x: 0, y: 0 }
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null') as { x?: number; y?: number } | null
      if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)) {
        pos = { x: saved.x!, y: saved.y! }
      }
    } catch {
      // Bỏ qua
    }

    const applyPos = (next: { x: number; y: number }) => {
      pos = next
      root.style.setProperty('--ex-tb-x', `${Math.round(next.x)}px`)
      root.style.setProperty('--ex-tb-y', `${Math.round(next.y)}px`)
    }
    applyPos(pos)

    let drag: { startX: number; startY: number; origX: number; origY: number } | null = null

    const attachGrip = () => {
      const toolbarStack = root.querySelector<HTMLElement>('.App-toolbar .Stack_horizontal')
      if (!toolbarStack || toolbarStack.querySelector('.chem-ex-grip')) return
      const grip = document.createElement('div')
      grip.className = 'chem-ex-grip'
      grip.title = 'Kéo để di chuyển thanh công cụ · Nhấp đúp để đưa về giữa'
      grip.innerHTML =
        '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="9" cy="6" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="18" r="1"/></svg>'

      grip.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return
        e.preventDefault()
        e.stopPropagation()
        grip.setPointerCapture(e.pointerId)
        drag = { startX: e.clientX, startY: e.clientY, origX: pos.x, origY: pos.y }
      })
      grip.addEventListener('pointermove', (e) => {
        if (!drag) return
        applyPos({
          x: drag.origX + (e.clientX - drag.startX),
          y: drag.origY + (e.clientY - drag.startY),
        })
      })
      const endDrag = () => {
        if (!drag) return
        drag = null
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(pos))
        } catch {
          // Bỏ qua
        }
      }
      grip.addEventListener('pointerup', endDrag)
      grip.addEventListener('pointercancel', endDrag)
      grip.addEventListener('dblclick', (e) => {
        e.stopPropagation()
        applyPos({ x: 0, y: 0 })
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(pos))
        } catch {
          // Bỏ qua
        }
      })

      toolbarStack.prepend(grip)
    }

    attachGrip()
    const mo = new MutationObserver(attachGrip)
    mo.observe(root, { childList: true, subtree: true })
    return () => mo.disconnect()
  }, [pageId])

  // Lưu nốt khi đóng cửa sổ.
  useEffect(() => {
    window.addEventListener('beforeunload', flush)
    return () => window.removeEventListener('beforeunload', flush)
  }) // eslint-disable-line react-hooks/exhaustive-deps

  // Dùng phím mũi tên (↑ ↓ ← →) & PageUp/PageDown để cuộn trang/hình lên xuống mượt mà:
  // - Khi ĐANG chọn hình/phần tử trên bảng -> nhường phím mũi tên cho Excalidraw dịch chuyển hình đó.
  // - Khi KHÔNG chọn phần tử nào -> dùng phím mũi tên cuộn mặt bảng / trang PDF lên xuống (Shift để cuộn nhanh hơn).
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const target = e.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return
      }
      if (useAppStore.getState().widget !== null) return

      const key = e.key
      if (
        key !== 'ArrowUp' &&
        key !== 'ArrowDown' &&
        key !== 'ArrowLeft' &&
        key !== 'ArrowRight' &&
        key !== 'PageUp' &&
        key !== 'PageDown'
      ) {
        return
      }

      // Nếu đang chọn hình/chữ/dụng cụ hoặc đang gõ text -> giữ nguyên hành vi dịch chuyển phần tử của Excalidraw
      if (isBoardEditingOrSelected()) return

      const step = e.shiftKey ? 300 : 120
      const pageStep = Math.round(getViewport().height * 0.78)
      if (key === 'ArrowDown') {
        e.preventDefault()
        scrollBoardBy(0, step)
      } else if (key === 'ArrowUp') {
        e.preventDefault()
        scrollBoardBy(0, -step)
      } else if (key === 'ArrowRight') {
        e.preventDefault()
        scrollBoardBy(step, 0)
      } else if (key === 'ArrowLeft') {
        e.preventDefault()
        scrollBoardBy(-step, 0)
      } else if (key === 'PageDown') {
        e.preventDefault()
        scrollBoardBy(0, pageStep)
      } else if (key === 'PageUp') {
        e.preventDefault()
        scrollBoardBy(0, -pageStep)
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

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
      // Đồng bộ vị trí/thu phóng lớp dòng kẻ nền (Ngang / Ô li / Lục giác đều) theo góc nhìn Excalidraw (0 re-render)
      const stVp = appState as { scrollX?: number; scrollY?: number; zoom?: { value?: number } } | null
      const zCur = Number.isFinite(stVp?.zoom?.value) && (stVp?.zoom?.value ?? 0) > 0 ? stVp!.zoom!.value! : 1
      const sxCur = Number.isFinite(stVp?.scrollX) ? stVp!.scrollX! : 0
      const syCur = Number.isFinite(stVp?.scrollY) ? stVp!.scrollY! : 0
      if (patternRef.current) {
        patternRef.current.setAttribute('patternTransform', `translate(${sxCur * zCur} ${syCur * zCur}) scale(${zCur})`)
      }
      // Lưu định kỳ vị trí cuộn & zoom hiện tại (throttle 400ms) để khi mở lại app trở về đúng vị trí đã dừng
      const nowMs = performance.now()
      if (nowMs - lastVpSaveRef.current >= 400) {
        lastVpSaveRef.current = nowMs
        persistSavedViewport(pageId, { scrollX: sxCur, scrollY: syCur, zoom: zCur })
      }

      // Chế độ PDF Full Resolution: khóa khung cuộn gọn quanh các trang A4 (không trôi ra khoảng bảng trống xung quanh)
      const curState = useAppStore.getState()
      const curPg = curState.pages.find((p) => p.id === pageId)
      if (curPg?.fullResolution && curPg.sourcePdfPages && curPg.sourcePdfPages.length > 0) {
        const st = appState as { scrollX?: number; scrollY?: number; width?: number; height?: number; zoom?: { value?: number } } | null
        const z = Number.isFinite(st?.zoom?.value) && (st?.zoom?.value ?? 0) > 0 ? st!.zoom!.value! : 1
        const vw = Number.isFinite(st?.width) && (st?.width ?? 0) > 80 ? st!.width! : window.innerWidth
        const vh = Number.isFinite(st?.height) && (st?.height ?? 0) > 80 ? st!.height! : window.innerHeight
        const sx = Number.isFinite(st?.scrollX) ? st!.scrollX! : 0
        const sy = Number.isFinite(st?.scrollY) ? st!.scrollY! : 0

        let minX = Infinity
        let maxX = -Infinity
        let minY = Infinity
        let maxY = -Infinity
        for (const sp of curPg.sourcePdfPages) {
          if (sp.x < minX) minX = sp.x
          if (sp.x + sp.width > maxX) maxX = sp.x + sp.width
          if (sp.y < minY) minY = sp.y
          if (sp.y + sp.height > maxY) maxY = sp.y + sp.height
        }
        const pad = 48 / z
        const contentW = maxX - minX
        const viewWScene = vw / z
        const viewHScene = vh / z

        let nextSx = sx
        if (contentW + pad * 2 <= viewWScene) {
          nextSx = viewWScene / 2 - (minX + maxX) / 2
        } else {
          const minSx = viewWScene - (maxX + pad)
          const maxSx = -(minX - pad)
          nextSx = Math.max(minSx, Math.min(maxSx, sx))
        }

        const minSy = viewHScene - (maxY + pad)
        const maxSy = -(minY - pad)
        const nextSy = minSy > maxSy ? viewHScene / 2 - (minY + maxY) / 2 : Math.max(minSy, Math.min(maxSy, sy))

        if (Math.abs(nextSx - sx) > 2 || Math.abs(nextSy - sy) > 2) {
          setBoardScroll(nextSx, nextSy)
        }
      }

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
      recordBoardHistory(elements)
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

  const bgColor = isFullResPdf
    ? background === 'chalkboard'
      ? '#181F1C'
      : '#D8DEE6'
    : customBoardBg ?? (background === 'chalkboard' ? '#232B27' : '#ffffff')
  const isDarkBg = background === 'chalkboard'
  const patternStroke =
    pagePattern === 'hex'
      ? isDarkBg
        ? 'rgba(200, 146, 90, 0.24)'
        : 'rgba(100, 116, 139, 0.26)'
      : isDarkBg
        ? 'rgba(245, 243, 238, 0.14)'
        : 'rgba(59, 130, 246, 0.22)'
  const patternId = `chem-bg-pat-${pageId}-${pagePattern}`

  return (
    <div
      ref={containerRef}
      onContextMenu={handleContextMenu}
      className="chem-canvas relative h-full w-full"
      style={{ backgroundColor: bgColor }}
    >
      {/* Lớp dòng kẻ nền (Kẻ ngang / Ô li vuông / Lục giác đều hữu cơ) đồng bộ pan & zoom với bảng viết */}
      {pagePattern !== 'none' && (
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-0 h-full w-full"
        >
          <defs>
            {pagePattern === 'ruled' && (
              <pattern
                ref={patternRef}
                id={patternId}
                width="36"
                height="36"
                patternUnits="userSpaceOnUse"
              >
                <path d="M 0 36 H 36" fill="none" stroke={patternStroke} strokeWidth="1" vectorEffect="non-scaling-stroke" />
              </pattern>
            )}
            {pagePattern === 'grid' && (
              <pattern
                ref={patternRef}
                id={patternId}
                width="28"
                height="28"
                patternUnits="userSpaceOnUse"
              >
                <path d="M 28 0 H 0 V 28" fill="none" stroke={patternStroke} strokeWidth="1" vectorEffect="non-scaling-stroke" />
              </pattern>
            )}
            {pagePattern === 'hex' && (
              <pattern
                ref={patternRef}
                id={patternId}
                width="62.354"
                height="108"
                patternUnits="userSpaceOnUse"
              >
                {/* Lưới tổ ong lục giác đều cạnh 36px (khớp chuẩn chiều dài liên kết ACS 1996) */}
                <path
                  d="M 31.177 0 L 62.354 18 L 62.354 54 L 31.177 72 L 0 54 L 0 18 Z M 31.177 72 L 31.177 108"
                  fill="none"
                  stroke={patternStroke}
                  strokeWidth="1"
                  vectorEffect="non-scaling-stroke"
                />
              </pattern>
            )}
          </defs>
          <rect width="100%" height="100%" fill={`url(#${patternId})`} />
        </svg>
      )}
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

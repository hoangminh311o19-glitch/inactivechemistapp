import { useEffect, useRef } from 'react'
import { useAppStore } from '../../store/useAppStore'
import { activateBoardTool, commitDirectFreedrawStroke, getActiveStrokeStyle, getViewport, scrollBoardBy } from './boardApi'

interface RawSample {
  /** Tọa độ cục bộ trên canvas (CSS px) */
  lx: number
  ly: number
  /** Tọa độ thực trên scene Excalidraw */
  sx: number
  sy: number
  /** Áp lực đầu bút (0..1) */
  p: number
}

interface DelegatedInkPresenter {
  updateInkTrailStartPoint: (evt: PointerEvent, style: { color: string; diameter: number }) => void
}

/** Rút gọn nhẹ điểm thừa (< eps px) bằng Ramer-Douglas-Peucker giữ nguyên đường cong mượt */
function simplifyPoints(pts: RawSample[], eps: number): RawSample[] {
  if (pts.length <= 3) return pts
  let maxDist = 0
  let idx = 0
  const first = pts[0]
  const last = pts[pts.length - 1]
  const dx = last.sx - first.sx
  const dy = last.sy - first.sy
  const lenSq = dx * dx + dy * dy

  for (let i = 1; i < pts.length - 1; i++) {
    const px = pts[i].sx - first.sx
    const py = pts[i].sy - first.sy
    const d =
      lenSq === 0
        ? Math.hypot(px, py)
        : Math.abs(px * dy - py * dx) / Math.sqrt(lenSq)
    if (d > maxDist) {
      maxDist = d
      idx = i
    }
  }

  if (maxDist > eps) {
    const left = simplifyPoints(pts.slice(0, idx + 1), eps)
    const right = simplifyPoints(pts.slice(idx), eps)
    return [...left.slice(0, -1), ...right]
  }
  return [first, last]
}

/**
 * Lớp nhận mực trực tiếp tốc độ cao kiểu Microsoft Edge PDF & Microsoft OneNote:
 * - Dùng Canvas 2D với `{ desynchronized: true }` (bỏ qua độ trễ VSync compositor)
 * - Kết hợp `navigator.ink` (Delegated Ink Trails) + `pointerrawupdate` + `getCoalescedEvents()`
 * - Trong lúc đang viết (XP-Pen 200-266Hz): 0% re-render React, 0% vẽ lại PDF Excalidraw -> mượt tuyệt đối
 * - Khi nhấc bút (`pointerup`): chốt thành 1 phần tử `freedraw` gốc của Excalidraw (hỗ trợ Tẩy, Undo/Redo, Lưu PDF)
 */
export default function DirectInkLayer() {
  const activeBoardTool = useAppStore((s) => s.activeBoardTool)
  const widget = useAppStore((s) => s.widget)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const presenterRef = useRef<DelegatedInkPresenter | null>(null)

  const enabled = activeBoardTool === 'freedraw' && widget !== 'organic'

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !enabled) return

    const ctx = canvas.getContext('2d', { desynchronized: true, alpha: true })
    if (!ctx) return

    // Khởi tạo Delegated Ink Presenter của Chromium/Edge (vẽ mực trước VSync ở tầng OS DWM)
    const navInk = (navigator as Navigator & {
      ink?: { requestPresenter: (opts: { presentationArea: HTMLElement }) => Promise<DelegatedInkPresenter> }
    }).ink
    if (navInk?.requestPresenter) {
      void navInk
        .requestPresenter({ presentationArea: canvas })
        .then((p) => {
          presenterRef.current = p
        })
        .catch(() => {
          presenterRef.current = null
        })
    }

    let dpr = window.devicePixelRatio || 1
    const resize = () => {
      const rect = canvas.getBoundingClientRect()
      dpr = window.devicePixelRatio || 1
      const w = Math.max(1, Math.round(rect.width * dpr))
      const h = Math.max(1, Math.round(rect.height * dpr))
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w
        canvas.height = h
      }
    }
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(canvas)

    let drawing = false
    let activePointerId: number | null = null
    let touchPanning: { pointerId: number; lastX: number; lastY: number } | null = null
    let tempEraserPointerId: number | null = null
    let penDetected = false
    let lastPenTime = 0
    let hasRealPressure = false
    let smoothedP = 0.5
    let samples: RawSample[] = []
    let style = getActiveStrokeStyle()
    let vp = getViewport()
    let rect = canvas.getBoundingClientRect()
    let activePageBounds: { x: number; y: number; width: number; height: number } | null = null

    const clearCanvas = () => {
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, canvas.width, canvas.height)
    }

    const drawSegment = (prev2: RawSample | null, prev1: RawSample, curr: RawSample) => {
      ctx.save()
      ctx.scale(dpr, dpr)
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.strokeStyle = style.strokeColor
      ctx.globalAlpha = Math.max(0.05, Math.min(1, style.opacity / 100))
      if (style.strokeStyle === 'dashed') ctx.setLineDash([8 * vp.zoom, 6 * vp.zoom])
      else if (style.strokeStyle === 'dotted') ctx.setLineDash([2 * vp.zoom, 4 * vp.zoom])
      else ctx.setLineDash([])

      const pressureMul = hasRealPressure ? 0.6 + 0.85 * curr.p : 1
      ctx.lineWidth = Math.max(0.8, style.strokeWidth * 3.0 * vp.zoom * pressureMul)

      ctx.beginPath()
      if (prev2) {
        const mid1x = (prev2.lx + prev1.lx) / 2
        const mid1y = (prev2.ly + prev1.ly) / 2
        const mid2x = (prev1.lx + curr.lx) / 2
        const mid2y = (prev1.ly + curr.ly) / 2
        ctx.moveTo(mid1x, mid1y)
        ctx.quadraticCurveTo(prev1.lx, prev1.ly, mid2x, mid2y)
      } else {
        ctx.moveTo(prev1.lx, prev1.ly)
        ctx.lineTo(curr.lx, curr.ly)
      }
      ctx.stroke()
      ctx.restore()
    }

    const pushSample = (clientX: number, clientY: number, pressure: number, pointerType: string) => {
      let lx = clientX - rect.left
      let ly = clientY - rect.top
      let sx = lx / vp.zoom - vp.scrollX
      let sy = ly / vp.zoom - vp.scrollY

      // Chế độ PDF Full Resolution: khóa gọn nét viết/vẽ trong đúng khung trang A4 hiện tại
      if (activePageBounds) {
        const minX = activePageBounds.x
        const maxX = activePageBounds.x + activePageBounds.width
        const minY = activePageBounds.y
        const maxY = activePageBounds.y + activePageBounds.height
        sx = Math.max(minX, Math.min(maxX, sx))
        sy = Math.max(minY, Math.min(maxY, sy))
        lx = (sx + vp.scrollX) * vp.zoom
        ly = (sy + vp.scrollY) * vp.zoom
      }

      const last = samples[samples.length - 1]
      // Lọc nhiễu vi mô (< 0.35px) và áp bộ lọc làm mượt nhẹ EMA kiểu Scrble Ink (giữ góc nét chữ nhỏ sắc nét, khử rung tay)
      if (last && Math.hypot(lx - last.lx, ly - last.ly) < 0.35) return

      if (last) {
        const alpha = pointerType === 'pen' ? 0.62 : 0.52
        lx = last.lx + (lx - last.lx) * alpha
        ly = last.ly + (ly - last.ly) * alpha
        sx = lx / vp.zoom - vp.scrollX
        sy = ly / vp.zoom - vp.scrollY
      }

      const rawP = pointerType === 'pen' && pressure > 0 ? pressure : 0.5
      if (pointerType === 'pen' && pressure > 0 && Math.abs(pressure - 0.5) > 0.01) {
        hasRealPressure = true
      }
      smoothedP = samples.length === 0 ? rawP : smoothedP + (rawP - smoothedP) * 0.35
      const p = smoothedP

      const next: RawSample = { lx, ly, sx, sy, p }
      const prev1 = samples[samples.length - 1] ?? null
      const prev2 = samples[samples.length - 2] ?? null
      samples.push(next)

      if (prev1) {
        drawSegment(prev2, prev1, next)
      } else {
        // Vẽ chấm đầu tiên ngay lập tức khi đặt ngòi bút
        ctx.save()
        ctx.scale(dpr, dpr)
        ctx.fillStyle = style.strokeColor
        ctx.globalAlpha = Math.max(0.05, Math.min(1, style.opacity / 100))
        const r = Math.max(0.5, (style.strokeWidth * 3.0 * vp.zoom) / 2)
        ctx.beginPath()
        ctx.arc(lx, ly, r, 0, Math.PI * 2)
        ctx.fill()
        ctx.restore()
      }
    }

    const finishStroke = () => {
      if (!drawing) return
      drawing = false
      const captured = samples
      samples = []
      const pid = activePointerId
      activePointerId = null
      if (pid !== null) {
        try {
          if (canvas.hasPointerCapture(pid)) canvas.releasePointerCapture(pid)
        } catch {
          // Bỏ qua
        }
      }
      clearCanvas()
      if (captured.length === 0) return

      // Khử móc nhiễu rất nhỏ khi nhấc ngòi bút bảng điện tử (XP-Pen / Wacom / Surface)
      if (captured.length > 3) {
        const tail = captured[captured.length - 1]
        const prev = captured[captured.length - 2]
        if (tail.p < 0.06 && Math.hypot(tail.lx - prev.lx, tail.ly - prev.ly) < 1.5) {
          captured.pop()
        }
      }

      // Rút gọn siêu nhẹ (0.12px) kiểu Scrble Ink: giữ trọn độ cong mềm mại của nét viết tay nhỏ
      const clean = simplifyPoints(captured, 0.12 / Math.max(0.5, vp.zoom))
      commitDirectFreedrawStroke({
        points: clean.map((pt) => ({ x: pt.sx, y: pt.sy, p: pt.p })),
        hasRealPressure,
        strokeColor: style.strokeColor,
        strokeWidth: style.strokeWidth,
        opacity: style.opacity,
        strokeStyle: style.strokeStyle,
      })
    }

    const isPalmTouch = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') return false
      if (e.width > 24 || e.height > 24) return true
      // Bỏ qua chạm vô ý trong lúc đang viết hoặc ngay sau khi vừa nhấc ngòi bút (< 250ms)
      if (penDetected && (drawing || performance.now() - lastPenTime < 250)) return true
      return false
    }

    // Chuyển tiếp nhanh đầu tẩy bút / nút bên thân bút (Scrble Ink style) xuống công cụ Tẩy của Excalidraw
    const forwardPointerToExcalidraw = (type: string, e: PointerEvent) => {
      const exCanvas = canvas.parentElement?.querySelector<HTMLCanvasElement>('.excalidraw__canvas.interactive')
      if (!exCanvas) return
      exCanvas.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          pointerId: e.pointerId,
          pointerType: e.pointerType,
          clientX: e.clientX,
          clientY: e.clientY,
          button: 0,
          buttons: type === 'pointerup' ? 0 : 1,
          pressure: e.pressure,
        }),
      )
    }

    const onPointerDown = (e: PointerEvent) => {
      if (isPalmTouch(e)) {
        e.preventDefault()
        return
      }
      if (e.pointerType === 'pen') {
        penDetected = true
        lastPenTime = performance.now()
      }

      // Kiểu Scrble Ink: 1 ngón tay chạm kéo để cuộn trang khi đang dùng bút điện tử (trừ lòng bàn tay đã chặn ở trên)
      if (e.pointerType === 'touch' && penDetected) {
        e.preventDefault()
        touchPanning = { pointerId: e.pointerId, lastX: e.clientX, lastY: e.clientY }
        try {
          canvas.setPointerCapture(e.pointerId)
        } catch {
          // Bỏ qua
        }
        return
      }

      // Kiểu Scrble Ink: nhấn nút bên thân bút (button=2 / buttons&2) hoặc đầu tẩy đuôi bút (button=5 / buttons&32) -> Tẩy tức thời
      const isStylusEraser =
        e.pointerType === 'pen' && (e.button === 5 || e.button === 2 || (e.buttons & 32) !== 0 || (e.buttons & 2) !== 0)
      if (isStylusEraser) {
        e.preventDefault()
        tempEraserPointerId = e.pointerId
        activateBoardTool('eraser')
        forwardPointerToExcalidraw('pointerdown', e)
        return
      }

      if (e.button !== 0) return
      e.preventDefault()
      // Bỏ focus khỏi nút thanh công cụ (PenGallery / FloatingDock) để Ctrl+Z / Ctrl+Y luôn ăn ngay sau khi viết
      if (document.activeElement instanceof HTMLButtonElement) {
        document.activeElement.blur()
      }
      resize()
      rect = canvas.getBoundingClientRect()
      vp = getViewport()

      // Nếu đang ở chế độ PDF Full Resolution: chỉ cho phép bắt đầu vẽ bên trong 1 trang PDF A4
      activePageBounds = null
      const st = useAppStore.getState()
      const curPage = st.pages.find((p) => p.id === st.currentPageId)
      if (curPage?.fullResolution && curPage.sourcePdfPages && curPage.sourcePdfPages.length > 0) {
        const startSx = (e.clientX - rect.left) / vp.zoom - vp.scrollX
        const startSy = (e.clientY - rect.top) / vp.zoom - vp.scrollY
        const hit = curPage.sourcePdfPages.find(
          (sp) =>
            startSx >= sp.x &&
            startSx <= sp.x + sp.width &&
            startSy >= sp.y &&
            startSy <= sp.y + sp.height,
        )
        if (!hit) return
        activePageBounds = { x: hit.x, y: hit.y, width: hit.width, height: hit.height }
      }

      style = getActiveStrokeStyle()
      drawing = true
      activePointerId = e.pointerId
      hasRealPressure = false
      smoothedP = e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : 0.5
      samples = []
      clearCanvas()
      try {
        canvas.setPointerCapture(e.pointerId)
      } catch {
        // Bỏ qua
      }
      pushSample(e.clientX, e.clientY, e.pressure, e.pointerType)
    }

    const supportsRawUpdate = 'onpointerrawupdate' in window
    let handledByRaw = false

    const handleMoveEvent = (e: PointerEvent, isRaw: boolean) => {
      if (!drawing || e.pointerId !== activePointerId) return
      if (e.pointerType === 'pen') {
        penDetected = true
        lastPenTime = performance.now()
      }
      if (e.buttons === 0) {
        finishStroke()
        return
      }

      const coalesced = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : []
      if (coalesced.length > 0) {
        for (const pt of coalesced) {
          pushSample(pt.clientX, pt.clientY, pt.pressure, pt.pointerType)
        }
      } else {
        pushSample(e.clientX, e.clientY, e.pressure, e.pointerType)
      }

      // Gửi điểm mới nhất cho OS Delegated Ink Trail (giống Microsoft Edge PDF)
      if (!isRaw && presenterRef.current && e.isTrusted) {
        try {
          presenterRef.current.updateInkTrailStartPoint(e, {
            color: style.strokeColor,
            diameter: Math.max(1, style.strokeWidth * 3.0 * vp.zoom),
          })
        } catch {
          // Bỏ qua nếu màu/kích thước không hợp lệ với OS presenter
        }
      }
    }

    const onRawUpdate = (e: Event) => {
      const pe = e as PointerEvent
      if (!drawing || pe.pointerId !== activePointerId) return
      handledByRaw = true
      handleMoveEvent(pe, true)
    }

    const onPointerMove = (e: PointerEvent) => {
      if (touchPanning && e.pointerId === touchPanning.pointerId) {
        const dx = touchPanning.lastX - e.clientX
        const dy = touchPanning.lastY - e.clientY
        touchPanning.lastX = e.clientX
        touchPanning.lastY = e.clientY
        scrollBoardBy(dx, dy)
        return
      }
      if (tempEraserPointerId !== null && e.pointerId === tempEraserPointerId) {
        forwardPointerToExcalidraw('pointermove', e)
        return
      }
      if (!drawing || e.pointerId !== activePointerId) return
      if (handledByRaw) {
        handledByRaw = false
        // Vẫn cập nhật Delegated Ink Trail trên trusted pointermove
        if (presenterRef.current && e.isTrusted) {
          try {
            presenterRef.current.updateInkTrailStartPoint(e, {
              color: style.strokeColor,
              diameter: Math.max(1, style.strokeWidth * 3.0 * vp.zoom),
            })
          } catch {
            // Bỏ qua
          }
        }
        return
      }
      handleMoveEvent(e, false)
    }

    const onPointerUp = (e: PointerEvent) => {
      if (e.pointerType === 'pen') lastPenTime = performance.now()
      if (touchPanning && e.pointerId === touchPanning.pointerId) {
        touchPanning = null
        return
      }
      if (tempEraserPointerId !== null && e.pointerId === tempEraserPointerId) {
        tempEraserPointerId = null
        forwardPointerToExcalidraw('pointerup', e)
        activateBoardTool('freedraw')
        return
      }
      if (e.pointerId === activePointerId) finishStroke()
    }

    // Chuyển tiếp cuộn chuột / zoom (Ctrl + Wheel) xuyên xuống Excalidraw khi đang cầm bút vẽ
    const onWheel = (e: WheelEvent) => {
      const exCanvas = canvas.parentElement?.querySelector<HTMLCanvasElement>('.excalidraw__canvas.interactive')
      if (!exCanvas) return
      exCanvas.dispatchEvent(
        new WheelEvent('wheel', {
          bubbles: true,
          cancelable: true,
          clientX: e.clientX,
          clientY: e.clientY,
          deltaX: e.deltaX,
          deltaY: e.deltaY,
          deltaZ: e.deltaZ,
          deltaMode: e.deltaMode,
          ctrlKey: e.ctrlKey,
          shiftKey: e.shiftKey,
          altKey: e.altKey,
          metaKey: e.metaKey,
        }),
      )
    }

    canvas.addEventListener('pointerdown', onPointerDown)
    if (supportsRawUpdate) {
      canvas.addEventListener('pointerrawupdate', onRawUpdate)
    }
    canvas.addEventListener('pointermove', onPointerMove)
    canvas.addEventListener('pointerup', onPointerUp)
    canvas.addEventListener('pointercancel', finishStroke)
    canvas.addEventListener('lostpointercapture', finishStroke)
    canvas.addEventListener('wheel', onWheel, { passive: true })
    window.addEventListener('blur', finishStroke)

    return () => {
      ro.disconnect()
      canvas.removeEventListener('pointerdown', onPointerDown)
      if (supportsRawUpdate) {
        canvas.removeEventListener('pointerrawupdate', onRawUpdate)
      }
      canvas.removeEventListener('pointermove', onPointerMove)
      canvas.removeEventListener('pointerup', onPointerUp)
      canvas.removeEventListener('pointercancel', finishStroke)
      canvas.removeEventListener('lostpointercapture', finishStroke)
      canvas.removeEventListener('wheel', onWheel)
      window.removeEventListener('blur', finishStroke)
    }
  }, [enabled])

  if (!enabled) return null

  return (
    <canvas
      ref={canvasRef}
      onContextMenu={(e) => e.preventDefault()}
      className="pointer-events-auto absolute inset-0 z-20 h-full w-full cursor-crosshair"
      style={{
        touchAction: 'none',
        userSelect: 'none',
        WebkitUserSelect: 'none',
      }}
    />
  )
}

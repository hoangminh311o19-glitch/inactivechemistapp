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
  /** Dấu thời gian (ms) */
  t: number
}

interface DelegatedInkPresenter {
  updateInkTrailStartPoint: (evt: PointerEvent, style: { color: string; diameter: number }) => void
}

/**
 * Bộ lọc thích nghi One-Euro (chuẩn bút kỹ thuật số thương mại):
 * - Viết chậm (chỉ số dưới H₂SO₄, chữ nhỏ): lọc rung tay mượt mà, nét tròn đều.
 * - Viết nhanh (khoanh đáp án, kẻ mũi tên): tự tăng tần số cắt -> độ trễ gần như 0, góc nét sắc.
 */
class OneEuro1D {
  private xPrev: number | null = null
  private dxPrev = 0
  private tPrev = 0

  constructor(
    private readonly minCutoff = 1.6,
    private readonly beta = 0.018,
    private readonly dCutoff = 1.0,
  ) {}

  reset() {
    this.xPrev = null
    this.dxPrev = 0
    this.tPrev = 0
  }

  private alpha(cutoff: number, dtSec: number): number {
    const tau = 1.0 / (2 * Math.PI * cutoff)
    return 1.0 / (1.0 + tau / Math.max(1e-4, dtSec))
  }

  filter(x: number, tMs: number): number {
    if (this.xPrev === null) {
      this.xPrev = x
      this.dxPrev = 0
      this.tPrev = tMs
      return x
    }
    const dtSec = Math.max(0.001, Math.min(0.1, (tMs - this.tPrev) / 1000))
    const dx = (x - this.xPrev) / dtSec
    const aD = this.alpha(this.dCutoff, dtSec)
    const edx = aD * dx + (1 - aD) * this.dxPrev
    const cutoff = this.minCutoff + this.beta * Math.abs(edx)
    const aX = this.alpha(cutoff, dtSec)
    const filtered = aX * x + (1 - aX) * this.xPrev
    this.xPrev = filtered
    this.dxPrev = edx
    this.tPrev = tMs
    return filtered
  }
}

/** Rút gọn điểm trùng/vi mô rồi làm mượt 1 lượt Chaikin giữ nguyên đầu-cuối để nét chốt lên Excalidraw mượt như OneNote. */
function smoothStrokeForCommit(pts: RawSample[], minStepScene: number): { x: number; y: number; p: number }[] {
  if (pts.length <= 2) {
    return pts.map((pt) => ({ x: pt.sx, y: pt.sy, p: pt.p }))
  }
  const dedup: RawSample[] = [pts[0]]
  for (let i = 1; i < pts.length - 1; i++) {
    const prev = dedup[dedup.length - 1]
    if (Math.hypot(pts[i].sx - prev.sx, pts[i].sy - prev.sy) >= minStepScene) {
      dedup.push(pts[i])
    }
  }
  dedup.push(pts[pts.length - 1])
  if (dedup.length <= 2) {
    return dedup.map((pt) => ({ x: pt.sx, y: pt.sy, p: pt.p }))
  }

  // 1 lượt Chaikin nhẹ (tỉ lệ 0.22 / 0.78) giúp bo tròn các gãy khúc vi mô nhưng vẫn giữ nét góc chữ nhỏ sắc nét
  const out: { x: number; y: number; p: number }[] = [{ x: dedup[0].sx, y: dedup[0].sy, p: dedup[0].p }]
  for (let i = 0; i < dedup.length - 1; i++) {
    const a = dedup[i]
    const b = dedup[i + 1]
    if (i > 0) {
      out.push({
        x: a.sx * 0.78 + b.sx * 0.22,
        y: a.sy * 0.78 + b.sy * 0.22,
        p: a.p * 0.78 + b.p * 0.22,
      })
    }
    if (i < dedup.length - 2) {
      out.push({
        x: a.sx * 0.22 + b.sx * 0.78,
        y: a.sy * 0.22 + b.sy * 0.78,
        p: a.p * 0.22 + b.p * 0.78,
      })
    }
  }
  const last = dedup[dedup.length - 1]
  out.push({ x: last.sx, y: last.sy, p: last.p })
  return out
}

/**
 * Lớp nhận mực trực tiếp độ trễ thấp tích hợp Windows DirectInk (Delegated Ink Trails):
 * - Kết nối trực tiếp Windows DWM hardware ink (`navigator.ink.requestPresenter`) + Canvas `desynchronized: true`
 * - Bộ lọc thích nghi One-Euro + làm mượt Chaikin cho nét chữ nhỏ sắc nét, không răng cưa
 * - Chặn triệt để lỗi giữ/dính nét (kiểm tra `(e.buttons & 1) === 0` ở cả `pointerrawupdate` & `pointermove` + `window.pointerup`)
 * - Palm Rejection có hồi tố: hủy bỏ nét chạm lòng bàn tay nếu OS phát `pointercancel` hoặc bút vừa chạm xuống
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

    // Khởi tạo Windows DirectInk / Delegated Ink Presenter (vẽ đuôi mực trực tiếp ở tầng OS DWM)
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
    let activePointerType = ''
    let strokeStartTime = 0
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

    const filterX = new OneEuro1D(1.6, 0.018, 1.0)
    const filterY = new OneEuro1D(1.6, 0.018, 1.0)

    const clearCanvas = () => {
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, canvas.width, canvas.height)
    }

    const releaseCapture = (pid: number | null) => {
      if (pid === null) return
      try {
        if (canvas.hasPointerCapture(pid)) canvas.releasePointerCapture(pid)
      } catch {
        // Bỏ qua
      }
    }

    /** Hủy bỏ hoàn toàn nét đang vẽ (dùng cho Palm Rejection hồi tố khi OS gửi pointercancel cho chạm lòng bàn tay). */
    const discardStroke = () => {
      if (!drawing) return
      drawing = false
      const pid = activePointerId
      activePointerId = null
      activePointerType = ''
      samples = []
      filterX.reset()
      filterY.reset()
      releaseCapture(pid)
      clearCanvas()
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

      const pressureMul = hasRealPressure ? 0.65 + 0.75 * curr.p : 1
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

    const pushSample = (clientX: number, clientY: number, pressure: number, pointerType: string, tMs: number) => {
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
      // Lọc nhiễu vi mô (< 0.4px) trước khi qua bộ lọc One-Euro
      if (last && Math.hypot(lx - last.lx, ly - last.ly) < 0.4) return

      lx = filterX.filter(lx, tMs)
      ly = filterY.filter(ly, tMs)
      sx = lx / vp.zoom - vp.scrollX
      sy = ly / vp.zoom - vp.scrollY

      const rawP = pointerType === 'pen' && pressure > 0 ? pressure : 0.5
      if (pointerType === 'pen' && pressure > 0 && Math.abs(pressure - 0.5) > 0.01) {
        hasRealPressure = true
      }
      smoothedP = samples.length === 0 ? rawP : smoothedP + (rawP - smoothedP) * 0.3
      const p = smoothedP

      const next: RawSample = { lx, ly, sx, sy, p, t: tMs }
      const prev1 = samples[samples.length - 1] ?? null
      const prev2 = samples[samples.length - 2] ?? null
      samples.push(next)

      if (prev1) {
        drawSegment(prev2, prev1, next)
      } else {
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
      activePointerType = ''
      filterX.reset()
      filterY.reset()
      releaseCapture(pid)
      clearCanvas()
      if (captured.length === 0) return

      // Khử móc nhiễu rất nhỏ khi nhấc ngòi bút bảng điện tử (XP-Pen / Wacom / Surface)
      if (captured.length > 3) {
        const tail = captured[captured.length - 1]
        const prev = captured[captured.length - 2]
        if (tail.p < 0.08 && Math.hypot(tail.lx - prev.lx, tail.ly - prev.ly) < 2.0) {
          captured.pop()
        }
      }

      const smoothPts = smoothStrokeForCommit(captured, 0.55 / Math.max(0.5, vp.zoom))
      commitDirectFreedrawStroke({
        points: smoothPts,
        hasRealPressure,
        strokeColor: style.strokeColor,
        strokeWidth: style.strokeWidth,
        opacity: style.opacity,
        strokeStyle: style.strokeStyle,
      })
    }

    const isPalmTouch = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') return false
      if (e.width > 22 || e.height > 22) return true
      if (penDetected && (drawing || performance.now() - lastPenTime < 350)) return true
      return false
    }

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

    const updateOsInkTrail = (e: PointerEvent) => {
      if (!presenterRef.current || !e.isTrusted) return
      try {
        presenterRef.current.updateInkTrailStartPoint(e, {
          color: style.strokeColor,
          diameter: Math.max(1, style.strokeWidth * 3.0 * vp.zoom),
        })
      } catch {
        // Bỏ qua nếu màu/kích thước không hợp lệ với OS presenter
      }
    }

    const onPointerDown = (e: PointerEvent) => {
      if (isPalmTouch(e)) {
        e.preventDefault()
        return
      }
      if (e.pointerType === 'pen') {
        penDetected = true
        lastPenTime = performance.now()
        // Palm rejection hồi tố: nếu lòng bàn tay vừa chạm (< 100ms trước) thì hủy nét chạm đó ngay
        if (drawing && activePointerType === 'touch' && performance.now() - strokeStartTime < 120) {
          discardStroke()
        }
      }

      // 1 ngón tay kéo cuộn trang khi đang dùng bút điện tử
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

      // Nút bên thân bút hoặc đầu tẩy đuôi bút -> Tẩy tức thời
      const isStylusEraser =
        e.pointerType === 'pen' && (e.button === 5 || e.button === 2 || (e.buttons & 32) !== 0 || (e.buttons & 2) !== 0)
      if (isStylusEraser) {
        e.preventDefault()
        if (drawing) finishStroke()
        tempEraserPointerId = e.pointerId
        activateBoardTool('eraser')
        forwardPointerToExcalidraw('pointerdown', e)
        return
      }

      if (e.button !== 0) return
      // Nếu nét cũ bị kẹt vì driver rơi pointerup trước đó -> kết thúc nét cũ ngay trước khi bắt đầu nét mới
      if (drawing) finishStroke()

      e.preventDefault()
      if (document.activeElement instanceof HTMLButtonElement) {
        document.activeElement.blur()
      }
      resize()
      rect = canvas.getBoundingClientRect()
      vp = getViewport()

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
      activePointerType = e.pointerType
      strokeStartTime = performance.now()
      hasRealPressure = false
      smoothedP = e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : 0.5
      samples = []
      filterX.reset()
      filterY.reset()
      clearCanvas()
      try {
        canvas.setPointerCapture(e.pointerId)
      } catch {
        // Bỏ qua
      }
      pushSample(e.clientX, e.clientY, e.pressure, e.pointerType, e.timeStamp || performance.now())
      updateOsInkTrail(e)
    }

    const supportsRawUpdate = 'onpointerrawupdate' in window
    let handledByRaw = false

    const handleMoveEvent = (e: PointerEvent, isRaw: boolean) => {
      if (!drawing) return
      // Chống giữ/dính nét tuyệt đối: nếu nút chính không còn được giữ (ngòi bút đã nhấc nhưng driver rơi pointerup) -> chốt nét ngay!
      if ((e.buttons & 1) === 0) {
        finishStroke()
        return
      }
      if (e.pointerId !== activePointerId) return
      if (e.pointerType === 'pen') {
        penDetected = true
        lastPenTime = performance.now()
      }

      const coalesced = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : []
      if (coalesced.length > 0) {
        for (const pt of coalesced) {
          pushSample(pt.clientX, pt.clientY, pt.pressure, pt.pointerType, pt.timeStamp || performance.now())
        }
      } else {
        pushSample(e.clientX, e.clientY, e.pressure, e.pointerType, e.timeStamp || performance.now())
      }

      if (!isRaw) updateOsInkTrail(e)
    }

    const onRawUpdate = (e: Event) => {
      const pe = e as PointerEvent
      if (!drawing) return
      if ((pe.buttons & 1) === 0) {
        finishStroke()
        return
      }
      if (pe.pointerId !== activePointerId) return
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
        if ((e.buttons & (2 | 32)) === 0) {
          tempEraserPointerId = null
          forwardPointerToExcalidraw('pointerup', e)
          activateBoardTool('freedraw')
          return
        }
        forwardPointerToExcalidraw('pointermove', e)
        return
      }
      if (!drawing) return
      // Kiểm tra `(e.buttons & 1) === 0` NGAY CẢ KHI `handledByRaw === true` để triệt tiêu 100% lỗi giữ nét
      if ((e.buttons & 1) === 0) {
        finishStroke()
        return
      }
      if (e.pointerId !== activePointerId) return
      if (handledByRaw) {
        handledByRaw = false
        updateOsInkTrail(e)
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
      if (drawing && e.pointerId === activePointerId) finishStroke()
    }

    const onPointerCancel = (e: PointerEvent) => {
      if (touchPanning && e.pointerId === touchPanning.pointerId) {
        touchPanning = null
        return
      }
      if (drawing && e.pointerId === activePointerId) {
        // Nếu OS hủy sự kiện chạm tay (nhận ra là lòng bàn tay) -> loại bỏ nét thay vì chấm điểm rác
        if (activePointerType === 'touch') discardStroke()
        else finishStroke()
      }
    }

    const onVisibilityChange = () => {
      if (document.hidden && drawing) finishStroke()
    }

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
    canvas.addEventListener('pointercancel', onPointerCancel)
    canvas.addEventListener('lostpointercapture', finishStroke)
    canvas.addEventListener('wheel', onWheel, { passive: true })
    window.addEventListener('pointerup', onPointerUp, { capture: true })
    window.addEventListener('pointercancel', onPointerCancel, { capture: true })
    window.addEventListener('blur', finishStroke)
    document.addEventListener('visibilitychange', onVisibilityChange)

    return () => {
      ro.disconnect()
      canvas.removeEventListener('pointerdown', onPointerDown)
      if (supportsRawUpdate) {
        canvas.removeEventListener('pointerrawupdate', onRawUpdate)
      }
      canvas.removeEventListener('pointermove', onPointerMove)
      canvas.removeEventListener('pointerup', onPointerUp)
      canvas.removeEventListener('pointercancel', onPointerCancel)
      canvas.removeEventListener('lostpointercapture', finishStroke)
      canvas.removeEventListener('wheel', onWheel)
      window.removeEventListener('pointerup', onPointerUp, { capture: true })
      window.removeEventListener('pointercancel', onPointerCancel, { capture: true })
      window.removeEventListener('blur', finishStroke)
      document.removeEventListener('visibilitychange', onVisibilityChange)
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
        WebkitTouchCallout: 'none',
        overscrollBehavior: 'none',
      }}
    />
  )
}

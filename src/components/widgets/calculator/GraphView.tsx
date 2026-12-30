import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Crosshair, PenLine, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react'
import { insertImage } from '../../canvas/boardApi'
import { evaluateText, formatNumber, parseTextToExpr } from './mathEngine'
import MemoryBar from './MemoryBar'
import {
  computeNiceTicks,
  DEFAULT_GRAPH_VIEWPORT,
  evaluateTracePoint,
  panViewport,
  sampleFunction,
  screenToWorld,
  worldToScreen,
  zoomViewport,
} from './graphMath'
import {
  applyGraphExpr,
  getCalculatorState,
  resetMemory,
  setGraphExpr,
  setGraphViewport,
  setTraceEnabled,
  setTraceX,
  storeCurrentToVar,
  toggleStoPending,
  useCalculatorState,
} from './calculatorState'
import type { MemoryVar } from './types'

const SAMPLE_FUNCTIONS = ['x^2 - 4', 'sin(x)', 'e^x', 'ln(x)', '1/x']
const CANVAS_W = 420
const CANVAS_H = 260

function formatTickLabel(val: number): string {
  if (Math.abs(val) < 1e-12) return '0'
  if (Math.abs(val) >= 1e4 || (Math.abs(val) > 0 && Math.abs(val) < 1e-3)) {
    return val.toExponential(1)
  }
  return Number(val.toPrecision(4)).toString()
}

export default function GraphView() {
  const st = useCalculatorState()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const panRef = useRef<{ lastX: number; lastY: number } | null>(null)
  const [draggingPan, setDraggingPan] = useState(false)
  const [boardNotice, setBoardNotice] = useState('')

  const parseError = useMemo(() => {
    const raw = st.graphAppliedExpr.trim()
    if (!raw) return 'Vui lòng nhập biểu thức hàm số y = f(x)'
    try {
      parseTextToExpr(raw)
      const check = evaluateText(raw, {
        x: 1,
        angleUnit: st.angleUnit,
        vars: st.memory,
        ans: st.ans,
      })
      if (!check.ok && check.error.code === 'SYNTAX_ERROR') {
        return check.error.message
      }
      return ''
    } catch (err) {
      return err instanceof Error ? err.message : 'Lỗi cú pháp biểu thức hàm số'
    }
  }, [st.graphAppliedExpr, st.angleUnit, st.memory, st.ans])

  const series = useMemo(() => {
    if (parseError) return null
    return sampleFunction(st.graphAppliedExpr, st.graphViewport, 360, st.angleUnit, {
      vars: st.memory,
      ans: st.ans,
    })
  }, [st.graphAppliedExpr, st.graphViewport, st.angleUnit, st.memory, st.ans, parseError])

  const traceY = useMemo(() => {
    if (!st.traceEnabled || parseError) return null
    return evaluateTracePoint(st.graphAppliedExpr, st.traceX, st.angleUnit, {
      vars: st.memory,
      ans: st.ans,
    })
  }, [st.traceEnabled, st.traceX, st.graphAppliedExpr, st.angleUnit, st.memory, st.ans, parseError])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || typeof window === 'undefined') return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const dpr = Math.max(1, window.devicePixelRatio || 1)
    const targetW = Math.round(CANVAS_W * dpr)
    const targetH = Math.round(CANVAS_H * dpr)
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW
      canvas.height = targetH
    }

    ctx.save()
    ctx.scale(dpr, dpr)

    // LCD-inspired clean plot background
    ctx.fillStyle = '#F3F6F1'
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H)

    const vp = st.graphViewport
    const xTicks = computeNiceTicks(vp.xMin, vp.xMax, 8)
    const yTicks = computeNiceTicks(vp.yMin, vp.yMax, 6)

    // Grid lines
    ctx.strokeStyle = '#DCE3D8'
    ctx.lineWidth = 1
    ctx.beginPath()
    for (const tx of xTicks) {
      const { sx } = worldToScreen(tx, 0, vp, CANVAS_W, CANVAS_H)
      ctx.moveTo(sx, 0)
      ctx.lineTo(sx, CANVAS_H)
    }
    for (const ty of yTicks) {
      const { sy } = worldToScreen(0, ty, vp, CANVAS_W, CANVAS_H)
      ctx.moveTo(0, sy)
      ctx.lineTo(CANVAS_W, sy)
    }
    ctx.stroke()

    // Axes
    const origin = worldToScreen(0, 0, vp, CANVAS_W, CANVAS_H)
    ctx.strokeStyle = '#3E4A44'
    ctx.lineWidth = 1.4
    ctx.beginPath()
    if (origin.sy >= 0 && origin.sy <= CANVAS_H) {
      ctx.moveTo(0, origin.sy)
      ctx.lineTo(CANVAS_W, origin.sy)
    }
    if (origin.sx >= 0 && origin.sx <= CANVAS_W) {
      ctx.moveTo(origin.sx, 0)
      ctx.lineTo(origin.sx, CANVAS_H)
    }
    ctx.stroke()

    // Tick labels
    ctx.fillStyle = '#4A5950'
    ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace'
    const labelY = Math.min(CANVAS_H - 12, Math.max(12, origin.sy + 12))
    const labelX = Math.min(CANVAS_W - 30, Math.max(4, origin.sx + 4))

    for (const tx of xTicks) {
      if (Math.abs(tx) < 1e-12) continue
      const { sx } = worldToScreen(tx, 0, vp, CANVAS_W, CANVAS_H)
      if (sx > 14 && sx < CANVAS_W - 14) {
        ctx.fillText(formatTickLabel(tx), sx - 8, labelY)
      }
    }
    for (const ty of yTicks) {
      if (Math.abs(ty) < 1e-12) continue
      const { sy } = worldToScreen(0, ty, vp, CANVAS_W, CANVAS_H)
      if (sy > 10 && sy < CANVAS_H - 8) {
        ctx.fillText(formatTickLabel(ty), labelX, sy + 3)
      }
    }

    // Function curve
    if (series) {
      ctx.strokeStyle = '#B83227'
      ctx.lineWidth = 2
      ctx.lineJoin = 'round'
      ctx.lineCap = 'round'

      for (const seg of series.segments) {
        if (seg.length < 2) continue
        ctx.beginPath()
        for (let i = 0; i < seg.length; i++) {
          const { sx, sy } = worldToScreen(seg[i].x, seg[i].y, vp, CANVAS_W, CANVAS_H)
          if (i === 0) ctx.moveTo(sx, sy)
          else ctx.lineTo(sx, sy)
        }
        ctx.stroke()
      }
    }

    // Trace crosshair & marker
    if (st.traceEnabled) {
      const { sx, sy } = worldToScreen(st.traceX, traceY ?? 0, vp, CANVAS_W, CANVAS_H)
      if (sx >= 0 && sx <= CANVAS_W) {
        ctx.strokeStyle = '#C8925A'
        ctx.lineWidth = 1
        ctx.setLineDash([4, 3])
        ctx.beginPath()
        ctx.moveTo(sx, 0)
        ctx.lineTo(sx, CANVAS_H)
        if (traceY !== null && sy >= 0 && sy <= CANVAS_H) {
          ctx.moveTo(0, sy)
          ctx.lineTo(CANVAS_W, sy)
        }
        ctx.stroke()
        ctx.setLineDash([])

        if (traceY !== null && sy >= -6 && sy <= CANVAS_H + 6) {
          ctx.fillStyle = '#162019'
          ctx.beginPath()
          ctx.arc(sx, sy, 4.5, 0, Math.PI * 2)
          ctx.fill()
          ctx.strokeStyle = '#C8925A'
          ctx.lineWidth = 2
          ctx.stroke()
        }
      }
    }

    ctx.restore()
  }, [st.graphViewport, st.traceEnabled, st.traceX, series, traceY])

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return
    const rect = e.currentTarget.getBoundingClientRect()
    const sx = ((e.clientX - rect.left) / rect.width) * CANVAS_W
    const sy = ((e.clientY - rect.top) / rect.height) * CANVAS_H

    if (st.traceEnabled && e.shiftKey) {
      const { wx } = screenToWorld(sx, sy, st.graphViewport, CANVAS_W, CANVAS_H)
      setTraceX(wx)
      return
    }

    e.currentTarget.setPointerCapture(e.pointerId)
    panRef.current = { lastX: e.clientX, lastY: e.clientY }
    setDraggingPan(true)
  }

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    if (panRef.current) {
      const dx = ((e.clientX - panRef.current.lastX) / rect.width) * CANVAS_W
      const dy = ((e.clientY - panRef.current.lastY) / rect.height) * CANVAS_H
      panRef.current = { lastX: e.clientX, lastY: e.clientY }
      setGraphViewport(panViewport(st.graphViewport, dx, dy, CANVAS_W, CANVAS_H))
      return
    }

    if (st.traceEnabled) {
      const sx = ((e.clientX - rect.left) / rect.width) * CANVAS_W
      const sy = ((e.clientY - rect.top) / rect.height) * CANVAS_H
      const { wx } = screenToWorld(sx, sy, st.graphViewport, CANVAS_W, CANVAS_H)
      setTraceX(wx)
    }
  }

  const handleCanvasPointerUp = () => {
    panRef.current = null
    setDraggingPan(false)
  }

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const rect = canvas.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) return
      const sx = ((e.clientX - rect.left) / rect.width) * CANVAS_W
      const sy = ((e.clientY - rect.top) / rect.height) * CANVAS_H
      const vp = getCalculatorState().graphViewport
      const centerWorld = screenToWorld(sx, sy, vp, CANVAS_W, CANVAS_H)
      const factor = e.deltaY < 0 ? 0.85 : 1.18
      setGraphViewport(zoomViewport(vp, factor, centerWorld))
    }
    canvas.addEventListener('wheel', onWheel, { passive: false })
    return () => {
      canvas.removeEventListener('wheel', onWheel)
    }
  }, [])

  const stepTrace = (dir: -1 | 1) => {
    const step = (st.graphViewport.xMax - st.graphViewport.xMin) / 40
    setTraceEnabled(true)
    setTraceX(st.traceX + dir * step)
  }

  const insertGraphToBoard = () => {
    const canvas = canvasRef.current
    if (!canvas) return
    const dataURL = canvas.toDataURL('image/png')
    if (insertImage(dataURL, 'image/png', CANVAS_W, CANVAS_H)) {
      setBoardNotice('Đã chèn đồ thị lên bảng!')
      if (typeof window !== 'undefined') {
        window.setTimeout(() => setBoardNotice(''), 1800)
      }
    }
  }

  return (
    <div className="space-y-2.5">
      {/* Expression input row */}
      <div className="flex items-center gap-1.5">
        <span className="shrink-0 font-mono text-xs font-semibold text-[#C8925A]">y =</span>
        <input
          type="text"
          value={st.graphExpr}
          onChange={(e) => setGraphExpr(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') applyGraphExpr()
          }}
          placeholder="Nhập f(x), VD: x^2 - 4, sin(x), 1/x"
          className="min-w-0 flex-1 rounded-md border border-[#3E4A44] bg-[#232B27] px-2.5 py-1.5 font-mono text-xs text-[#F5F3EE] outline-none focus:border-[#C8925A]"
        />
        <button
          type="button"
          onClick={() => applyGraphExpr()}
          className="shrink-0 rounded-md bg-[#4E9A6F] px-3 py-1.5 text-xs font-semibold text-[#F5F3EE] hover:bg-[#3F815B]"
        >
          Vẽ đồ thị
        </button>
      </div>

      {/* Memory variables bar */}
      <MemoryBar
        memory={st.memory}
        assignedVars={st.assignedVars}
        stoPending={st.stoPending}
        stoMessage={st.stoMessage}
        onToggleSto={toggleStoPending}
        onPressVar={(v: MemoryVar) => {
          if (st.stoPending) {
            storeCurrentToVar(v)
          } else {
            applyGraphExpr(`${st.graphExpr}${v}`)
          }
        }}
        onResetMemory={resetMemory}
      />

      {/* Quick sample chips */}
      <div className="flex flex-wrap items-center gap-1">
        <span className="text-[11px] text-[#B9C0BC]">Mẫu nhanh:</span>
        {SAMPLE_FUNCTIONS.map((sample) => (
          <button
            key={sample}
            type="button"
            onClick={() => applyGraphExpr(sample)}
            className={`rounded border px-1.5 py-0.5 font-mono text-[11px] transition ${
              st.graphAppliedExpr === sample
                ? 'border-[#C8925A] bg-[#C8925A]/20 text-[#C8925A]'
                : 'border-[#3E4A44] bg-[#232B27] text-[#B9C0BC] hover:text-[#F5F3EE]'
            }`}
          >
            {sample}
          </button>
        ))}
      </div>

      {parseError && (
        <div className="rounded-lg border border-[#B83227] bg-[#B83227]/15 px-3 py-1.5 text-xs text-[#F5F3EE]">
          {parseError}
        </div>
      )}

      {/* Plot Canvas */}
      <div className="overflow-hidden rounded-lg border-2 border-[#3E4A44] bg-[#F3F6F1]">
        <canvas
          ref={canvasRef}
          style={{ width: '100%', height: `${CANVAS_H}px` }}
          onPointerDown={handleCanvasPointerDown}
          onPointerMove={handleCanvasPointerMove}
          onPointerUp={handleCanvasPointerUp}
          onPointerCancel={handleCanvasPointerUp}
          title="Kéo để di chuyển vùng nhìn · Lăn chuột để phóng to / thu nhỏ"
          className={`block touch-none ${draggingPan ? 'cursor-grabbing' : st.traceEnabled ? 'cursor-crosshair' : 'cursor-grab'}`}
        />
      </div>

      {/* Controls & Trace Readout */}
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setGraphViewport(zoomViewport(st.graphViewport, 0.75))}
            title="Phóng to"
            className="flex items-center gap-1 rounded border border-[#3E4A44] bg-[#232B27] px-2 py-1 text-[11px] text-[#F5F3EE] hover:bg-[#36423C]"
          >
            <ZoomIn size={13} /> Zoom +
          </button>
          <button
            type="button"
            onClick={() => setGraphViewport(zoomViewport(st.graphViewport, 1.33))}
            title="Thu nhỏ"
            className="flex items-center gap-1 rounded border border-[#3E4A44] bg-[#232B27] px-2 py-1 text-[11px] text-[#F5F3EE] hover:bg-[#36423C]"
          >
            <ZoomOut size={13} /> Zoom -
          </button>
          <button
            type="button"
            onClick={() => setGraphViewport({ ...DEFAULT_GRAPH_VIEWPORT })}
            title="Đặt lại vùng nhìn mặc định"
            className="flex items-center gap-1 rounded border border-[#3E4A44] bg-[#232B27] px-2 py-1 text-[11px] text-[#B9C0BC] hover:bg-[#36423C] hover:text-[#F5F3EE]"
          >
            <RotateCcw size={12} /> Đặt lại
          </button>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setTraceEnabled(!st.traceEnabled)}
            title="Bật/tắt chế độ truy vết tọa độ (Trace)"
            className={`flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium transition ${
              st.traceEnabled
                ? 'border-[#C8925A] bg-[#C8925A] text-[#162019]'
                : 'border-[#3E4A44] bg-[#232B27] text-[#F5F3EE] hover:bg-[#36423C]'
            }`}
          >
            <Crosshair size={13} /> Truy vết
          </button>
          <button
            type="button"
            onClick={insertGraphToBoard}
            title="Chèn ảnh đồ thị hiện tại lên bảng vẽ"
            className="flex items-center gap-1 rounded bg-[#B83227] px-2.5 py-1 text-[11px] font-medium text-[#F5F3EE] hover:bg-[#99261D]"
          >
            <PenLine size={12} /> Chèn lên bảng
          </button>
        </div>
      </div>

      {st.traceEnabled && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-[#3E4A44] bg-[#232B27] px-2.5 py-1.5 font-mono text-xs">
          <div className="flex items-center gap-1.5">
            <span className="text-[#C8925A]">x = {formatNumber(st.traceX)}</span>
            <span className="text-[#B9C0BC]">|</span>
            <span className="text-[#F5F3EE]">
              y = {traceY !== null ? formatNumber(traceY) : 'Không xác định'}
            </span>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => stepTrace(-1)}
              title="Dịch điểm truy vết sang trái"
              className="rounded border border-[#3E4A44] bg-[#2D3732] p-1 text-[#F5F3EE] hover:bg-[#3E4A44]"
            >
              <ChevronLeft size={13} />
            </button>
            <button
              type="button"
              onClick={() => stepTrace(1)}
              title="Dịch điểm truy vết sang phải"
              className="rounded border border-[#3E4A44] bg-[#2D3732] p-1 text-[#F5F3EE] hover:bg-[#3E4A44]"
            >
              <ChevronRight size={13} />
            </button>
          </div>
        </div>
      )}

      {boardNotice && (
        <div className="text-right text-[11px] font-medium text-[#4E9A6F]">{boardNotice}</div>
      )}
    </div>
  )
}

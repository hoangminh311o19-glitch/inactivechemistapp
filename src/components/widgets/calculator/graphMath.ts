import { evaluateExpr, evaluateText } from './mathEngine'
import type { AngleUnit, ExprSequence, MemoryVar } from './types'

export interface GraphViewport {
  xMin: number
  xMax: number
  yMin: number
  yMax: number
}

export interface ScreenPoint {
  sx: number
  sy: number
}

export interface WorldPoint {
  wx: number
  wy: number
}

export interface GraphSampleSeries {
  segments: { x: number; y: number }[][]
  samples: { x: number; y: number | null }[]
}

export const DEFAULT_GRAPH_VIEWPORT: GraphViewport = {
  xMin: -10,
  xMax: 10,
  yMin: -6.5,
  yMax: 6.5,
}

const MIN_SPAN = 1e-6
const MAX_SPAN = 1e8

export function worldToScreen(
  wx: number,
  wy: number,
  vp: GraphViewport,
  width: number,
  height: number,
): ScreenPoint {
  const xSpan = vp.xMax - vp.xMin
  const ySpan = vp.yMax - vp.yMin
  const sx = ((wx - vp.xMin) / xSpan) * width
  const sy = ((vp.yMax - wy) / ySpan) * height
  return { sx, sy }
}

export function screenToWorld(
  sx: number,
  sy: number,
  vp: GraphViewport,
  width: number,
  height: number,
): WorldPoint {
  const xSpan = vp.xMax - vp.xMin
  const ySpan = vp.yMax - vp.yMin
  const wx = vp.xMin + (sx / width) * xSpan
  const wy = vp.yMax - (sy / height) * ySpan
  return { wx, wy }
}

export function zoomViewport(
  vp: GraphViewport,
  factor: number,
  centerWorld?: WorldPoint,
): GraphViewport {
  if (!Number.isFinite(factor) || factor <= 0) return vp
  const cx = centerWorld?.wx ?? 0.5 * (vp.xMin + vp.xMax)
  const cy = centerWorld?.wy ?? 0.5 * (vp.yMin + vp.yMax)

  const curXSpan = vp.xMax - vp.xMin
  const curYSpan = vp.yMax - vp.yMin

  const nextXSpan = Math.max(MIN_SPAN, Math.min(MAX_SPAN, curXSpan * factor))
  const nextYSpan = Math.max(MIN_SPAN, Math.min(MAX_SPAN, curYSpan * factor))

  const rx = curXSpan > 0 ? (cx - vp.xMin) / curXSpan : 0.5
  const ry = curYSpan > 0 ? (cy - vp.yMin) / curYSpan : 0.5

  const xMin = cx - rx * nextXSpan
  const xMax = xMin + nextXSpan
  const yMin = cy - ry * nextYSpan
  const yMax = yMin + nextYSpan

  return { xMin, xMax, yMin, yMax }
}

export function panViewport(
  vp: GraphViewport,
  dxPx: number,
  dyPx: number,
  width: number,
  height: number,
): GraphViewport {
  if (width <= 0 || height <= 0) return vp
  const xSpan = vp.xMax - vp.xMin
  const ySpan = vp.yMax - vp.yMin
  const dWx = -(dxPx / width) * xSpan
  const dWy = (dyPx / height) * ySpan
  return {
    xMin: vp.xMin + dWx,
    xMax: vp.xMax + dWx,
    yMin: vp.yMin + dWy,
    yMax: vp.yMax + dWy,
  }
}

export function computeNiceTicks(min: number, max: number, targetCount = 8): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min || targetCount < 1) {
    return []
  }
  const range = max - min
  const roughStep = range / targetCount
  const mag = Math.pow(10, Math.floor(Math.log10(roughStep)))
  const norm = roughStep / mag

  let niceNorm: number
  if (norm <= 1.5) niceNorm = 1
  else if (norm <= 3) niceNorm = 2
  else if (norm <= 7) niceNorm = 5
  else niceNorm = 10

  const step = niceNorm * mag
  const startIdx = Math.ceil(min / step - 1e-9)
  const endIdx = Math.floor(max / step + 1e-9)

  const ticks: number[] = []
  for (let i = startIdx; i <= endIdx; i++) {
    const val = i * step
    // Eliminate tiny IEEE-754 decimal drift on tick values (e.g. 0.30000000000000004)
    const clean = Math.abs(val) < step * 1e-9 ? 0 : Number(val.toPrecision(12))
    ticks.push(clean)
  }
  return ticks
}

export function evaluateTracePoint(
  expr: ExprSequence | string,
  x: number,
  angleUnit: AngleUnit = 'rad',
  extraCtx?: { vars?: Partial<Record<MemoryVar, number>>; ans?: number },
): number | null {
  if (!Number.isFinite(x)) return null
  const ctx = { x, angleUnit, vars: extraCtx?.vars, ans: extraCtx?.ans }
  const res = typeof expr === 'string' ? evaluateText(expr, ctx) : evaluateExpr(expr, ctx)
  if (!res.ok || !Number.isFinite(res.value)) return null
  return res.value
}

export function sampleFunction(
  expr: ExprSequence | string,
  vp: GraphViewport,
  sampleCount: number,
  angleUnit: AngleUnit = 'rad',
  extraCtx?: { vars?: Partial<Record<MemoryVar, number>>; ans?: number },
): GraphSampleSeries {
  const count = Math.max(2, Math.floor(sampleCount))
  const xSpan = vp.xMax - vp.xMin
  const ySpan = Math.max(1e-9, vp.yMax - vp.yMin)

  const samples: { x: number; y: number | null }[] = []
  for (let i = 0; i < count; i++) {
    const x = vp.xMin + (i / (count - 1)) * xSpan
    const y = evaluateTracePoint(expr, x, angleUnit, extraCtx)
    samples.push({ x, y })
  }

  const segments: { x: number; y: number }[][] = []
  let current: { x: number; y: number }[] = []

  const flushSegment = () => {
    if (current.length > 0) {
      segments.push(current)
      current = []
    }
  }

  for (let i = 0; i < samples.length; i++) {
    const pt = samples[i]
    if (pt.y === null) {
      flushSegment()
      continue
    }

    if (current.length === 0) {
      current.push({ x: pt.x, y: pt.y })
      continue
    }

    const prev = current[current.length - 1]
    const dy = Math.abs(pt.y - prev.y)
    const signFlip = prev.y * pt.y < 0

    let shouldSplit = false
    if ((signFlip && dy > 0.5 * ySpan) || dy > 0.5 * ySpan) {
      const xm = 0.5 * (prev.x + pt.x)
      const ym = evaluateTracePoint(expr, xm, angleUnit, extraCtx)
      if (ym === null) {
        shouldSplit = true
      } else if (signFlip) {
        // Monotonicity test: a continuous crossing satisfies (ym - y1)*(y2 - ym) >= 0,
        // whereas a pole flips direction (ym goes beyond y1 or y2).
        const mono = (ym - prev.y) * (pt.y - ym)
        if (mono < 0 || (dy > 1.8 * ySpan && Math.abs(ym) > 2 * ySpan)) {
          shouldSplit = true
        }
      } else {
        // Same-sign large jump (e.g. 1/x^2 near 0)
        const maxEndpoint = Math.max(Math.abs(prev.y), Math.abs(pt.y), ySpan)
        if (Math.abs(ym) > 4 * maxEndpoint) {
          shouldSplit = true
        }
      }
    }

    if (shouldSplit) {
      flushSegment()
      current.push({ x: pt.x, y: pt.y })
    } else {
      current.push({ x: pt.x, y: pt.y })
    }
  }

  flushSegment()
  return { segments, samples }
}

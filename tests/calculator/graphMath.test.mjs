import test from 'node:test'
import assert from 'node:assert/strict'
import { loadPureModule, assertApprox } from './helpers.mjs'

const {
  DEFAULT_GRAPH_VIEWPORT,
  worldToScreen,
  screenToWorld,
  zoomViewport,
  panViewport,
  computeNiceTicks,
  evaluateTracePoint,
  sampleFunction,
} = await loadPureModule('graphMath.ts')
const { evaluateText } = await loadPureModule('mathEngine.ts')

test('R4: worldToScreen and screenToWorld are exact inverses', () => {
  const width = 640
  const height = 420
  const vp = { xMin: -8, xMax: 12, yMin: -5, yMax: 7 }

  const points = [
    { wx: 0, wy: 0 },
    { wx: -8, wy: 7 },
    { wx: 12, wy: -5 },
    { wx: 3.14159, wy: -2.71828 },
  ]
  for (const pt of points) {
    const scr = worldToScreen(pt.wx, pt.wy, vp, width, height)
    const back = screenToWorld(scr.sx, scr.sy, vp, width, height)
    assertApprox(back.wx, pt.wx, 1e-9, `round-trip wx (${pt.wx})`)
    assertApprox(back.wy, pt.wy, 1e-9, `round-trip wy (${pt.wy})`)
  }
})

test('R4: zoomViewport preserves focal world point and clamps bounds; panViewport shifts accurately', () => {
  const vp = DEFAULT_GRAPH_VIEWPORT
  const center = { wx: 2.5, wy: -1.5 }
  const zoomedIn = zoomViewport(vp, 0.5, center)

  // Center point must keep same normalized position in viewport
  const normXBefore = (center.wx - vp.xMin) / (vp.xMax - vp.xMin)
  const normXAfter = (center.wx - zoomedIn.xMin) / (zoomedIn.xMax - zoomedIn.xMin)
  const normYBefore = (center.wy - vp.yMin) / (vp.yMax - vp.yMin)
  const normYAfter = (center.wy - zoomedIn.yMin) / (zoomedIn.yMax - zoomedIn.yMin)
  assertApprox(normXAfter, normXBefore, 1e-9, 'zoom center X invariance')
  assertApprox(normYAfter, normYBefore, 1e-9, 'zoom center Y invariance')
  assertApprox(zoomedIn.xMax - zoomedIn.xMin, (vp.xMax - vp.xMin) * 0.5, 1e-9)

  // Span safety clamp
  let tiny = vp
  for (let i = 0; i < 40; i++) tiny = zoomViewport(tiny, 0.25)
  assert.ok(tiny.xMax - tiny.xMin >= 1e-6, 'zoom-in must not collapse below 1e-6')

  let huge = vp
  for (let i = 0; i < 40; i++) huge = zoomViewport(huge, 4)
  assert.ok(huge.xMax - huge.xMin <= 1e8, 'zoom-out must not exceed 1e8')

  // Pan preserves span and shifts opposite to screen drag
  const width = 400
  const height = 260
  const panned = panViewport(vp, 40, -26, width, height)
  assertApprox(panned.xMax - panned.xMin, vp.xMax - vp.xMin, 1e-9)
  assertApprox(panned.yMax - panned.yMin, vp.yMax - vp.yMin, 1e-9)
  // Dragging right (+dxPx) shifts world window left (smaller xMin)
  assert.ok(panned.xMin < vp.xMin)
  // Dragging up (-dyPx) shifts world window down (smaller yMin)
  assert.ok(panned.yMin < vp.yMin)
})

test('R4: computeNiceTicks produces monotonic finite ticks across ranges', () => {
  const ticks = computeNiceTicks(-10, 10, 8)
  assert.ok(ticks.length >= 3)
  for (let i = 0; i < ticks.length; i++) {
    assert.ok(Number.isFinite(ticks[i]))
    assert.ok(ticks[i] >= -10 - 1e-9 && ticks[i] <= 10 + 1e-9)
    if (i > 0) assert.ok(ticks[i] > ticks[i - 1])
  }
})

test('R4: sampleFunction matches evaluateText accurately for polynomial, trig, exp, and log functions', () => {
  const cases = [
    { expr: 'x^2 - 4', vp: { xMin: -5, xMax: 5, yMin: -5, yMax: 25 }, angleUnit: 'rad' },
    { expr: 'sin(x)', vp: { xMin: -6.28, xMax: 6.28, yMin: -2, yMax: 2 }, angleUnit: 'rad' },
    { expr: 'sin(x)', vp: { xMin: -180, xMax: 180, yMin: -2, yMax: 2 }, angleUnit: 'deg' },
    { expr: 'e^x', vp: { xMin: -3, xMax: 3, yMin: -1, yMax: 25 }, angleUnit: 'rad' },
    { expr: 'ln(x)', vp: { xMin: -2, xMax: 8, yMin: -4, yMax: 4 }, angleUnit: 'rad' },
  ]

  for (const tc of cases) {
    const series = sampleFunction(tc.expr, tc.vp, 120, tc.angleUnit)
    assert.ok(series.samples.length >= 120)
    assert.ok(series.segments.length >= 1)

    for (const pt of series.samples) {
      const ev = evaluateText(tc.expr, { x: pt.x, angleUnit: tc.angleUnit })
      if (ev.ok) {
        assert.notEqual(pt.y, null, `Expected valid y for ${tc.expr} at x=${pt.x}`)
        assertApprox(pt.y, ev.value, 1e-12, `${tc.expr} at x=${pt.x}`)
      } else {
        assert.equal(pt.y, null, `Expected null y on domain error for ${tc.expr} at x=${pt.x}`)
      }
    }
  }
})

test('R4: sampleFunction splits poles/discontinuities (1/x, tan(x), ln(x)) without bridging asymptotes', () => {
  const inv = sampleFunction('1/x', { xMin: -10, xMax: 10, yMin: -10, yMax: 10 }, 200, 'rad')
  assert.ok(inv.segments.length >= 2, `1/x should split across x=0, got ${inv.segments.length} segments`)
  for (const seg of inv.segments) {
    // No single segment should contain both x < -0.1 and x > 0.1
    const hasNeg = seg.some((p) => p.x < -0.1)
    const hasPos = seg.some((p) => p.x > 0.1)
    assert.equal(hasNeg && hasPos, false, '1/x segment bridged across x=0 asymptote!')
  }

  const tanSeries = sampleFunction('tan(x)', { xMin: -5, xMax: 5, yMin: -10, yMax: 10 }, 240, 'rad')
  assert.ok(tanSeries.segments.length >= 3, `tan(x) on [-5, 5] should split at ±pi/2, got ${tanSeries.segments.length}`)

  // Continuous steep polynomial x^3 should remain a single continuous segment
  const cubic = sampleFunction('x^3', { xMin: -4, xMax: 4, yMin: -64, yMax: 64 }, 160, 'rad')
  assert.equal(cubic.segments.length, 1, 'Continuous x^3 should not falsely split')
})

test('R4: evaluateTracePoint returns exact value or null for out-of-domain x', () => {
  assertApprox(evaluateTracePoint('x^2 - 4', 3, 'rad'), 5, 1e-12)
  assertApprox(evaluateTracePoint('sin(x)', 30, 'deg'), 0.5, 1e-12)
  assert.equal(evaluateTracePoint('ln(x)', -1, 'rad'), null)
  assert.equal(evaluateTracePoint('1/x', 0, 'rad'), null)
})

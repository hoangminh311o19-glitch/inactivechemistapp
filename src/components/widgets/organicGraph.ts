import { ELEMENTS } from '../../data/elements'

export type BondType = 'single' | 'double' | 'triple' | 'wedge' | 'dash'

export interface OrgAtom {
  id: string
  x: number
  y: number
  /** Rỗng = nguyên tử C ẩn theo công thức khung carbon */
  label: string
}

export interface OrgBond {
  id: string
  from: string
  to: string
  type: BondType
}

export interface OrgGraph {
  atoms: OrgAtom[]
  bonds: OrgBond[]
}

/**
 * Hằng số hình học theo chuẩn ACS Document 1996 (hệ số phóng x2.5 từ gốc 14.4 pt => 1 pt = 2.5 px):
 * - Góc liên kết mặc định: 120° (snap bội số 30°)
 * - Chiều dài liên kết: 14.4 pt -> 36 px
 * - Độ dày nét (lineWidth): 0.6 pt (4.17%) -> 1.5 px
 * - Khoảng cách nét đôi/ba (bondSpacing): 18% -> 6.48 px
 * - Đáy nêm đặc/đứt (boldWidth): 2.0 pt (13.9%) -> 5.0 px
 * - Độ hở quanh nhãn (marginWidth): 1.6 pt (11.1%) -> 4.0 px
 * - Cỡ chữ nhãn nguyên tử: 10 pt (69.4%) -> 25 px, font Times New Roman
 */
export const BOND_LEN = 36
export const ACS_LINE_WIDTH = 1.5
export const ACS_BOND_SPACING = BOND_LEN * 0.18 // 6.48px
export const ACS_BOLD_WIDTH = 5.0
export const ACS_MARGIN_WIDTH = 4.0
export const ACS_FONT_SIZE = 25
export const ACS_FONT_FAMILY = '"Times New Roman", Times, serif'
export const SNAP_DIST = 14

const uid = () => Math.random().toString(36).slice(2, 9)

export const EMPTY_GRAPH: OrgGraph = { atoms: [], bonds: [] }

export function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, ay - by)
}

export function findNearestAtom(graph: OrgGraph, x: number, y: number, radius = SNAP_DIST): OrgAtom | null {
  let best: OrgAtom | null = null
  let bestD = radius
  for (const a of graph.atoms) {
    const d = dist(a.x, a.y, x, y)
    if (d < bestD) {
      bestD = d
      best = a
    }
  }
  return best
}

/** Khoảng cách từ điểm (px,py) đến đoạn thẳng AB */
function pointToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax
  const dy = by - ay
  const lenSq = dx * dx + dy * dy
  if (lenSq === 0) return dist(px, py, ax, ay)
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq))
  return dist(px, py, ax + t * dx, ay + t * dy)
}

export function findNearestBond(graph: OrgGraph, x: number, y: number, radius = 10): OrgBond | null {
  const map = new Map(graph.atoms.map((a) => [a.id, a]))
  let best: OrgBond | null = null
  let bestD = radius
  for (const b of graph.bonds) {
    const a1 = map.get(b.from)
    const a2 = map.get(b.to)
    if (!a1 || !a2) continue
    const d = pointToSegment(x, y, a1.x, a1.y, a2.x, a2.y)
    if (d < bestD) {
      bestD = d
      best = b
    }
  }
  return best
}

/** Tìm góc tự nhiên (bội số 30°, ưu tiên 120°) để nối tiếp một liên kết mới từ nguyên tử đã có. */
export function nextBondAngle(graph: OrgGraph, atom: OrgAtom): number {
  const map = new Map(graph.atoms.map((a) => [a.id, a]))
  const angles: number[] = []
  for (const b of graph.bonds) {
    const otherId = b.from === atom.id ? b.to : b.to === atom.id ? b.from : null
    if (!otherId) continue
    const other = map.get(otherId)
    if (other) angles.push(Math.atan2(other.y - atom.y, other.x - atom.x))
  }
  if (angles.length === 0) return -Math.PI / 6 // -30° (zigzag chuẩn)

  // Thử 12 hướng bội số 30°, chọn hướng cách xa nhất các liên kết đang có
  let bestAngle = -Math.PI / 6
  let bestMinSep = -1
  for (let k = 0; k < 12; k++) {
    const cand = ((k * 30 - 30) * Math.PI) / 180
    let minSep = Math.PI
    for (const a of angles) {
      let diff = Math.abs(cand - a) % (2 * Math.PI)
      if (diff > Math.PI) diff = 2 * Math.PI - diff
      if (diff < minSep) minSep = diff
    }
    if (minSep > bestMinSep + 0.01) {
      bestMinSep = minSep
      bestAngle = cand
    }
  }
  return bestAngle
}

/** Bắt góc bội số 30° khi kéo vẽ liên kết */
export function snapAnglePoint(ax: number, ay: number, px: number, py: number): { x: number; y: number } {
  const raw = Math.atan2(py - ay, px - ax)
  const step = Math.PI / 6
  const snapped = Math.round(raw / step) * step
  return {
    x: Math.round(ax + Math.cos(snapped) * BOND_LEN),
    y: Math.round(ay + Math.sin(snapped) * BOND_LEN),
  }
}

export function addOrUpdateBond(graph: OrgGraph, fromId: string, toId: string, type: BondType): OrgGraph {
  if (fromId === toId) return graph
  const existing = graph.bonds.find(
    (b) => (b.from === fromId && b.to === toId) || (b.from === toId && b.to === fromId),
  )
  if (existing) {
    return {
      ...graph,
      bonds: graph.bonds.map((b) => (b.id === existing.id ? { ...b, type } : b)),
    }
  }
  return {
    ...graph,
    bonds: [...graph.bonds, { id: uid(), from: fromId, to: toId, type }],
  }
}

/** Thêm vòng n cạnh (3, 4, 5, 6); tự ghép đỉnh nếu trùng đỉnh cũ (<14px). */
export function addRing(graph: OrgGraph, sides: number, cx: number, cy: number, aromatic = false): OrgGraph {
  const r = BOND_LEN / (2 * Math.sin(Math.PI / sides))
  const startAngle = sides === 6 ? -Math.PI / 2 : -Math.PI / 2
  const nextAtoms = [...graph.atoms]
  const ringIds: string[] = []

  for (let i = 0; i < sides; i++) {
    const ang = startAngle + (i * 2 * Math.PI) / sides
    const x = Math.round(cx + Math.cos(ang) * r)
    const y = Math.round(cy + Math.sin(ang) * r)
    const hit = nextAtoms.find((a) => dist(a.x, a.y, x, y) < 10)
    if (hit) {
      ringIds.push(hit.id)
    } else {
      const id = uid()
      nextAtoms.push({ id, x, y, label: '' })
      ringIds.push(id)
    }
  }

  let next: OrgGraph = { atoms: nextAtoms, bonds: [...graph.bonds] }
  for (let i = 0; i < sides; i++) {
    const a = ringIds[i]
    const b = ringIds[(i + 1) % sides]
    const type: BondType = aromatic && i % 2 === 0 ? 'double' : 'single'
    next = addOrUpdateBond(next, a, b, type)
  }
  return next
}

export function deleteAtom(graph: OrgGraph, atomId: string): OrgGraph {
  return {
    atoms: graph.atoms.filter((a) => a.id !== atomId),
    bonds: graph.bonds.filter((b) => b.from !== atomId && b.to !== atomId),
  }
}

export function deleteBond(graph: OrgGraph, bondId: string): OrgGraph {
  const bonds = graph.bonds.filter((b) => b.id !== bondId)
  // Xóa các nguyên tử C ẩn bị cô lập sau khi xóa liên kết
  const connected = new Set<string>()
  for (const b of bonds) {
    connected.add(b.from)
    connected.add(b.to)
  }
  const atoms = graph.atoms.filter((a) => connected.has(a.id) || a.label !== '')
  return { atoms, bonds }
}

/** Một vài mẫu hữu cơ phổ biến giúp giáo viên khởi tạo nhanh. */
export function makePreset(kind: 'benzene' | 'ethanol' | 'acetic' | 'phenol' | 'aniline', cx: number, cy: number): OrgGraph {
  if (kind === 'benzene') return addRing(EMPTY_GRAPH, 6, cx, cy, true)

  if (kind === 'phenol' || kind === 'aniline') {
    const ring = addRing(EMPTY_GRAPH, 6, cx, cy, true)
    // Đỉnh trên cùng là ring.atoms[0]
    const top = ring.atoms[0]
    const subId = uid()
    const sub: OrgAtom = { id: subId, x: top.x, y: top.y - BOND_LEN, label: kind === 'phenol' ? 'OH' : 'NH₂' }
    return addOrUpdateBond({ ...ring, atoms: [...ring.atoms, sub] }, top.id, subId, 'single')
  }

  if (kind === 'ethanol') {
    const dx = Math.round(Math.cos(Math.PI / 6) * BOND_LEN)
    const dy = Math.round(Math.sin(Math.PI / 6) * BOND_LEN)
    const a1: OrgAtom = { id: uid(), x: cx - dx, y: cy + dy / 2, label: 'CH₃' }
    const a2: OrgAtom = { id: uid(), x: cx, y: cy - dy / 2, label: '' }
    const a3: OrgAtom = { id: uid(), x: cx + dx, y: cy + dy / 2, label: 'OH' }
    return {
      atoms: [a1, a2, a3],
      bonds: [
        { id: uid(), from: a1.id, to: a2.id, type: 'single' },
        { id: uid(), from: a2.id, to: a3.id, type: 'single' },
      ],
    }
  }

  // acetic acid: CH3-C(=O)-OH
  const dx = Math.round(Math.cos(Math.PI / 6) * BOND_LEN)
  const dy = Math.round(Math.sin(Math.PI / 6) * BOND_LEN)
  const c1: OrgAtom = { id: uid(), x: cx - dx, y: cy + dy, label: 'CH₃' }
  const c2: OrgAtom = { id: uid(), x: cx, y: cy, label: '' }
  const o1: OrgAtom = { id: uid(), x: cx, y: cy - BOND_LEN, label: 'O' }
  const oh: OrgAtom = { id: uid(), x: cx + dx, y: cy + dy, label: 'OH' }
  return {
    atoms: [c1, c2, o1, oh],
    bonds: [
      { id: uid(), from: c1.id, to: c2.id, type: 'single' },
      { id: uid(), from: c2.id, to: o1.id, type: 'double' },
      { id: uid(), from: c2.id, to: oh.id, type: 'single' },
    ],
  }
}

const escapeXml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/**
 * Tính điểm đầu/cuối của liên kết sau khi rút ngắn theo chuẩn ACS marginWidth (1.6 pt = 4px)
 * để đầu liên kết không chạm sát chữ mà vẫn giữ nền trong suốt.
 */
export function trimBondEnds(a1: OrgAtom, a2: OrgAtom) {
  const dx = a2.x - a1.x
  const dy = a2.y - a1.y
  const len = Math.hypot(dx, dy) || 1
  const ux = dx / len
  const uy = dy / len

  const calcTrim = (label: string) => {
    if (!label) return 0
    // Bán trục dọc theo chiều cao chữ hoa (~0.34*fontSize) + margin; bán trục ngang theo độ dài nhãn
    const ry = ACS_FONT_SIZE * 0.34 + ACS_MARGIN_WIDTH
    const rx = ACS_FONT_SIZE * 0.28 * Math.min(label.length, 3.2) + ACS_MARGIN_WIDTH
    const ellipseR = 1 / Math.hypot(ux / rx, uy / ry)
    return Math.min(ellipseR, len * 0.38)
  }

  const t1 = calcTrim(a1.label)
  const t2 = calcTrim(a2.label)
  return {
    x1: a1.x + ux * t1,
    y1: a1.y + uy * t1,
    x2: a2.x - ux * t2,
    y2: a2.y - uy * t2,
    ux,
    uy,
  }
}

/** Xuất đồ thị thành SVG vector chuẩn ACS Document 1996, font Times New Roman, nền trong suốt. */
export function exportOrganicSvg(
  graph: OrgGraph,
  color: string,
): { dataURL: string; width: number; height: number } | null {
  if (graph.atoms.length === 0) return null
  const map = new Map(graph.atoms.map((a) => [a.id, a]))

  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const a of graph.atoms) {
    const padX = a.label ? Math.max(18, a.label.length * (ACS_FONT_SIZE * 0.42)) : 8
    const padY = a.label ? ACS_FONT_SIZE * 0.65 : 8
    minX = Math.min(minX, a.x - padX)
    maxX = Math.max(maxX, a.x + padX)
    minY = Math.min(minY, a.y - padY)
    maxY = Math.max(maxY, a.y + padY)
  }

  const pad = 12
  const vx = Math.floor(minX - pad)
  const vy = Math.floor(minY - pad)
  const vw = Math.max(50, Math.ceil(maxX - minX + pad * 2))
  const vh = Math.max(50, Math.ceil(maxY - minY + pad * 2))

  const parts: string[] = []
  const doubleOffset = ACS_BOND_SPACING / 2
  const tripleOffset = ACS_BOND_SPACING * 0.85
  const wedgeHalf = ACS_BOLD_WIDTH / 2

  for (const b of graph.bonds) {
    const a1 = map.get(b.from)
    const a2 = map.get(b.to)
    if (!a1 || !a2) continue
    const { x1, y1, x2, y2, ux, uy } = trimBondEnds(a1, a2)
    const nx = -uy
    const ny = ux

    if (b.type === 'single') {
      parts.push(`<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"/>`)
    } else if (b.type === 'double') {
      const o = doubleOffset
      parts.push(
        `<line x1="${(x1 + nx * o).toFixed(1)}" y1="${(y1 + ny * o).toFixed(1)}" x2="${(x2 + nx * o).toFixed(1)}" y2="${(y2 + ny * o).toFixed(1)}"/>`,
        `<line x1="${(x1 - nx * o).toFixed(1)}" y1="${(y1 - ny * o).toFixed(1)}" x2="${(x2 - nx * o).toFixed(1)}" y2="${(y2 - ny * o).toFixed(1)}"/>`,
      )
    } else if (b.type === 'triple') {
      const o = tripleOffset
      parts.push(
        `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"/>`,
        `<line x1="${(x1 + nx * o).toFixed(1)}" y1="${(y1 + ny * o).toFixed(1)}" x2="${(x2 + nx * o).toFixed(1)}" y2="${(y2 + ny * o).toFixed(1)}"/>`,
        `<line x1="${(x1 - nx * o).toFixed(1)}" y1="${(y1 - ny * o).toFixed(1)}" x2="${(x2 - nx * o).toFixed(1)}" y2="${(y2 - ny * o).toFixed(1)}"/>`,
      )
    } else if (b.type === 'wedge') {
      parts.push(
        `<polygon fill="${color}" stroke="none" points="${x1.toFixed(1)},${y1.toFixed(1)} ${(x2 + nx * wedgeHalf).toFixed(1)},${(y2 + ny * wedgeHalf).toFixed(1)} ${(x2 - nx * wedgeHalf).toFixed(1)},${(y2 - ny * wedgeHalf).toFixed(1)}"/>`,
      )
    } else if (b.type === 'dash') {
      const steps = 6
      for (let i = 1; i <= steps; i++) {
        const t = i / (steps + 1)
        const cx = x1 + (x2 - x1) * t
        const cy = y1 + (y2 - y1) * t
        const w = 0.8 + t * (wedgeHalf - 0.5)
        parts.push(
          `<line x1="${(cx + nx * w).toFixed(1)}" y1="${(cy + ny * w).toFixed(1)}" x2="${(cx - nx * w).toFixed(1)}" y2="${(cy - ny * w).toFixed(1)}"/>`,
        )
      }
    }
  }

  for (const a of graph.atoms) {
    if (!a.label) continue
    parts.push(
      `<text x="${a.x.toFixed(1)}" y="${a.y.toFixed(1)}" text-anchor="middle" dominant-baseline="central" font-family="'Times New Roman', Times, serif" font-size="${ACS_FONT_SIZE}" fill="${color}" stroke="none">${escapeXml(a.label)}</text>`,
    )
  }

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vx} ${vy} ${vw} ${vh}" width="${vw}" height="${vh}" fill="none" stroke="${color}" stroke-width="${ACS_LINE_WIDTH}" stroke-linecap="round" stroke-linejoin="round">` +
    parts.join('') +
    `</svg>`

  // Phóng 1.6x khi dán lên Excalidraw để rõ nét khi giảng dạy (vẫn giữ nguyên 100% tỷ lệ ACS 1996)
  return {
    dataURL: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg),
    width: Math.round(vw * 1.6),
    height: Math.round(vh * 1.6),
  }
}

/* ==================== PHÂN TÍCH CTPT & PHÂN TỬ KHỐI ==================== */

const ATOMIC_MASS = new Map<string, number>(ELEMENTS.map((e) => [e.symbol, e.mass]))

/** Hóa trị chuẩn dùng để suy ra số nguyên tử H ẩn trên nguyên tử đơn lẻ. */
const STANDARD_VALENCE: Record<string, number> = {
  C: 4,
  Si: 4,
  N: 3,
  P: 3,
  O: 2,
  S: 2,
  F: 1,
  Cl: 1,
  Br: 1,
  I: 1,
  B: 3,
}

const SUB_MAP: Record<string, string> = {
  '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4',
  '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9',
}
const TO_SUB = '₀₁₂₃₄₅₆₇₈₉'

function toSubscript(n: number): string {
  return String(n).replace(/\d/g, (d) => TO_SUB[+d])
}

/** Tách chuỗi nhãn nguyên tử / nhóm chức (vd: "COOH", "NH₂", "CH(CH3)2", "SO₃H") thành số lượng từng nguyên tố. */
export function parseLabelCounts(raw: string): Record<string, number> {
  const clean = raw
    .trim()
    .replace(/[₀-₉]/g, (c) => SUB_MAP[c] ?? c)
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻+\-\s·•]/g, '')

  const stack: Record<string, number>[] = [{}]
  let i = 0
  while (i < clean.length) {
    const ch = clean[i]
    if (ch === '(' || ch === '[') {
      stack.push({})
      i++
    } else if (ch === ')' || ch === ']') {
      i++
      let numStr = ''
      while (i < clean.length && /\d/.test(clean[i])) numStr += clean[i++]
      const mult = numStr ? Number(numStr) : 1
      const group = stack.pop() ?? {}
      const top = stack[stack.length - 1] ?? {}
      for (const [el, cnt] of Object.entries(group)) {
        top[el] = (top[el] ?? 0) + cnt * mult
      }
    } else if (/[A-Z]/.test(ch)) {
      let sym = ch
      i++
      if (i < clean.length && /[a-z]/.test(clean[i])) {
        const two = sym + clean[i]
        if (ATOMIC_MASS.has(two)) {
          sym = two
          i++
        }
      }
      let numStr = ''
      while (i < clean.length && /\d/.test(clean[i])) numStr += clean[i++]
      const cnt = numStr ? Number(numStr) : 1
      const top = stack[stack.length - 1]
      top[sym] = (top[sym] ?? 0) + cnt
    } else {
      i++
    }
  }
  return stack[0]
}

export interface FormulaAnalysis {
  /** CTPT dạng ASCII chuẩn hệ Hill (vd: "C6H6", "C2H4O2") để so khớp từ điển */
  formula: string
  /** CTPT định dạng chỉ số dưới Unicode (vd: "C₆H₆", "C₂H₄O₂") */
  formulaUnicode: string
  /** Phân tử khối (g/mol), làm tròn 2 chữ số thập phân */
  mw: number
  counts: Record<string, number>
}

function bondOrder(type: BondType): number {
  if (type === 'double') return 2
  if (type === 'triple') return 3
  return 1
}

/** Phân tích đồ thị phân tử (tính cả H ẩn theo hóa trị chuẩn + tách nhãn nhóm chức). */
export function analyzeFormula(graph: OrgGraph): FormulaAnalysis | null {
  if (graph.atoms.length === 0) return null

  const orderSum = new Map<string, number>()
  for (const b of graph.bonds) {
    const o = bondOrder(b.type)
    orderSum.set(b.from, (orderSum.get(b.from) ?? 0) + o)
    orderSum.set(b.to, (orderSum.get(b.to) ?? 0) + o)
  }

  const counts: Record<string, number> = {}
  const add = (el: string, n: number) => {
    if (n > 0) counts[el] = (counts[el] ?? 0) + n
  }

  for (const a of graph.atoms) {
    const used = orderSum.get(a.id) ?? 0
    if (!a.label.trim()) {
      add('C', 1)
      add('H', Math.max(0, 4 - used))
      continue
    }

    const parsed = parseLabelCounts(a.label)
    const keys = Object.keys(parsed)
    for (const [el, cnt] of Object.entries(parsed)) add(el, cnt)

    // Nếu nhãn chỉ là 1 ký hiệu nguyên tố đơn lẻ (vd "O", "N", "Cl", "C") -> tự cộng H ẩn theo hóa trị chuẩn.
    // Nhãn nhóm chức nhiều nguyên tử (OH, NH₂, CH₃, COOH, CHO, NO₂, SO₃H...) đã ghi rõ H nên không cộng thêm.
    if (keys.length === 1 && parsed[keys[0]] === 1 && keys[0] in STANDARD_VALENCE) {
      const val = STANDARD_VALENCE[keys[0]]
      add('H', Math.max(0, val - used))
    }
  }

  const elements = Object.keys(counts)
  if (elements.length === 0) return null

  // Sắp xếp theo hệ Hill: C trước, rồi H, các nguyên tố còn lại theo bảng chữ cái
  const ordered = elements.includes('C')
    ? [
        'C',
        ...(elements.includes('H') ? ['H'] : []),
        ...elements.filter((e) => e !== 'C' && e !== 'H').sort(),
      ]
    : elements.sort()

  const formula = ordered.map((e) => (counts[e] === 1 ? e : `${e}${counts[e]}`)).join('')
  const formulaUnicode = ordered.map((e) => (counts[e] === 1 ? e : `${e}${toSubscript(counts[e])}`)).join('')

  let rawMw = 0
  for (const [el, cnt] of Object.entries(counts)) {
    rawMw += (ATOMIC_MASS.get(el) ?? 0) * cnt
  }

  return {
    formula,
    formulaUnicode,
    mw: Math.round(rawMw * 100) / 100,
    counts,
  }
}

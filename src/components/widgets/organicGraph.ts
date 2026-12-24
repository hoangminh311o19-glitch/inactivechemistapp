import { ELEMENTS } from '../../data/elements'

export type BondType = 'single' | 'double' | 'triple' | 'wedge' | 'dash'

export interface OrgAtom {
  id: string
  x: number
  y: number
  /** Rỗng = nguyên tử C ẩn theo công thức khung carbon */
  label: string
  /** Điện tích hình thức (-2..+2), mặc định 0 */
  charge?: number
  /** Gốc tự do (1 electron độc thân •) */
  radical?: boolean
  /** Số cặp electron tự do (0..3, vẽ dạng cặp chấm :) */
  lonePairs?: number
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

/**
 * Học từ ReShiki (`rings.rs`): ghép vòng n cạnh chung cạnh với một liên kết có sẵn (fused ring, vd Naphtalen).
 * Tự đặt vòng về phía ngoài vòng hiện hữu và căn pha liên kết đôi Kekulé không gây vượt hóa trị 4.
 */
export function fuseRingOnBond(graph: OrgGraph, bondId: string, sides: number, aromatic = false): OrgGraph {
  const bond = graph.bonds.find((b) => b.id === bondId)
  if (!bond) return graph
  const atomMap = new Map(graph.atoms.map((a) => [a.id, a]))
  const a1 = atomMap.get(bond.from)
  const a2 = atomMap.get(bond.to)
  if (!a1 || !a2) return graph

  const dx = a2.x - a1.x
  const dy = a2.y - a1.y
  const len = Math.hypot(dx, dy) || BOND_LEN
  const ux = dx / len
  const uy = dy / len
  const nx = -uy
  const ny = ux

  // Nếu liên kết đã thuộc 1 vòng -> ghép ra phía đối diện tâm vòng đó
  let side = -ringInteriorSide(graph, bond, nx, ny)
  if (side === 0) {
    // Liên kết mạch hở -> ghép về phía đối diện trung bình các láng giềng
    let sumDot = 0
    const mx = (a1.x + a2.x) / 2
    const my = (a1.y + a2.y) / 2
    for (const b of graph.bonds) {
      if (b.id === bond.id) continue
      const otherId =
        b.from === a1.id || b.from === a2.id
          ? b.to
          : b.to === a1.id || b.to === a2.id
            ? b.from
            : null
      if (!otherId) continue
      const o = atomMap.get(otherId)
      if (o) sumDot += (o.x - mx) * nx + (o.y - my) * ny
    }
    side = sumDot > 0 ? -1 : 1
  }

  const apothem = (len / 2) / Math.tan(Math.PI / sides)
  const cx = (a1.x + a2.x) / 2 + side * nx * apothem
  const cy = (a1.y + a2.y) / 2 + side * ny * apothem
  const r = (len / 2) / Math.sin(Math.PI / sides)

  const ang1 = Math.atan2(a1.y - cy, a1.x - cx)
  const ang2 = Math.atan2(a2.y - cy, a2.x - cx)
  const step = (2 * Math.PI) / sides
  // Xác định chiều quay từ a1 -> a2; các đỉnh mới đi theo chiều ngược lại từ a2 -> ... -> a1
  const diff = Math.atan2(Math.sin(ang2 - ang1), Math.cos(ang2 - ang1))
  const dir = diff >= 0 ? 1 : -1

  const nextAtoms = [...graph.atoms]
  const ringIds: string[] = [a1.id, a2.id]
  for (let k = 1; k <= sides - 2; k++) {
    const ang = ang2 + dir * step * k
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

  // Kiểm tra 2 đỉnh chung đã có liên kết đôi nào chưa để chọn pha Kekulé hợp lệ
  const hasDoubleAt = (id: string) => graph.bonds.some((b) => b.type === 'double' && (b.from === id || b.to === id))
  const sharedIsDouble = bond.type === 'double' || (hasDoubleAt(a1.id) && hasDoubleAt(a2.id))

  let next: OrgGraph = { atoms: nextAtoms, bonds: [...graph.bonds] }
  // Nối các cạnh mới (bỏ qua cạnh 0 vì là cạnh chung a1-a2 đã tồn tại)
  for (let i = 1; i < sides; i++) {
    const u = ringIds[i]
    const v = ringIds[(i + 1) % sides]
    let type: BondType = 'single'
    if (aromatic) {
      if (sharedIsDouble) {
        // Cạnh 1 và cạnh (sides-1) kề cạnh chung phải là đơn; các cạnh xen kẽ là đôi (vd cạnh 2, 4 của lục giác)
        if (i % 2 === 0 && i !== sides - 1) type = 'double'
      } else {
        if (i % 2 === 1 && !hasDoubleAt(u) && !hasDoubleAt(v)) type = 'double'
      }
    }
    next = addOrUpdateBond(next, u, v, type)
  }
  return next
}

/**
 * Vòng ghế Cyclohexane 2D theo đúng bộ góc đối xứng tâm của ReShiki (`rings.rs`):
 * [60°, 195°, 165°, 240°, 15°] và cạnh khép 345° với chiều dài chuẩn BOND_LEN.
 */
export function addChairRing(graph: OrgGraph, cx: number, cy: number): OrgGraph {
  const pts: { x: number; y: number }[] = [{ x: 0, y: 0 }]
  let curX = 0
  let curY = 0
  for (const deg of [60, 195, 165, 240, 15]) {
    const rad = (deg * Math.PI) / 180
    curX += BOND_LEN * Math.cos(rad)
    curY += BOND_LEN * Math.sin(rad)
    pts.push({ x: curX, y: curY })
  }
  const avgX = pts.reduce((s, p) => s + p.x, 0) / pts.length
  const avgY = pts.reduce((s, p) => s + p.y, 0) / pts.length

  const nextAtoms = [...graph.atoms]
  const ids: string[] = []
  for (const p of pts) {
    const x = Math.round(cx + p.x - avgX)
    const y = Math.round(cy + p.y - avgY)
    const hit = nextAtoms.find((a) => dist(a.x, a.y, x, y) < 10)
    if (hit) {
      ids.push(hit.id)
    } else {
      const id = uid()
      nextAtoms.push({ id, x, y, label: '' })
      ids.push(id)
    }
  }

  let next: OrgGraph = { atoms: nextAtoms, bonds: [...graph.bonds] }
  for (let i = 0; i < ids.length; i++) {
    next = addOrUpdateBond(next, ids[i], ids[(i + 1) % ids.length], 'single')
  }
  return next
}

/**
 * Học từ ReShiki (`chains.rs` -> `straight`): tính dãy tọa độ mạch carbon zigzag 120°
 * theo trục kéo chuột (bắt góc 15°), trả về mảng (count + 1) điểm.
 */
export function computeZigzagChain(
  startX: number,
  startY: number,
  cursorX: number,
  cursorY: number,
  flip = false,
): { x: number; y: number }[] {
  const halfTurn = Math.PI / 6 // 30° => góc giữa 2 liên kết là 120°
  const advance = BOND_LEN * Math.cos(halfTurn)
  const d = dist(startX, startY, cursorX, cursorY)
  const count = Math.max(1, Math.min(30, Math.round(d / advance)))
  const rawAxis = Math.atan2(cursorY - startY, cursorX - startX)
  const step = Math.PI / 12 // 15°
  const axis = Math.round(rawAxis / step) * step
  const side = flip ? 1 : -1

  const pts: { x: number; y: number }[] = [{ x: Math.round(startX), y: Math.round(startY) }]
  let x = startX
  let y = startY
  for (let i = 0; i < count; i++) {
    const ang = axis + (i % 2 === 0 ? side * halfTurn : -side * halfTurn)
    x += BOND_LEN * Math.cos(ang)
    y += BOND_LEN * Math.sin(ang)
    pts.push({ x: Math.round(x), y: Math.round(y) })
  }
  return pts
}

/** Nối toàn bộ dãy điểm mạch carbon vào đồ thị trong 1 bước, tự bắt dính đỉnh cũ (<10px). */
export function addChainPoints(
  graph: OrgGraph,
  points: { x: number; y: number }[],
  startAtomId: string | null = null,
): OrgGraph {
  if (points.length < 2) return graph
  const nextAtoms = [...graph.atoms]
  const ids: string[] = []

  for (let i = 0; i < points.length; i++) {
    if (i === 0 && startAtomId && nextAtoms.some((a) => a.id === startAtomId)) {
      ids.push(startAtomId)
      continue
    }
    const p = points[i]
    const hit = nextAtoms.find((a) => dist(a.x, a.y, p.x, p.y) < 10)
    if (hit) {
      ids.push(hit.id)
    } else {
      const id = uid()
      nextAtoms.push({ id, x: p.x, y: p.y, label: '' })
      ids.push(id)
    }
  }

  let next: OrgGraph = { atoms: nextAtoms, bonds: [...graph.bonds] }
  for (let i = 0; i < ids.length - 1; i++) {
    next = addOrUpdateBond(next, ids[i], ids[i + 1], 'single')
  }
  return next
}

export function deleteAtom(graph: OrgGraph, atomId: string): OrgGraph {
  return {
    atoms: graph.atoms.filter((a) => a.id !== atomId),
    bonds: graph.bonds.filter((b) => b.from !== atomId && b.to !== atomId),
  }
}

export function deleteAtoms(graph: OrgGraph, atomIds: Set<string>): OrgGraph {
  return {
    atoms: graph.atoms.filter((a) => !atomIds.has(a.id)),
    bonds: graph.bonds.filter((b) => !atomIds.has(b.from) && !atomIds.has(b.to)),
  }
}

/**
 * Học từ ReShiki (`editing.rs`): xoay hoặc lật ngang/dọc nhóm nguyên tử đang chọn
 * (hoặc toàn bộ phân tử nếu chưa chọn đỉnh nào). Nhãn OH↔HO tự đảo chiều theo auto-orient.
 */
export function transformAtoms(
  graph: OrgGraph,
  selectedIds: Set<string>,
  kind: 'rotate30' | 'flipH' | 'flipV',
): OrgGraph {
  if (graph.atoms.length === 0) return graph
  const targets = selectedIds.size > 0 ? graph.atoms.filter((a) => selectedIds.has(a.id)) : graph.atoms
  if (targets.length === 0) return graph

  const targetSet = new Set(targets.map((a) => a.id))
  const cx = targets.reduce((s, a) => s + a.x, 0) / targets.length
  const cy = targets.reduce((s, a) => s + a.y, 0) / targets.length

  const rad = Math.PI / 6 // 30°
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)

  return {
    ...graph,
    atoms: graph.atoms.map((a) => {
      if (!targetSet.has(a.id)) return a
      if (kind === 'flipH') return { ...a, x: Math.round(2 * cx - a.x) }
      if (kind === 'flipV') return { ...a, y: Math.round(2 * cy - a.y) }
      const rx = a.x - cx
      const ry = a.y - cy
      return {
        ...a,
        x: Math.round(cx + rx * cos - ry * sin),
        y: Math.round(cy + rx * sin + ry * cos),
      }
    }),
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

/* ==================== ĐỊNH VỊ NHÃN NGUYÊN TỬ CHUẨN CHEMDRAW ==================== */

/** Bảng đảo chiều chuẩn hóa học cho các nhóm chức phổ biến (thuận <-> nghịch). */
const FLIP_PAIRS: [string, string][] = [
  ['OH', 'HO'],
  ['NH₂', 'H₂N'],
  ['NH', 'HN'],
  ['SH', 'HS'],
  ['CH₃', 'H₃C'],
  ['CH₂', 'H₂C'],
  ['CH', 'HC'],
  ['CH₂OH', 'HOCH₂'],
  ['COOH', 'HOOC'],
  ['CHO', 'OHC'],
  ['NO₂', 'O₂N'],
  ['SO₃H', 'HO₃S'],
  ['CN', 'NC'],
  ['OCH₃', 'H₃CO'],
  ['C₂H₅', 'H₅C₂'],
  ['COOCH₃', 'H₃COOC'],
  ['CONH₂', 'H₂NOC'],
  ['CH₂NH₂', 'H₂NCH₂'],
]

const TO_FORWARD = new Map<string, string>()
const TO_REVERSED = new Map<string, string>()
for (const [fwd, rev] of FLIP_PAIRS) {
  TO_FORWARD.set(fwd, fwd)
  TO_FORWARD.set(rev, fwd)
  TO_REVERSED.set(fwd, rev)
  TO_REVERSED.set(rev, rev)
}

/** Ước lượng độ rộng ký tự trong font "Times New Roman", Times, serif theo tỷ lệ fontSize. */
function charWidthRatio(ch: string): number {
  if ('MW'.includes(ch)) return 0.89
  if ('ONHGQDU'.includes(ch)) return 0.72
  if ('CBRKAVXY'.includes(ch)) return 0.67
  if ('SPEFLTZJ'.includes(ch)) return 0.58
  if (ch === 'I') return 0.33
  if ('lirtfj'.includes(ch)) return 0.3
  if (/[a-z]/.test(ch)) return 0.48
  if (/[0-9]/.test(ch)) return 0.5
  if (/[₀-₉⁰-⁹⁺⁻]/.test(ch)) return 0.42
  return 0.55
}

export function measureTextWidth(text: string, fontSize = ACS_FONT_SIZE): number {
  let sum = 0
  for (const ch of text) sum += charWidthRatio(ch)
  return sum * fontSize
}

export interface AtomLabelLayout {
  /** Chuỗi hiển thị cuối cùng (đã tự đảo chiều nếu liên kết đến từ bên phải) */
  text: string
  /** Tọa độ x đặt <text> */
  textX: number
  /** Tọa độ baseline y (đặt sao cho tâm cap-height chữ hoa nằm đúng atom.y) */
  baselineY: number
  textAnchor: 'start' | 'end'
  /** Hộp chữ thực tế (chưa cộng margin) để cắt đầu liên kết chính xác */
  boxLeft: number
  boxRight: number
  boxTop: number
  boxBottom: number
}

/**
 * Tính vị trí hiển thị nhãn nguyên tử/nhóm chức sao cho TÂM NGUYÊN TỬ NEO
 * nằm đúng tọa độ (atom.x, atom.y), tự đảo chiều khi liên kết đến từ bên phải,
 * và căn dọc theo tâm cap-height (alphabetic baseline).
 */
export function layoutAtomLabel(graph: OrgGraph, atom: OrgAtom): AtomLabelLayout | null {
  const raw = atom.label.trim()
  if (!raw) return null

  const map = new Map(graph.atoms.map((a) => [a.id, a]))
  let sumDx = 0
  let deg = 0
  for (const b of graph.bonds) {
    const otherId = b.from === atom.id ? b.to : b.to === atom.id ? b.from : null
    if (!otherId) continue
    const other = map.get(otherId)
    if (!other) continue
    const d = dist(atom.x, atom.y, other.x, other.y) || 1
    sumDx += (other.x - atom.x) / d
    deg++
  }
  const avgDx = deg > 0 ? sumDx / deg : 0
  const flipRight = avgDx > 0.15

  const forward = TO_FORWARD.get(raw) ?? raw
  const display = flipRight ? (TO_REVERSED.get(forward) ?? raw) : forward
  const totalW = measureTextWidth(display)

  let textAnchor: 'start' | 'end' = 'start'
  let textX: number

  // Kiểm tra nhãn chỉ có 1 ký hiệu nguyên tố (vd O, N, Cl, Br)
  const singleElem = /^[A-Z][a-z]?$/.test(display)
  if (singleElem) {
    textAnchor = 'start'
    textX = atom.x - totalW / 2
  } else if (flipRight && TO_REVERSED.has(forward)) {
    // Liên kết từ bên phải -> căn tâm nguyên tử neo ở CUỐI (O trong HO, N trong H₂N, C trong HOOC/H₃C...)
    const trailingElem = display.match(/([A-Z][a-z]?)[₀-₉]*$/)?.[1] ?? display[display.length - 1]
    const anchorW = measureTextWidth(trailingElem)
    textAnchor = 'end'
    textX = atom.x + anchorW / 2
  } else {
    // Liên kết từ bên trái hoặc thẳng đứng -> căn tâm nguyên tử neo ở ĐẦU (O trong OH, N trong NH₂, C trong COOH...)
    const leadingElem = display.match(/^([A-Z][a-z]?)/)?.[1] ?? display[0]
    const anchorW = measureTextWidth(leadingElem)
    textAnchor = 'start'
    textX = atom.x - anchorW / 2
  }

  const boxLeft = textAnchor === 'start' ? textX : textX - totalW
  const boxRight = textAnchor === 'start' ? textX + totalW : textX
  // Cap-height Times New Roman ~ 0.66*fontSize => dịch baseline xuống 0.34*fontSize để tâm chữ hoa trùng atom.y
  const baselineY = atom.y + ACS_FONT_SIZE * 0.34
  const hasSub = /[₀-₉]/.test(display)
  const boxTop = atom.y - ACS_FONT_SIZE * 0.35
  const boxBottom = atom.y + ACS_FONT_SIZE * (hasSub ? 0.46 : 0.35)

  return { text: display, textX, baselineY, textAnchor, boxLeft, boxRight, boxTop, boxBottom }
}

/**
 * Cắt đầu liên kết theo giao điểm tia với hộp chữ thực tế (+ ACS_MARGIN_WIDTH = 4.0px).
 * Đầu liên kết luôn hướng thẳng vào tâm nguyên tử neo và dừng cách chữ đúng 4px.
 */
export function trimBondEnds(
  a1: OrgAtom,
  a2: OrgAtom,
  l1: AtomLabelLayout | null = null,
  l2: AtomLabelLayout | null = null,
) {
  const dx = a2.x - a1.x
  const dy = a2.y - a1.y
  const len = Math.hypot(dx, dy) || 1
  const ux = dx / len
  const uy = dy / len
  const m = ACS_MARGIN_WIDTH

  const rayBoxExit = (originX: number, originY: number, dirX: number, dirY: number, box: AtomLabelLayout | null) => {
    if (!box) return 0
    const L = box.boxLeft - m
    const R = box.boxRight + m
    const T = box.boxTop - m
    const B = box.boxBottom + m
    const tx = dirX > 1e-6 ? (R - originX) / dirX : dirX < -1e-6 ? (L - originX) / dirX : Infinity
    const ty = dirY > 1e-6 ? (B - originY) / dirY : dirY < -1e-6 ? (T - originY) / dirY : Infinity
    const t = Math.min(tx, ty)
    return t > 0 && Number.isFinite(t) ? Math.min(t, len * 0.44) : 0
  }

  const t1 = rayBoxExit(a1.x, a1.y, ux, uy, l1)
  const t2 = rayBoxExit(a2.x, a2.y, -ux, -uy, l2)
  return {
    x1: a1.x + ux * t1,
    y1: a1.y + uy * t1,
    x2: a2.x - ux * t2,
    y2: a2.y - uy * t2,
    ux,
    uy,
    len,
    t1,
    t2,
  }
}

/** Tìm hướng tâm vòng nhỏ nhất (3–8 cạnh) chứa liên kết `bond` (trả về +1/-1 theo pháp tuyến, hoặc 0 nếu không nằm trong vòng). */
export function ringInteriorSide(graph: OrgGraph, bond: OrgBond, nx: number, ny: number): number {
  const adj = new Map<string, string[]>()
  for (const b of graph.bonds) {
    if (b.id === bond.id) continue
    const l1 = adj.get(b.from) ?? []
    l1.push(b.to)
    adj.set(b.from, l1)
    const l2 = adj.get(b.to) ?? []
    l2.push(b.from)
    adj.set(b.to, l2)
  }

  // BFS tìm đường đi ngắn nhất từ bond.from -> bond.to không đi qua bond (vòng <= 8 đỉnh)
  const queue: string[][] = [[bond.from]]
  const visited = new Set<string>([bond.from])
  let ringPath: string[] | null = null
  while (queue.length > 0) {
    const path = queue.shift()!
    if (path.length > 7) continue
    const cur = path[path.length - 1]
    for (const nxt of adj.get(cur) ?? []) {
      if (nxt === bond.to) {
        ringPath = [...path, nxt]
        break
      }
      if (!visited.has(nxt)) {
        visited.add(nxt)
        queue.push([...path, nxt])
      }
    }
    if (ringPath) break
  }
  if (!ringPath) return 0

  const map = new Map(graph.atoms.map((a) => [a.id, a]))
  let cx = 0
  let cy = 0
  let n = 0
  for (const id of ringPath) {
    const a = map.get(id)
    if (a) {
      cx += a.x
      cy += a.y
      n++
    }
  }
  if (n === 0) return 0
  cx /= n
  cy /= n

  const a1 = map.get(bond.from)!
  const a2 = map.get(bond.to)!
  const mx = (a1.x + a2.x) / 2
  const my = (a1.y + a2.y) / 2
  const dot = (cx - mx) * nx + (cy - my) * ny
  return dot >= 0 ? 1 : -1
}

export interface BondDrawPrimitives {
  lines: { x1: number; y1: number; x2: number; y2: number }[]
  polygon?: string
}

/** Tính hình học vẽ liên kết dùng chung cho cả canvas React và xuất SVG (100% đồng nhất). */
export function computeBondGeometry(
  graph: OrgGraph,
  bond: OrgBond,
  labels: Map<string, AtomLabelLayout | null>,
  atomMap: Map<string, OrgAtom>,
): BondDrawPrimitives | null {
  const a1 = atomMap.get(bond.from)
  const a2 = atomMap.get(bond.to)
  if (!a1 || !a2) return null

  const { x1, y1, x2, y2, ux, uy, len, t1, t2 } = trimBondEnds(
    a1,
    a2,
    labels.get(a1.id) ?? null,
    labels.get(a2.id) ?? null,
  )
  const nx = -uy
  const ny = ux

  if (bond.type === 'single') {
    return { lines: [{ x1, y1, x2, y2 }] }
  }

  if (bond.type === 'double') {
    const ringSide = ringInteriorSide(graph, bond, nx, ny)
    if (ringSide !== 0) {
      // Chuẩn ChemDraw: nét chính nằm trên cạnh vòng, nét phụ dịch vào trong tâm vòng và thụt mỗi đầu ~18%
      const offset = ACS_BOND_SPACING * 0.85 * ringSide
      const inset1 = Math.max(t1, len * 0.18)
      const inset2 = Math.max(t2, len * 0.18)
      return {
        lines: [
          { x1, y1, x2, y2 },
          {
            x1: a1.x + ux * inset1 + nx * offset,
            y1: a1.y + uy * inset1 + ny * offset,
            x2: a2.x - ux * inset2 + nx * offset,
            y2: a2.y - uy * inset2 + ny * offset,
          },
        ],
      }
    }
    const o = ACS_BOND_SPACING / 2
    return {
      lines: [
        { x1: x1 + nx * o, y1: y1 + ny * o, x2: x2 + nx * o, y2: y2 + ny * o },
        { x1: x1 - nx * o, y1: y1 - ny * o, x2: x2 - nx * o, y2: y2 - ny * o },
      ],
    }
  }

  if (bond.type === 'triple') {
    const o = ACS_BOND_SPACING * 0.85
    return {
      lines: [
        { x1, y1, x2, y2 },
        { x1: x1 + nx * o, y1: y1 + ny * o, x2: x2 + nx * o, y2: y2 + ny * o },
        { x1: x1 - nx * o, y1: y1 - ny * o, x2: x2 - nx * o, y2: y2 - ny * o },
      ],
    }
  }

  const wedgeHalf = ACS_BOLD_WIDTH / 2
  if (bond.type === 'wedge') {
    return {
      lines: [],
      polygon: `${x1.toFixed(1)},${y1.toFixed(1)} ${(x2 + nx * wedgeHalf).toFixed(1)},${(y2 + ny * wedgeHalf).toFixed(1)} ${(x2 - nx * wedgeHalf).toFixed(1)},${(y2 - ny * wedgeHalf).toFixed(1)}`,
    }
  }

  // dash
  const lines: { x1: number; y1: number; x2: number; y2: number }[] = []
  const steps = 6
  for (let i = 1; i <= steps; i++) {
    const t = i / (steps + 1)
    const cx = x1 + (x2 - x1) * t
    const cy = y1 + (y2 - y1) * t
    const w = 0.8 + t * (wedgeHalf - 0.5)
    lines.push({ x1: cx + nx * w, y1: cy + ny * w, x2: cx - nx * w, y2: cy - ny * w })
  }
  return { lines }
}

/** Định dạng điện tích hình thức để hiển thị góc trên-phải (Times New Roman). */
export function formatCharge(charge: number): string {
  if (charge === 0) return ''
  if (charge === 1) return '+'
  if (charge === -1) return '−'
  return charge > 0 ? `${charge}+` : `${Math.abs(charge)}−`
}

export interface AtomMarksLayout {
  chargeText: string
  chargeX: number
  chargeY: number
  dots: { x: number; y: number; r: number }[]
}

/** Tính tọa độ vẽ điện tích hình thức, gốc tự do (•) và cặp electron tự do (:) quanh nguyên tử. */
export function layoutAtomMarks(
  graph: OrgGraph,
  atom: OrgAtom,
  lbl: AtomLabelLayout | null,
): AtomMarksLayout | null {
  const charge = atom.charge ?? 0
  const radical = !!atom.radical
  const lonePairs = atom.lonePairs ?? 0
  if (charge === 0 && !radical && lonePairs === 0) return null

  const chargeText = formatCharge(charge)
  const chargeX = lbl ? lbl.boxRight + 2 : atom.x + 8
  const chargeY = lbl ? lbl.boxTop + 5 : atom.y - 6

  const dots: { x: number; y: number; r: number }[] = []
  if (radical || lonePairs > 0) {
    const atomMap = new Map(graph.atoms.map((a) => [a.id, a]))
    const usedAngles: number[] = []
    for (const b of graph.bonds) {
      const otherId = b.from === atom.id ? b.to : b.to === atom.id ? b.from : null
      if (!otherId) continue
      const o = atomMap.get(otherId)
      if (o) usedAngles.push(Math.atan2(o.y - atom.y, o.x - atom.x))
    }

    // Chọn các hướng trống (ưu tiên trên, phải, dưới, trái) để đặt cặp e / gốc tự do không đụng liên kết
    const candidates = [-Math.PI / 2, 0, Math.PI / 2, Math.PI, -Math.PI / 4, (3 * Math.PI) / 4]
    const openDirs = candidates
      .map((ang) => {
        let minSep = Math.PI
        for (const u of usedAngles) {
          let d = Math.abs(ang - u) % (2 * Math.PI)
          if (d > Math.PI) d = 2 * Math.PI - d
          if (d < minSep) minSep = d
        }
        return { ang, minSep }
      })
      .sort((a, b) => b.minSep - a.minSep)

    const radius = lbl ? 15.5 : 12
    let dirIdx = 0

    if (radical && openDirs[dirIdx]) {
      const a = openDirs[dirIdx++].ang
      dots.push({ x: atom.x + Math.cos(a) * radius, y: atom.y + Math.sin(a) * radius, r: 2.3 })
    }

    for (let p = 0; p < Math.min(lonePairs, 3); p++) {
      const slot = openDirs[dirIdx++]
      if (!slot) break
      const a = slot.ang
      const cx = atom.x + Math.cos(a) * radius
      const cy = atom.y + Math.sin(a) * radius
      const tx = -Math.sin(a) * 2.8
      const ty = Math.cos(a) * 2.8
      dots.push({ x: cx + tx, y: cy + ty, r: 1.7 }, { x: cx - tx, y: cy - ty, r: 1.7 })
    }
  }

  return { chargeText, chargeX, chargeY, dots }
}

/** Xuất đồ thị thành SVG vector chuẩn ACS Document 1996 + ChemDraw label anchor, font Times New Roman. */
export function exportOrganicSvg(
  graph: OrgGraph,
  color: string,
): { dataURL: string; width: number; height: number } | null {
  if (graph.atoms.length === 0) return null
  const atomMap = new Map(graph.atoms.map((a) => [a.id, a]))
  const labels = new Map<string, AtomLabelLayout | null>(graph.atoms.map((a) => [a.id, layoutAtomLabel(graph, a)]))
  const marks = new Map<string, AtomMarksLayout | null>(
    graph.atoms.map((a) => [a.id, layoutAtomMarks(graph, a, labels.get(a.id) ?? null)]),
  )

  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const a of graph.atoms) {
    const lbl = labels.get(a.id)
    const mk = marks.get(a.id)
    if (lbl) {
      minX = Math.min(minX, lbl.boxLeft)
      maxX = Math.max(maxX, lbl.boxRight)
      minY = Math.min(minY, lbl.boxTop)
      maxY = Math.max(maxY, lbl.boxBottom)
    } else {
      minX = Math.min(minX, a.x - 6)
      maxX = Math.max(maxX, a.x + 6)
      minY = Math.min(minY, a.y - 6)
      maxY = Math.max(maxY, a.y + 6)
    }
    if (mk) {
      if (mk.chargeText) {
        maxX = Math.max(maxX, mk.chargeX + mk.chargeText.length * 10)
        minY = Math.min(minY, mk.chargeY - 12)
      }
      for (const d of mk.dots) {
        minX = Math.min(minX, d.x - d.r - 2)
        maxX = Math.max(maxX, d.x + d.r + 2)
        minY = Math.min(minY, d.y - d.r - 2)
        maxY = Math.max(maxY, d.y + d.r + 2)
      }
    }
  }

  const pad = 12
  const vx = Math.floor(minX - pad)
  const vy = Math.floor(minY - pad)
  const vw = Math.max(50, Math.ceil(maxX - minX + pad * 2))
  const vh = Math.max(50, Math.ceil(maxY - minY + pad * 2))

  const parts: string[] = []
  for (const b of graph.bonds) {
    const geom = computeBondGeometry(graph, b, labels, atomMap)
    if (!geom) continue
    for (const l of geom.lines) {
      parts.push(`<line x1="${l.x1.toFixed(1)}" y1="${l.y1.toFixed(1)}" x2="${l.x2.toFixed(1)}" y2="${l.y2.toFixed(1)}"/>`)
    }
    if (geom.polygon) {
      parts.push(`<polygon fill="${color}" stroke="none" points="${geom.polygon}"/>`)
    }
  }

  for (const a of graph.atoms) {
    const lbl = labels.get(a.id)
    if (lbl) {
      parts.push(
        `<text x="${lbl.textX.toFixed(1)}" y="${lbl.baselineY.toFixed(1)}" text-anchor="${lbl.textAnchor}" dominant-baseline="alphabetic" font-family="'Times New Roman', Times, serif" font-size="${ACS_FONT_SIZE}" fill="${color}" stroke="none">${escapeXml(lbl.text)}</text>`,
      )
    }
    const mk = marks.get(a.id)
    if (mk) {
      if (mk.chargeText) {
        parts.push(
          `<text x="${mk.chargeX.toFixed(1)}" y="${mk.chargeY.toFixed(1)}" text-anchor="start" dominant-baseline="alphabetic" font-family="'Times New Roman', Times, serif" font-size="16" font-weight="600" fill="${color}" stroke="none">${escapeXml(mk.chargeText)}</text>`,
        )
      }
      for (const d of mk.dots) {
        parts.push(`<circle cx="${d.x.toFixed(1)}" cy="${d.y.toFixed(1)}" r="${d.r}" fill="${color}" stroke="none"/>`)
      }
    }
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

/** Tính hóa trị hiệu dụng sau khi xét điện tích hình thức và gốc tự do. */
function adjustedValence(sym: string, base: number, charge: number, radical: boolean): number {
  let v = base
  if (sym === 'C' || sym === 'Si') v = base - Math.abs(charge)
  else if (sym === 'N' || sym === 'P' || sym === 'O' || sym === 'S') v = base + charge
  else v = base - Math.abs(charge)
  if (radical) v -= 1
  return Math.max(0, v)
}

/** Phân tích đồ thị phân tử (tính cả H ẩn theo hóa trị chuẩn + điện tích/gốc tự do + tách nhãn nhóm chức). */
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

  let totalCharge = 0
  for (const a of graph.atoms) {
    const used = orderSum.get(a.id) ?? 0
    const charge = a.charge ?? 0
    const radical = !!a.radical
    totalCharge += charge

    if (!a.label.trim()) {
      add('C', 1)
      const eff = adjustedValence('C', 4, charge, radical)
      add('H', Math.max(0, eff - used))
      continue
    }

    const parsed = parseLabelCounts(a.label)
    const keys = Object.keys(parsed)
    for (const [el, cnt] of Object.entries(parsed)) add(el, cnt)

    // Nếu nhãn chỉ là 1 ký hiệu nguyên tố đơn lẻ (vd "O", "N", "Cl", "C") -> tự cộng H ẩn theo hóa trị hiệu dụng.
    if (keys.length === 1 && parsed[keys[0]] === 1 && keys[0] in STANDARD_VALENCE) {
      const sym = keys[0]
      const eff = adjustedValence(sym, STANDARD_VALENCE[sym], charge, radical)
      add('H', Math.max(0, eff - used))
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

  const SUP_DIGITS = '⁰¹²³⁴⁵⁶⁷⁸⁹'
  const chargeSuffix =
    totalCharge === 0
      ? ''
      : totalCharge === 1
        ? '⁺'
        : totalCharge === -1
          ? '⁻'
          : String(Math.abs(totalCharge)).replace(/\d/g, (d) => SUP_DIGITS[+d]) + (totalCharge > 0 ? '⁺' : '⁻')

  const formula = ordered.map((e) => (counts[e] === 1 ? e : `${e}${counts[e]}`)).join('')
  const formulaUnicode =
    ordered.map((e) => (counts[e] === 1 ? e : `${e}${toSubscript(counts[e])}`)).join('') + chargeSuffix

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

/* ==================== CẢNH BÁO SAI HÓA TRỊ & DUỖI THẲNG ANKIN ==================== */

/** Hóa trị tối đa cho cảnh báo đỏ (tính theo hóa trị cao nhất phổ biến trong hóa hữu cơ). */
const MAX_VALENCE: Record<string, number> = {
  C: 4,
  Si: 4,
  N: 3,
  P: 5,
  O: 2,
  S: 6,
  F: 1,
  Cl: 1,
  Br: 1,
  I: 1,
  H: 1,
  B: 3,
}

const MONOVALENT_GROUPS = new Set([
  'OH', 'HO', 'NH₂', 'H₂N', 'SH', 'HS', 'CH₃', 'H₃C', 'CH₂OH', 'HOCH₂',
  'COOH', 'HOOC', 'CHO', 'OHC', 'NO₂', 'O₂N', 'SO₃H', 'HO₃S', 'CN', 'NC',
  'OCH₃', 'H₃CO', 'C₂H₅', 'H₅C₂', 'COOCH₃', 'H₃COOC', 'CONH₂', 'H₂NOC', 'CH₂NH₂', 'H₂NCH₂',
])

const DIVALENT_GROUPS = new Set(['NH', 'HN', 'CH₂', 'H₂C'])

/** Kiểm tra các nguyên tử / nhóm chức vượt hóa trị chuẩn. Trả về Map<atomId, thông báo>. */
export function findValenceErrors(graph: OrgGraph): Map<string, string> {
  const orderSum = new Map<string, number>()
  for (const b of graph.bonds) {
    const o = bondOrder(b.type)
    orderSum.set(b.from, (orderSum.get(b.from) ?? 0) + o)
    orderSum.set(b.to, (orderSum.get(b.to) ?? 0) + o)
  }

  const errors = new Map<string, string>()
  for (const a of graph.atoms) {
    const used = orderSum.get(a.id) ?? 0
    const charge = a.charge ?? 0
    const radical = !!a.radical
    const raw = a.label.trim()
    if (!raw) {
      const maxC = adjustedValence('C', 4, charge, radical)
      if (used > maxC) errors.set(a.id, `C vượt hóa trị ${maxC} (hiện có ${used} liên kết)`)
      continue
    }
    if (MONOVALENT_GROUPS.has(raw)) {
      if (used > 1) errors.set(a.id, `Nhóm ${raw} hóa trị 1 (hiện có ${used} liên kết)`)
      continue
    }
    if (DIVALENT_GROUPS.has(raw)) {
      if (used > 2) errors.set(a.id, `Nhóm ${raw} hóa trị 2 (hiện có ${used} liên kết)`)
      continue
    }
    if (raw in MAX_VALENCE) {
      const maxV = adjustedValence(raw, MAX_VALENCE[raw], charge, radical)
      if (used > maxV) errors.set(a.id, `${raw} vượt hóa trị ${maxV} (hiện có ${used} liên kết)`)
    }
  }
  return errors
}

/**
 * Học từ ReShiki (`finish_triple_edit`): khi đổi 1 liên kết ngoài vòng sang liên kết ba (C≡C),
 * tự động xoay nhánh kề ở 2 đầu mút để duỗi thẳng góc 180° chuẩn hình học ankin.
 */
export function straightenTripleBond(graph: OrgGraph, bondId: string): OrgGraph {
  const bond = graph.bonds.find((b) => b.id === bondId)
  if (!bond || bond.type !== 'triple') return graph

  const atomMap = new Map(graph.atoms.map((a) => [a.id, a]))
  const a1 = atomMap.get(bond.from)
  const a2 = atomMap.get(bond.to)
  if (!a1 || !a2) return graph

  const dx = a2.x - a1.x
  const dy = a2.y - a1.y
  const len = Math.hypot(dx, dy) || 1
  // Không duỗi nếu liên kết nằm trong vòng
  if (ringInteriorSide(graph, bond, -dy / len, dx / len) !== 0) return graph

  // Xây danh sách kề
  const adj = new Map<string, string[]>()
  for (const b of graph.bonds) {
    const l1 = adj.get(b.from) ?? []
    l1.push(b.to)
    adj.set(b.from, l1)
    const l2 = adj.get(b.to) ?? []
    l2.push(b.from)
    adj.set(b.to, l2)
  }

  let atoms = graph.atoms.map((a) => ({ ...a }))
  const getAtom = (id: string) => atoms.find((a) => a.id === id)!

  const straightenSide = (pivotId: string, oppositeId: string) => {
    const neighbors = (adj.get(pivotId) ?? []).filter((id) => id !== oppositeId)
    if (neighbors.length !== 1) return
    const subRoot = neighbors[0]

    // BFS gom toàn bộ nhánh gắn vào subRoot (không đi qua pivotId)
    const branch = new Set<string>([subRoot])
    const queue = [subRoot]
    while (queue.length > 0) {
      const cur = queue.shift()!
      for (const nxt of adj.get(cur) ?? []) {
        if (nxt === pivotId) continue
        if (nxt === oppositeId) return // tạo vòng -> bỏ qua
        if (!branch.has(nxt)) {
          branch.add(nxt)
          queue.push(nxt)
        }
      }
    }

    const pivot = getAtom(pivotId)
    const opp = getAtom(oppositeId)
    const root = getAtom(subRoot)
    const targetAng = Math.atan2(pivot.y - opp.y, pivot.x - opp.x)
    const curAng = Math.atan2(root.y - pivot.y, root.x - pivot.x)
    const delta = targetAng - curAng
    if (Math.abs(Math.sin(delta)) < 0.02 && Math.cos(delta) > 0) return

    const cos = Math.cos(delta)
    const sin = Math.sin(delta)
    atoms = atoms.map((a) => {
      if (!branch.has(a.id)) return a
      const rx = a.x - pivot.x
      const ry = a.y - pivot.y
      return {
        ...a,
        x: Math.round(pivot.x + rx * cos - ry * sin),
        y: Math.round(pivot.y + rx * sin + ry * cos),
      }
    })
  }

  straightenSide(bond.from, bond.to)
  straightenSide(bond.to, bond.from)
  return { ...graph, atoms }
}

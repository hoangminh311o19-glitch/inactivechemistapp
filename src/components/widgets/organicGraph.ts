import { ELEMENTS } from '../../data/elements'

export type BondType = 'single' | 'double' | 'triple' | 'wedge' | 'dash' | 'hbond' | 'partial' | 'bold'

export interface OrgAtom {
  id: string
  x: number
  y: number
  /** Rỗng = nguyên tử C ẩn theo công thức khung carbon */
  label: string
  /** Điện tích hình thức (-2..+2), mặc định 0 */
  charge?: number
  /** Độ lệch vị trí tùy chỉnh của điện tích so với tâm nguyên tử (kéo thả tự do) */
  chargeOffset?: { dx: number; dy: number }
  /** Gốc tự do (1 electron độc thân •) */
  radical?: boolean
  /** Số cặp electron tự do (0..3, vẽ dạng cặp chấm :) */
  lonePairs?: number
  /** Số thứ tự đánh số mạch chính IUPAC (1, 2, 3...) */
  locant?: number
}

export interface OrgBond {
  id: string
  from: string
  to: string
  type: BondType
}

export interface OrgBracket {
  id: string
  x1: number
  y1: number
  x2: number
  y2: number
  kind: 'polymer' | 'ts'
  subscript: string
}

export interface OrgReactionArrow {
  id: string
  x1: number
  y1: number
  x2: number
  y2: number
  kind: 'forward' | 'equilibrium' | 'resonance'
  above: string
  below: string
}

export interface OrgPlus {
  id: string
  x: number
  y: number
}

export interface OrgCurvedArrow {
  id: string
  x1: number
  y1: number
  x2: number
  y2: number
  electrons: 2 | 1
  flip?: boolean
}

export type OrgShapeKind =
  | 'circle'
  | 'oval'
  | 'rounded-rect'
  | 'rect'
  | 'line'
  | 'dashed-line'
  | 'wavy-line'
  | 'bold-line'
  | 'arc-270'
  | 'arc-180'
  | 'arc-120'
  | 'arc-90'

export type OrgShapeStyle = 'hollow' | 'dashed' | 'shaded' | 'filled' | 'shadow'

export interface OrgShape {
  id: string
  kind: OrgShapeKind
  style: OrgShapeStyle
  x1: number
  y1: number
  x2: number
  y2: number
  /** Màu viền / nét vẽ (mặc định dùng màu mực bảng) */
  strokeColor?: string
  /** Màu nền fill ('transparent' hoặc mã hex, áp dụng cho hình khối) */
  fillColor?: string
}

export interface OrgGraph {
  atoms: OrgAtom[]
  bonds: OrgBond[]
  brackets?: OrgBracket[]
  reactionArrows?: OrgReactionArrow[]
  plusSigns?: OrgPlus[]
  curvedArrows?: OrgCurvedArrow[]
  shapes?: OrgShape[]
}

export interface OrgRenderOptions {
  /** Tô màu dị tố chuẩn IUPAC (O đỏ, N xanh dương, Cl/F xanh lá, Br nâu, S vàng) */
  colorByElement?: boolean
  /** Vẽ vòng tròn mảnh quanh điện tích đơn (+ / −) */
  circledCharge?: boolean
  /** Tự hiển thị CH₃ / H₃C ở các đầu mạch carbon bậc 1 */
  showTerminalMethyl?: boolean
  /** Nền tối (Dark Chalkboard) để cân chỉnh độ sáng màu dị tố */
  isDark?: boolean
  /** Hệ số phóng kích thước ảnh xuất (mặc định 1.6 cho modal; đặt 1 để khớp 1:1 tọa độ thực trên overlay) */
  exportScale?: number
  /** Nhãn bổ sung (lập thể R/S/E/Z, đánh số hợp chất 1, 2, 3...) chèn thêm vào SVG xuất */
  extraLabels?: { x: number; y: number; text: string; italic?: boolean; bold?: boolean; fontSize?: number }[]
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

/** Chuẩn hóa góc về khoảng [0, 2π). */
function normAngle(a: number): number {
  const tau = Math.PI * 2
  return ((a % tau) + tau) % tau
}

/** Khoảng cách góc nhỏ nhất giữa 2 góc (rad, trong [0, π]). */
function angleDiff(a: number, b: number): number {
  const d = Math.abs(normAngle(a) - normAngle(b))
  return d > Math.PI ? Math.PI * 2 - d : d
}

/**
 * Góc phân giác của khe góc rộng nhất giữa các liên kết đang có quanh `atom`
 * (đúng thuật toán `editing::open_angle` của ReShiki).
 * Với 1 hàng xóm ở góc θ -> trả về θ + π (hướng thẳng đối diện).
 */
export function openGapAngle(graph: OrgGraph, atom: OrgAtom): number {
  const map = new Map(graph.atoms.map((a) => [a.id, a]))
  const angles: number[] = []
  for (const b of graph.bonds) {
    if (b.type === 'hbond' || b.type === 'partial') continue
    const otherId = b.from === atom.id ? b.to : b.to === atom.id ? b.from : null
    if (!otherId) continue
    const other = map.get(otherId)
    if (other && dist(atom.x, atom.y, other.x, other.y) > 0.5) {
      angles.push(normAngle(Math.atan2(other.y - atom.y, other.x - atom.x)))
    }
  }
  if (angles.length === 0) return -Math.PI / 6
  if (angles.length === 1) return normAngle(angles[0] + Math.PI)
  angles.sort((a, b) => a - b)
  let bestMid = angles[0] + Math.PI
  let bestGap = -1
  for (let i = 0; i < angles.length; i++) {
    const start = angles[i]
    const end = i + 1 < angles.length ? angles[i + 1] : angles[0] + Math.PI * 2
    const gap = end - start
    if (gap > bestGap) {
      bestGap = gap
      bestMid = start + gap / 2
    }
  }
  return normAngle(bestMid)
}

/**
 * Tìm góc mọc liên kết mới chuẩn ReShiki (`editing::bond_extension_at_length`):
 * - 0 hàng xóm: -30° (mở đầu mạch zigzag).
 * - 1 hàng xóm (R): chọn `incoming ± 60°` (tạo góc 120° với R-C), ưu tiên hướng tiếp nối mạch zigzag tự nhiên.
 * - ≥2 hàng xóm: phân giác khe góc rộng nhất (`openGapAngle`), luôn hướng ra ngoài vòng/góc tù.
 */
export function nextBondAngle(graph: OrgGraph, atom: OrgAtom): number {
  const map = new Map(graph.atoms.map((a) => [a.id, a]))
  const neighbors: { id: string; atom: OrgAtom }[] = []
  for (const b of graph.bonds) {
    if (b.type === 'hbond' || b.type === 'partial') continue
    const otherId = b.from === atom.id ? b.to : b.to === atom.id ? b.from : null
    if (!otherId) continue
    const other = map.get(otherId)
    if (other && dist(atom.x, atom.y, other.x, other.y) > 0.5) {
      neighbors.push({ id: otherId, atom: other })
    }
  }
  if (neighbors.length === 0) return -Math.PI / 6
  if (neighbors.length === 1) {
    const nb = neighbors[0]
    const incoming = Math.atan2(atom.y - nb.atom.y, atom.x - nb.atom.x)
    // Tìm tiền bối của hàng xóm để tiếp nối zigzag luân phiên
    const prevs: OrgAtom[] = []
    for (const b of graph.bonds) {
      if (b.type === 'hbond' || b.type === 'partial') continue
      const oid = b.from === nb.id ? b.to : b.to === nb.id ? b.from : null
      if (!oid || oid === atom.id) continue
      const oa = map.get(oid)
      if (oa) prevs.push(oa)
    }
    const preferred =
      prevs.length === 1
        ? Math.atan2(nb.atom.y - prevs[0].y, nb.atom.x - prevs[0].x)
        : Math.round(incoming / Math.PI) * Math.PI
    const c1 = incoming + Math.PI / 3
    const c2 = incoming - Math.PI / 3
    const scoreCand = (ang: number) => {
      const tx = atom.x + Math.cos(ang) * BOND_LEN
      const ty = atom.y + Math.sin(ang) * BOND_LEN
      let minClear = 999
      for (const a of graph.atoms) {
        if (a.id === atom.id || a.id === nb.id) continue
        minClear = Math.min(minClear, dist(tx, ty, a.x, a.y))
      }
      // Ưu tiên: (1) không đè vào nhóm khác, (2) tiếp nối zigzag preferred, (3) hướng lên trên (sin < 0) khi cân bằng
      const collisionPenalty = minClear < BOND_LEN * 0.9 ? 10 : 0
      return collisionPenalty + angleDiff(ang, preferred) + Math.sin(ang) * 0.02
    }
    return scoreCand(c1) <= scoreCand(c2) ? c1 : c2
  }
  return openGapAngle(graph, atom)
}

/** Bắt góc bội số 30° chuẩn `BOND_LEN`; khi giữ Shift (`fine=true`) bắt góc 15° theo độ dài kéo tự do. */
export function snapAnglePoint(
  ax: number,
  ay: number,
  px: number,
  py: number,
  fine = false,
): { x: number; y: number } {
  const raw = Math.atan2(py - ay, px - ax)
  const step = fine ? Math.PI / 12 : Math.PI / 6
  const snapped = Math.round(raw / step) * step
  const len = fine ? Math.max(BOND_LEN * 0.6, dist(ax, ay, px, py)) : BOND_LEN
  return {
    x: Math.round(ax + Math.cos(snapped) * len),
    y: Math.round(ay + Math.sin(snapped) * len),
  }
}

/** Nhận diện nhãn dị tố đơn giản (O/OH/OH₂, S/SH/SH₂, N/NH/NH₂/NH₃/NH₄) ở cả chiều thuận & đảo. */
function parseSimpleHetero(raw: string): { sym: 'O' | 'S' | 'N'; baseValence: number; explicitH: number } | null {
  const s = raw.trim()
  const table: Record<string, { sym: 'O' | 'S' | 'N'; baseValence: number; explicitH: number }> = {
    O: { sym: 'O', baseValence: 2, explicitH: 0 },
    OH: { sym: 'O', baseValence: 2, explicitH: 1 },
    HO: { sym: 'O', baseValence: 2, explicitH: 1 },
    'OH₂': { sym: 'O', baseValence: 2, explicitH: 2 },
    'H₂O': { sym: 'O', baseValence: 2, explicitH: 2 },
    'OH₃': { sym: 'O', baseValence: 2, explicitH: 3 },
    'H₃O': { sym: 'O', baseValence: 2, explicitH: 3 },
    S: { sym: 'S', baseValence: 2, explicitH: 0 },
    SH: { sym: 'S', baseValence: 2, explicitH: 1 },
    HS: { sym: 'S', baseValence: 2, explicitH: 1 },
    'SH₂': { sym: 'S', baseValence: 2, explicitH: 2 },
    'H₂S': { sym: 'S', baseValence: 2, explicitH: 2 },
    N: { sym: 'N', baseValence: 3, explicitH: 0 },
    NH: { sym: 'N', baseValence: 3, explicitH: 1 },
    HN: { sym: 'N', baseValence: 3, explicitH: 1 },
    'NH₂': { sym: 'N', baseValence: 3, explicitH: 2 },
    'H₂N': { sym: 'N', baseValence: 3, explicitH: 2 },
    'NH₃': { sym: 'N', baseValence: 3, explicitH: 3 },
    'H₃N': { sym: 'N', baseValence: 3, explicitH: 3 },
    'NH₄': { sym: 'N', baseValence: 3, explicitH: 4 },
    'H₄N': { sym: 'N', baseValence: 3, explicitH: 4 },
  }
  return table[s] ?? null
}

/**
 * Tự động chuẩn hóa số Hydrogen hiển thị trên dị tố / nhóm thế theo cả bậc liên kết lẫn điện tích (`atom.charge`) & gốc tự do:
 * - O, S (hóa trị nền 2): `targetH = max(0, 2 + charge - radical - bondOrderSum)`
 *   + `-OH` + `-` -> `O⁻`, `=O` + `+` -> `OH⁺`, `-OH` + `+` -> `OH₂⁺`, `-O⁻` về 0 -> `OH`
 * - N (hóa trị nền 3): `targetH = max(0, 3 + charge - radical - bondOrderSum)`
 *   + `-NH₂` + `+` -> `NH₃⁺`, `-NH₂` + `-` -> `NH⁻`, `-NH-` + `+` -> `NH₂⁺`, `>N-` + `+` -> `NH⁺`
 * - CH₃ / H₃C / CH₂ / CH (bậc >= 2) -> '' (Carbon ẩn khung xương)
 */
export function normalizeHeteroLabel(graph: OrgGraph, atomIds: string[]): OrgGraph {
  const idSet = new Set(atomIds)
  let changed = false
  const nextAtoms = graph.atoms.map((a) => {
    if (!idSet.has(a.id)) return a
    const raw = a.label.trim()
    if (!raw) return a
    const used = graph.bonds
      .filter((b) => b.type !== 'hbond' && b.type !== 'partial' && (b.from === a.id || b.to === a.id))
      .reduce((s, b) => s + bondOrder(b.type), 0)

    let nextLabel = raw
    const hetero = parseSimpleHetero(raw)
    if (hetero) {
      const effVal = adjustedValence(hetero.sym, hetero.baseValence, a.charge ?? 0, !!a.radical)
      const targetH = Math.max(0, effVal - used)
      nextLabel = targetH === 0 ? hetero.sym : targetH === 1 ? `${hetero.sym}H` : `${hetero.sym}H${toSubscript(targetH)}`
    } else if ((raw === 'CH₃' || raw === 'H₃C' || raw === 'CH₂' || raw === 'CH') && used >= 2) {
      nextLabel = ''
    }

    if (nextLabel !== a.label) {
      changed = true
      return { ...a, label: nextLabel }
    }
    return a
  })
  return changed ? { ...graph, atoms: nextAtoms } : graph
}

export function addOrUpdateBond(graph: OrgGraph, fromId: string, toId: string, type: BondType): OrgGraph {
  if (fromId === toId) return graph
  const existing = graph.bonds.find(
    (b) => (b.from === fromId && b.to === toId) || (b.from === toId && b.to === fromId),
  )
  const next: OrgGraph = existing
    ? {
        ...graph,
        bonds: graph.bonds.map((b) => (b.id === existing.id ? { ...b, type } : b)),
      }
    : {
        ...graph,
        bonds: [...graph.bonds, { id: uid(), from: fromId, to: toId, type }],
      }
  return normalizeHeteroLabel(next, [fromId, toId])
}

/**
 * Gắn vòng n cạnh (3, 4, 5, 6, Benzen) lên một đỉnh có sẵn theo đúng góc `nextBondAngle`:
 * - Tâm vòng luôn nằm thẳng hàng trên tia kéo dài của liên kết nối ra vòng (0° lệch trục).
 * - Đỉnh C đầu mạch (`orderSum <= 1`, không thơm, không ép `forceSingleBond`): dùng chính đỉnh đó làm 1 đỉnh của vòng.
 * - Dị tố (`OH`, `O`, `NH₂`, `S`...) hoặc đỉnh trong vòng/bậc cao: mọc liên kết đơn từ đỉnh ra `C_ring` thẳng hàng với tâm vòng,
 *   và tự động chuẩn hóa nhãn dị tố (`OH` -> `O`, `NH₂` -> `NH`...).
 */
export function attachRingToAtom(
  graph: OrgGraph,
  atomId: string,
  sides: number,
  aromatic = false,
  forceSingleBond = false,
): OrgGraph {
  const atom = graph.atoms.find((a) => a.id === atomId)
  if (!atom) return graph

  const covBonds = graph.bonds.filter(
    (b) => b.type !== 'hbond' && b.type !== 'partial' && (b.from === atomId || b.to === atomId),
  )
  const orderSum = covBonds.reduce((s, b) => s + bondOrder(b.type), 0)
  const isCarbon = !atom.label.trim() || atom.label === 'C' || atom.label === 'CH₃' || atom.label === 'H₃C'
  const isArom = isAtomInAromaticRing(graph, atomId)

  const baseAng = nextBondAngle(graph, atom)
  const r = BOND_LEN / (2 * Math.sin(Math.PI / sides))
  const nextAtoms = graph.atoms.map((a) => ({ ...a }))
  let next: OrgGraph = { ...graph, atoms: nextAtoms, bonds: [...graph.bonds] }

  if (!forceSingleBond && isCarbon && !isArom && orderSum <= 1) {
    // Khi đỉnh đầu mạch trở thành Đỉnh 0 của vòng: trục tâm vòng phải thẳng hàng theo tia tới `prev -> atom` (`openGapAngle`),
    // để 2 cạnh vòng tại đỉnh này đối xứng đúng 120° / 120° so với liên kết cũ (không bị lệch 60° tạo góc bẹt 180°)!
    const ringAxis = openGapAngle(graph, atom)
    const target = nextAtoms.find((a) => a.id === atomId)
    if (target) target.label = ''
    const rcx = atom.x + Math.cos(ringAxis) * r
    const rcy = atom.y + Math.sin(ringAxis) * r
    const startAng = ringAxis + Math.PI
    const ringIds: string[] = [atomId]
    for (let k = 1; k < sides; k++) {
      const ang = startAng + (k * 2 * Math.PI) / sides
      const id = uid()
      nextAtoms.push({ id, x: Math.round(rcx + Math.cos(ang) * r), y: Math.round(rcy + Math.sin(ang) * r), label: '' })
      ringIds.push(id)
    }
    for (let i = 0; i < sides; i++) {
      next = addOrUpdateBond(next, ringIds[i], ringIds[(i + 1) % sides], aromatic && i % 2 === 0 ? 'double' : 'single')
    }
    return next
  }

  // Nối qua 1 liên kết đơn từ `atomId` -> `C_ring`, tâm vòng nằm chính xác trên tia `atomId -> C_ring`
  const c1x = atom.x + Math.cos(baseAng) * BOND_LEN
  const c1y = atom.y + Math.sin(baseAng) * BOND_LEN
  const rcx = c1x + Math.cos(baseAng) * r
  const rcy = c1y + Math.sin(baseAng) * r
  const startAng = baseAng + Math.PI
  const ringIds: string[] = []
  for (let k = 0; k < sides; k++) {
    const ang = startAng + (k * 2 * Math.PI) / sides
    const id = uid()
    nextAtoms.push({ id, x: Math.round(rcx + Math.cos(ang) * r), y: Math.round(rcy + Math.sin(ang) * r), label: '' })
    ringIds.push(id)
  }
  next = addOrUpdateBond(next, atomId, ringIds[0], 'single')
  for (let i = 0; i < sides; i++) {
    next = addOrUpdateBond(next, ringIds[i], ringIds[(i + 1) % sides], aromatic && i % 2 === 0 ? 'double' : 'single')
  }
  return next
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

export type SubstituentKind =
  | 'methyl'
  | 'acetyl'
  | 'ethyl'
  | 'ring4'
  | 'ring5'
  | 'ring6'
  | 'phenyl'
  | 'carboxyl'

/** Kiểm tra đỉnh có nằm trong vòng thơm (có ít nhất 1 liên kết đôi trong vòng 3–8 cạnh) hay không. */
function isAtomInAromaticRing(graph: OrgGraph, atomId: string): boolean {
  const atomMap = new Map(graph.atoms.map((a) => [a.id, a]))
  for (const b of graph.bonds) {
    if (b.type !== 'double' || (b.from !== atomId && b.to !== atomId)) continue
    const a1 = atomMap.get(b.from)
    const a2 = atomMap.get(b.to)
    if (!a1 || !a2) continue
    const dx = a2.x - a1.x
    const dy = a2.y - a1.y
    const len = Math.hypot(dx, dy) || 1
    if (ringInteriorSide(graph, b, -dy / len, dx / len) !== 0) return true
  }
  return false
}

/** Tính danh sách `count` góc rẽ nhánh đối xứng quanh hướng mở rộng nhất (đúng `branch_angles` của ReShiki). */
function branchAngles(graph: OrgGraph, atom: OrgAtom, count: 2 | 3): number[] {
  const base = openGapAngle(graph, atom)
  const deg = graph.bonds.filter((b) => b.type !== 'hbond' && b.type !== 'partial' && (b.from === atom.id || b.to === atom.id)).length
  if (count === 2) {
    const spread = deg >= 2 ? Math.PI / 6 : Math.PI / 3
    return [base - spread, base + spread]
  }
  if (deg === 1) return [base - Math.PI / 2, base, base + Math.PI / 2]
  return [base, base + (2 * Math.PI) / 3, base - (2 * Math.PI) / 3]
}

/**
 * Thực thi phím tắt ngữ cảnh ReShiki (`hotkeys.rs`) trực tiếp lên 1 nguyên tử đang hover.
 * Trả về `OrgGraph` mới nếu phím được xử lý, hoặc `null` nếu phím không thuộc nhóm thao tác trên nguyên tử.
 *
 * Quy tắc nhất quán kiểu ReShiki:
 * - Phím `2` (Acetyl / Ketone):
 *   + Đỉnh C đầu mạch (`order <= 1`, không thơm) -> biến CHÍNH đỉnh đó thành `C(=O)CH₃` (Ethane -> Acetone C₃H₆O).
 *   + Đỉnh C bậc 2 (`order === 2`, không thơm) -> gắn `=O` thành Ketone `R-CO-R'`.
 *   + Đỉnh vòng thơm / bậc cao / dị tố -> mọc nhánh `-C(=O)CH₃` ra ngoài (Benzene -> Acetophenone C₈H₈O).
 * - Phím `A` (Carboxyl `-COOH`): tương tự — C đầu mạch -> biến chính nó thành `C(=O)OH` (Ethane -> Axit axetic); vòng thơm -> mọc `-C(=O)OH` (Benzene -> Axit benzoic).
 * - Phím `9` (Dimethyl/Isopropyl) & `K` (tert-Butyl): đầu mạch gắn trực tiếp lên chính đỉnh C; vòng/đỉnh đông -> mọc C trung tâm trước.
 * - Phím nhóm chức (`N`→NO₂, `O`→OCH₃, `E`→COOCH₃, `F`→CF₃, `e`→C₂H₅, `m`→CH₃, `M`→MgBr, `Z`→N₃, `y`→CHO):
 *   đầu mạch (`deg <= 1`) thay nhãn đỉnh; đỉnh trong mạch/vòng (`deg > 1`) mọc liên kết mới + gắn nhóm.
 */
export function applyReShikiAtomHotkey(graph: OrgGraph, atomId: string, key: string): OrgGraph | null {
  const atom = graph.atoms.find((a) => a.id === atomId)
  if (!atom) return null

  const covBonds = graph.bonds.filter(
    (b) => b.type !== 'hbond' && b.type !== 'partial' && (b.from === atomId || b.to === atomId),
  )
  const degree = covBonds.length
  const orderSum = covBonds.reduce((s, b) => s + bondOrder(b.type), 0)
  const isCarbon = !atom.label.trim() || atom.label === 'C' || atom.label === 'CH₃' || atom.label === 'H₃C'
  const aromatic = isAtomInAromaticRing(graph, atomId)

  // 1. Phím nguyên tố đơn (nhạy chữ hoa/thường theo ReShiki `atom_label`)
  const elemMap: Record<string, string> = {
    b: 'Br',
    B: 'B',
    c: '',
    C: 'Cl',
    l: 'Cl',
    f: 'F',
    h: 'H',
    d: 'D',
    i: 'I',
    L: 'Li',
    p: 'P',
    s: 'S',
    S: 'Si',
    r: 'R',
    x: 'X',
  }
  if (key === 'o' || key === 'q') {
    const nextLbl = atom.label === 'OH' || atom.label === 'HO' ? 'O' : 'OH'
    return { ...graph, atoms: graph.atoms.map((a) => (a.id === atomId ? { ...a, label: nextLbl } : a)) }
  }
  if (key === 'n' || key === 'w') {
    const nextLbl = atom.label === 'NH₂' || atom.label === 'H₂N' ? 'N' : 'NH₂'
    return { ...graph, atoms: graph.atoms.map((a) => (a.id === atomId ? { ...a, label: nextLbl } : a)) }
  }
  if (key in elemMap) {
    return { ...graph, atoms: graph.atoms.map((a) => (a.id === atomId ? { ...a, label: elemMap[key] } : a)) }
  }

  // Helper thêm đỉnh và nối liên kết
  const nextAtoms = graph.atoms.map((a) => ({ ...a }))
  let next: OrgGraph = { ...graph, atoms: nextAtoms, bonds: [...graph.bonds] }
  const getA = (id: string) => nextAtoms.find((a) => a.id === id)!
  const sproutFrom = (fromId: string, label: string, type: BondType, customAngle?: number, snap = false): string => {
    const src = getA(fromId)
    if (src.label === 'CH₃' || src.label === 'H₃C') src.label = ''
    const ang = customAngle ?? nextBondAngle(next, src)
    const rx = Math.round(src.x + Math.cos(ang) * BOND_LEN)
    const ry = Math.round(src.y + Math.sin(ang) * BOND_LEN)
    if (snap) {
      const hit = nextAtoms.find((a) => a.id !== fromId && dist(a.x, a.y, rx, ry) < 10)
      if (hit) {
        next = addOrUpdateBond(next, fromId, hit.id, type)
        return hit.id
      }
    }
    const id = uid()
    nextAtoms.push({ id, x: rx, y: ry, label })
    next = addOrUpdateBond(next, fromId, id, type)
    return id
  }

  // 2. Phím nhóm chức viết tắt (ReShiki `Mode::Group`: deg <= 1 thay trực tiếp; deg > 1 mọc nhánh)
  const groupMap: Record<string, string> = {
    e: 'C₂H₅',
    E: 'COOCH₃',
    F: 'CF₃',
    m: 'CH₃',
    M: 'MgBr',
    Z: 'N₃',
    N: 'NO₂',
    O: 'OCH₃',
    y: 'CHO',
  }
  if (key in groupMap) {
    const lbl = groupMap[key]
    if (degree <= 1) {
      return { ...graph, atoms: graph.atoms.map((a) => (a.id === atomId ? { ...a, label: lbl } : a)) }
    }
    sproutFrom(atomId, lbl, 'single')
    return next
  }

  // 3. Phím `2` (Acetyl / Ketone — khớp 100% `hotkeys.rs:254-272`:
  //    luôn mọc `-CH₃` trước theo hướng zigzag tiếp nối (`nextBondAngle`), rồi mới mọc `=O` vào khe đối diện 120° (`openGapAngle`)!)
  if (key === '2') {
    const crowded = !isCarbon || aromatic || orderSum > 2
    let centerId = atomId
    if (crowded) {
      centerId = sproutFrom(atomId, '', 'single')
    } else {
      getA(atomId).label = ''
    }
    const centerOrder = next.bonds
      .filter((b) => b.type !== 'hbond' && b.type !== 'partial' && (b.from === centerId || b.to === centerId))
      .reduce((s, b) => s + bondOrder(b.type), 0)
    if (centerOrder <= 1) {
      // Dành góc zigzag tự nhiên cho nhóm -CH₃ trước, sau đó =O tự đặt vào góc 60° so với trục R->C (120° với cả R-C và C-CH₃)
      sproutFrom(centerId, '', 'single')
    }
    sproutFrom(centerId, 'O', 'double')
    return next
  }

  // 4. Phím `A` (Carboxyl -COOH: mọc -OH theo hướng zigzag trước, rồi =O vào khe đối diện 120°)
  if (key === 'A') {
    const crowded = !isCarbon || aromatic || orderSum > 1
    let centerId = atomId
    if (crowded) {
      centerId = sproutFrom(atomId, '', 'single')
    } else {
      getA(atomId).label = ''
    }
    sproutFrom(centerId, 'OH', 'single')
    sproutFrom(centerId, 'O', 'double')
    return next
  }

  // 5. Phím `9` (Dimethyl/Isopropyl) & `K` (tert-Butyl) — đúng logic `hotkeys.rs:273-302`
  if (key === '9' || key === 'K') {
    const count = key === 'K' ? 3 : 2
    const canAttachDirectly = isCarbon && !aromatic && (key === '9' ? orderSum <= 2 : orderSum <= 1)
    let centerId = atomId
    if (canAttachDirectly) {
      getA(atomId).label = ''
    } else {
      centerId = sproutFrom(atomId, '', 'single')
    }
    for (const ang of branchAngles(next, getA(centerId), count)) {
      sproutFrom(centerId, '', 'single', ang)
    }
    return next
  }

  // 6. Phím `k` (Sulfone -SO₂- — đúng logic `hotkeys.rs:304-345`)
  if (key === 'k') {
    const replaceInPlace = isCarbon && !aromatic && orderSum <= 2 && covBonds.every((b) => b.type === 'single')
    let centerId = atomId
    if (replaceInPlace) {
      getA(atomId).label = 'S'
    } else {
      centerId = sproutFrom(atomId, 'S', 'single')
    }
    const curDeg = next.bonds.filter((b) => b.from === centerId || b.to === centerId).length
    if (curDeg < 2) sproutFrom(centerId, '', 'single')
    for (const ang of branchAngles(next, getA(centerId), 2)) {
      sproutFrom(centerId, 'O', 'double', ang)
    }
    return next
  }

  // 7. Phím mọc liên kết trực tiếp từ đỉnh (`1`, `0`, `4`, `5`, `8`, `z`)
  if (key === '1' || key === '0') {
    sproutFrom(atomId, '', 'single', undefined, true)
    return next
  }
  if (key === '4') {
    sproutFrom(atomId, '', 'wedge')
    return next
  }
  if (key === '5') {
    sproutFrom(atomId, '', 'dash')
    return next
  }
  if (key === '8') {
    sproutFrom(atomId, '', 'double')
    return next
  }
  if (key === 'z') {
    const tipId = sproutFrom(atomId, '', 'triple')
    const newBond = next.bonds.find((b) => (b.from === atomId && b.to === tipId) || (b.from === tipId && b.to === atomId))
    return newBond ? straightenTripleBond(next, newBond.id) : next
  }

  // 8. Phím gắn vòng lên đỉnh (`3` / `a` / `P` -> Phenyl/Benzen, `6` -> vòng 6, `7` -> vòng 5, `u` -> vòng 4)
  if (key === '3' || key === 'a' || key === 'P' || key === '6' || key === '7' || key === 'u') {
    const sides = key === 'u' ? 4 : key === '7' ? 5 : 6
    const isArom = key === '3' || key === 'a' || key === 'P'
    return attachRingToAtom(graph, atomId, sides, isArom, false)
  }

  return null
}

/** Xóa 1 nguyên tử và toàn bộ liên kết nối với nó. */
export function deleteAtom(graph: OrgGraph, id: string): OrgGraph {
  return deleteAtoms(graph, new Set([id]))
}

/** Giữ lại hàm tiện ích `sproutSubstituent` để tương thích ngược. */
export function sproutSubstituent(graph: OrgGraph, atomId: string, kind: SubstituentKind): OrgGraph {
  const map: Record<SubstituentKind, string> = {
    methyl: '1',
    acetyl: '2',
    ethyl: 'e',
    ring4: 'u',
    ring5: '7',
    ring6: '6',
    phenyl: 'P',
    carboxyl: 'A',
  }
  return applyReShikiAtomHotkey(graph, atomId, map[kind]) ?? graph
}

/** Nhân đôi nhóm nguyên tử chọn (hoặc toàn bộ phân tử) dịch chuyển (dx, dy) — dùng cho Ctrl+C / Ctrl+V / Ctrl+D. */
export function duplicateAtoms(
  graph: OrgGraph,
  selectedIds: Set<string>,
  dx = 48,
  dy = 32,
): { graph: OrgGraph; newIds: Set<string> } {
  const srcAtoms = selectedIds.size > 0 ? graph.atoms.filter((a) => selectedIds.has(a.id)) : graph.atoms
  if (srcAtoms.length === 0) return { graph, newIds: new Set() }

  const idMap = new Map<string, string>()
  const addedAtoms: OrgAtom[] = srcAtoms.map((a) => {
    const nid = uid()
    idMap.set(a.id, nid)
    return { ...a, id: nid, x: Math.round(a.x + dx), y: Math.round(a.y + dy) }
  })
  const addedBonds: OrgBond[] = graph.bonds
    .filter((b) => idMap.has(b.from) && idMap.has(b.to))
    .map((b) => ({ ...b, id: uid(), from: idMap.get(b.from)!, to: idMap.get(b.to)! }))

  return {
    graph: {
      ...graph,
      atoms: [...graph.atoms, ...addedAtoms],
      bonds: [...graph.bonds, ...addedBonds],
    },
    newIds: new Set(addedAtoms.map((a) => a.id)),
  }
}

/**
 * Vòng Haworth 5 hoặc 6 cạnh (chuẩn dạy Glucozơ / Fructozơ Hóa 12):
 * hình chiếu phối cảnh dẹt ngang với cạnh đáy trước nét đậm (`bold`) và nguyên tử O nằm trên vòng.
 */
export function addHaworthRing(graph: OrgGraph, sides: 5 | 6, cx: number, cy: number): OrgGraph {
  const L = BOND_LEN
  const pts: { x: number; y: number; label: string }[] =
    sides === 6
      ? [
          { x: -L * 1.15, y: 0, label: '' }, // C4 (trái)
          { x: -L * 0.55, y: -L * 0.55, label: '' }, // C5 (trên-trái)
          { x: L * 0.55, y: -L * 0.55, label: 'O' }, // O vòng (trên-phải)
          { x: L * 1.15, y: 0, label: '' }, // C1 (phải)
          { x: L * 0.55, y: L * 0.55, label: '' }, // C2 (dưới-phải)
          { x: -L * 0.55, y: L * 0.55, label: '' }, // C3 (dưới-trái)
        ]
      : [
          { x: 0, y: -L * 0.65, label: 'O' }, // O đỉnh trên
          { x: L * 1.05, y: -L * 0.05, label: '' }, // C2 (phải)
          { x: L * 0.6, y: L * 0.55, label: '' }, // C3 (dưới-phải)
          { x: -L * 0.6, y: L * 0.55, label: '' }, // C4 (dưới-trái)
          { x: -L * 1.05, y: -L * 0.05, label: '' }, // C5 (trái)
        ]

  const nextAtoms = [...graph.atoms]
  const ids: string[] = []
  for (const p of pts) {
    const id = uid()
    nextAtoms.push({ id, x: Math.round(cx + p.x), y: Math.round(cy + p.y), label: p.label })
    ids.push(id)
  }

  let next: OrgGraph = { ...graph, atoms: nextAtoms, bonds: [...graph.bonds] }
  for (let i = 0; i < ids.length; i++) {
    // Cạnh đáy trước đậm (C2-C3 của vòng 6 hoặc C3-C4 của vòng 5)
    const isFront = (sides === 6 && i === 4) || (sides === 5 && i === 2)
    next = addOrUpdateBond(next, ids[i], ids[(i + 1) % ids.length], isFront ? 'bold' : 'single')
  }
  return next
}

/** Tính vị trí đặt số đánh số mạch chính IUPAC (`1, 2, 3...`) né các liên kết kề. */
export function layoutAtomLocant(graph: OrgGraph, atom: OrgAtom): { x: number; y: number; text: string } | null {
  if (!atom.locant) return null
  const atomMap = new Map(graph.atoms.map((a) => [a.id, a]))
  const used: number[] = []
  for (const b of graph.bonds) {
    const otherId = b.from === atom.id ? b.to : b.to === atom.id ? b.from : null
    if (!otherId) continue
    const o = atomMap.get(otherId)
    if (o) used.push(Math.atan2(o.y - atom.y, o.x - atom.x))
  }
  const cands = [-Math.PI / 2, Math.PI / 2, -Math.PI / 4, (3 * Math.PI) / 4, 0, Math.PI]
  let bestAng = -Math.PI / 2
  let bestSep = -1
  for (const c of cands) {
    let minSep = Math.PI
    for (const u of used) {
      let d = Math.abs(c - u) % (2 * Math.PI)
      if (d > Math.PI) d = 2 * Math.PI - d
      if (d < minSep) minSep = d
    }
    if (minSep > bestSep) {
      bestSep = minSep
      bestAng = c
    }
  }
  const r = atom.label ? 18 : 13
  return {
    x: atom.x + Math.cos(bestAng) * r,
    y: atom.y + Math.sin(bestAng) * r + 4,
    text: String(atom.locant),
  }
}

/** Hình học mũi tên cong cơ chế phản ứng (Bezier bậc 2 + đầu mũi tên 2e đầy hoặc móc câu 1e fishhook). */
export function computeCurvedArrowGeometry(a: OrgCurvedArrow): { path: string; head: string } {
  const dx = a.x2 - a.x1
  const dy = a.y2 - a.y1
  const len = Math.hypot(dx, dy) || 1
  const nx = -dy / len
  const ny = dx / len
  const side = a.flip ? 1 : -1
  const bulge = Math.max(22, Math.min(55, len * 0.38)) * side
  const cx = (a.x1 + a.x2) / 2 + nx * bulge
  const cy = (a.y1 + a.y2) / 2 + ny * bulge

  // Tiếp tuyến tại đầu mút (x2, y2) của đường Bezier bậc 2 là vector (x2 - cx, y2 - cy)
  const tx = a.x2 - cx
  const ty = a.y2 - cy
  const tLen = Math.hypot(tx, ty) || 1
  const ux = tx / tLen
  const uy = ty / tLen
  const px = -uy
  const py = ux
  const headLen = 9
  const headHalf = 3.8

  const bx = a.x2 - ux * headLen
  const by = a.y2 - uy * headLen
  const path = `M ${a.x1.toFixed(1)} ${a.y1.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${a.x2.toFixed(1)} ${a.y2.toFixed(1)}`

  if (a.electrons === 1) {
    // Móc câu 1 nửa (fishhook) hướng về phía lồi của đường cong
    const wingX = bx + px * headHalf * 1.25 * side
    const wingY = by + py * headHalf * 1.25 * side
    return {
      path,
      head: `M ${a.x2.toFixed(1)} ${a.y2.toFixed(1)} L ${wingX.toFixed(1)} ${wingY.toFixed(1)}`,
    }
  }
  const p1x = bx + px * headHalf
  const p1y = by + py * headHalf
  const p2x = bx - px * headHalf
  const p2y = by - py * headHalf
  return {
    path,
    head: `${a.x2.toFixed(1)},${a.y2.toFixed(1)} ${p1x.toFixed(1)},${p1y.toFixed(1)} ${p2x.toFixed(1)},${p2y.toFixed(1)}`,
  }
}

export function deleteAtoms(graph: OrgGraph, atomIds: Set<string>): OrgGraph {
  return {
    ...graph,
    atoms: graph.atoms.filter((a) => !atomIds.has(a.id)),
    bonds: graph.bonds.filter((b) => !atomIds.has(b.from) && !atomIds.has(b.to)),
  }
}

/**
 * Học từ ReShiki (`joining/atom_merge.rs`): gộp đỉnh `sourceId` vào `targetId` khi kéo thả trùng đỉnh.
 * Giữ nguyên vị trí `targetId` để vòng không bị méo, nối lại toàn bộ liên kết và loại liên kết trùng/tự nối.
 */
export function mergeAtomPair(graph: OrgGraph, sourceId: string, targetId: string): OrgGraph {
  if (sourceId === targetId) return graph
  const src = graph.atoms.find((a) => a.id === sourceId)
  const dst = graph.atoms.find((a) => a.id === targetId)
  if (!src || !dst) return graph

  const mergedLabel = dst.label || src.label
  const atoms = graph.atoms
    .filter((a) => a.id !== sourceId)
    .map((a) => (a.id === targetId ? { ...a, label: mergedLabel } : a))

  const seenPairs = new Set<string>()
  const bonds: OrgBond[] = []
  for (const b of graph.bonds) {
    const from = b.from === sourceId ? targetId : b.from
    const to = b.to === sourceId ? targetId : b.to
    if (from === to) continue
    const key = from < to ? `${from}|${to}` : `${to}|${from}`
    if (seenPairs.has(key)) continue
    seenPairs.add(key)
    bonds.push({ ...b, from, to })
  }
  return { ...graph, atoms, bonds }
}

/** Tìm toàn bộ các nguyên tử thuộc cùng 1 phân tử liên thông (dùng cho double-click chọn cả phân tử). */
export function getConnectedComponent(graph: OrgGraph, startAtomId: string): Set<string> {
  const visited = new Set<string>([startAtomId])
  const queue = [startAtomId]
  while (queue.length > 0) {
    const cur = queue.shift()!
    for (const b of graph.bonds) {
      const next = b.from === cur ? b.to : b.to === cur ? b.from : null
      if (next && !visited.has(next)) {
        visited.add(next)
        queue.push(next)
      }
    }
  }
  return visited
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
      if (kind === 'flipH') {
        return {
          ...a,
          x: Math.round(2 * cx - a.x),
          chargeOffset: a.chargeOffset ? { dx: -a.chargeOffset.dx, dy: a.chargeOffset.dy } : undefined,
        }
      }
      if (kind === 'flipV') {
        return {
          ...a,
          y: Math.round(2 * cy - a.y),
          chargeOffset: a.chargeOffset ? { dx: a.chargeOffset.dx, dy: -a.chargeOffset.dy } : undefined,
        }
      }
      const rx = a.x - cx
      const ry = a.y - cy
      return {
        ...a,
        x: Math.round(cx + rx * cos - ry * sin),
        y: Math.round(cy + rx * sin + ry * cos),
        chargeOffset: a.chargeOffset
          ? {
              dx: Math.round(a.chargeOffset.dx * cos - a.chargeOffset.dy * sin),
              dy: Math.round(a.chargeOffset.dx * sin + a.chargeOffset.dy * cos),
            }
          : undefined,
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
  ['OH₂', 'H₂O'],
  ['OH₃', 'H₃O'],
  ['NH₃', 'H₃N'],
  ['NH₄', 'H₄N'],
  ['NH₂', 'H₂N'],
  ['NH', 'HN'],
  ['SH', 'HS'],
  ['SH₂', 'H₂S'],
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
  if (/[₀-₉⁰-⁹⁺⁻]/.test(ch)) return 0.38
  return 0.55
}

export interface FormulaRun {
  kind: 'normal' | 'sub' | 'sup'
  text: string
}

const SUP_TO_ASCII: Record<string, string> = {
  '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4',
  '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9',
  '⁺': '+', '⁻': '-',
}

/**
 * Tách chuỗi công thức/nhãn nguyên tử thành các đoạn `normal` / `sub` / `sup` chuẩn Word:
 * - Chuyển các ký tự chỉ số dưới Unicode `₀–₉` sang chữ số thường `'0'–'9'` ở chế độ `sub`.
 * - Chuyển chỉ số trên Unicode `⁰–⁹⁺⁻` sang ký tự thường ở chế độ `sup`.
 * - Tự nhận diện cả chữ số ASCII đứng sau nguyên tố / ngoặc đóng (vd `C9H8O4`, `CH3`) thành `sub`.
 */
export function tokenizeFormulaRuns(input: string): FormulaRun[] {
  const runs: FormulaRun[] = []
  const push = (kind: FormulaRun['kind'], ch: string) => {
    const last = runs[runs.length - 1]
    if (last && last.kind === kind) last.text += ch
    else runs.push({ kind, text: ch })
  }

  let prevWasFormulaUnit = false
  for (const ch of input) {
    if (ch in SUB_MAP) {
      push('sub', SUB_MAP[ch])
      prevWasFormulaUnit = true
    } else if (ch in SUP_TO_ASCII) {
      push('sup', SUP_TO_ASCII[ch])
      prevWasFormulaUnit = false
    } else if (/[0-9]/.test(ch) && prevWasFormulaUnit) {
      push('sub', ch)
    } else {
      push('normal', ch)
      prevWasFormulaUnit = /[A-Za-z)\]]/.test(ch)
    }
  }
  return runs
}

export interface SvgTspanRun {
  text: string
  fontSize?: number
  dy?: number
}

/**
 * Sinh danh sách `<tspan>` chuẩn SVG với `dy` tính theo đơn vị px tuyệt đối so với baseline gốc:
 * - Chỉ số dưới (`sub`): cỡ `72%`, hạ baseline `+0.22 * fontSize`.
 * - Chỉ số trên (`sup`): cỡ `72%`, nâng baseline `-0.34 * fontSize`.
 * - Luôn hoàn trả `dy` về chính xác `0` cho đoạn `normal` kế tiếp (không bao giờ lệch độ cao trên `CH₂OH`, `CO₂CH₃`, `SO₃H`...).
 */
export function buildFormulaTspans(text: string, baseFontSize: number): SvgTspanRun[] {
  const runs = tokenizeFormulaRuns(text)
  const subSize = +(baseFontSize * 0.72).toFixed(2)
  const subShift = +(baseFontSize * 0.22).toFixed(2)
  const supShift = -(+(baseFontSize * 0.34).toFixed(2))

  let curShift = 0
  return runs.map((r) => {
    const targetShift = r.kind === 'sub' ? subShift : r.kind === 'sup' ? supShift : 0
    const delta = +(targetShift - curShift).toFixed(2)
    curShift = targetShift
    return {
      text: r.text,
      fontSize: r.kind === 'normal' ? undefined : subSize,
      dy: delta !== 0 ? delta : undefined,
    }
  })
}

/** Render chuỗi `<tspan>` XML chuẩn Word cho `exportOrganicSvg`. */
export function renderFormulaTspansSvg(text: string, baseFontSize: number): string {
  const spans = buildFormulaTspans(text, baseFontSize)
  if (spans.length === 1 && !spans[0].fontSize && !spans[0].dy) {
    return escapeXml(spans[0].text)
  }
  return spans
    .map((s) => {
      const fs = s.fontSize ? ` font-size="${s.fontSize}"` : ''
      const dy = s.dy ? ` dy="${s.dy}"` : ''
      return `<tspan${fs}${dy}>${escapeXml(s.text)}</tspan>`
    })
    .join('')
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
export function layoutAtomLabel(
  graph: OrgGraph,
  atom: OrgAtom,
  opts?: OrgRenderOptions,
): AtomLabelLayout | null {
  let raw = atom.label.trim()
  if (!raw && opts?.showTerminalMethyl && !(atom.charge ?? 0) && !atom.radical) {
    // Hiện CH₃ / H₃C tự động trên các đỉnh C bậc 1 có đúng 1 liên kết đơn
    const covBonds = graph.bonds.filter(
      (b) => b.type !== 'hbond' && b.type !== 'partial' && (b.from === atom.id || b.to === atom.id),
    )
    if (covBonds.length === 1 && (covBonds[0].type === 'single' || covBonds[0].type === 'wedge' || covBonds[0].type === 'dash')) {
      raw = 'CH₃'
    }
  }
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

/** Màu dị tố chuẩn IUPAC (tự điều chỉnh sáng hơn khi ở nền Bảng đen để đảm bảo tương phản). */
export function elementInkColor(label: string, defaultColor: string, opts?: OrgRenderOptions): string {
  if (!opts?.colorByElement || !label) return defaultColor
  const lead = label.match(/^([A-Z][a-z]?)/)?.[1] ?? ''
  // Nếu nhãn bị đảo ngược (HO, H₂N, HO₃S, O₂N) lấy dị tố đặc trưng
  const key =
    lead === 'H'
      ? label.includes('O') && !label.includes('C') && !label.includes('S')
        ? 'O'
        : label.includes('N')
          ? 'N'
          : label.includes('S')
            ? 'S'
            : lead
      : lead
  const dark = !!opts.isDark
  const palette: Record<string, [string, string]> = {
    O: ['#dc2626', '#f87171'],
    N: ['#2563eb', '#60a5fa'],
    Cl: ['#16a34a', '#4ade80'],
    F: ['#059669', '#34d399'],
    Br: ['#9a3412', '#fb923c'],
    I: ['#7e22ce', '#c084fc'],
    S: ['#b45309', '#facc15'],
    P: ['#ea580c', '#fb923c'],
  }
  const pair = palette[key]
  return pair ? (dark ? pair[1] : pair[0]) : defaultColor
}

export interface BondDrawPrimitives {
  lines: { x1: number; y1: number; x2: number; y2: number; strokeWidth?: number; dashArray?: string }[]
  dots?: { x: number; y: number; r: number }[]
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

  if (bond.type === 'bold') {
    return { lines: [{ x1, y1, x2, y2, strokeWidth: ACS_BOLD_WIDTH }] }
  }

  if (bond.type === 'partial') {
    return { lines: [{ x1, y1, x2, y2, dashArray: '4 3.5' }] }
  }

  if (bond.type === 'hbond') {
    const segLen = Math.hypot(x2 - x1, y2 - y1)
    const count = Math.max(3, Math.floor(segLen / 5.5))
    const dots: { x: number; y: number; r: number }[] = []
    for (let i = 1; i <= count; i++) {
      const t = i / (count + 1)
      dots.push({ x: x1 + (x2 - x1) * t, y: y1 + (y2 - y1) * t, r: 1.45 })
    }
    return { lines: [], dots }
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
  /** Vòng tròn quanh điện tích đơn (+ / −) khi bật chế độ IUPAC circledCharge */
  chargeCircle?: { cx: number; cy: number; r: number }
  dots: { x: number; y: number; r: number }[]
}

/** Tính tọa độ vẽ điện tích hình thức, gốc tự do (•) và cặp electron tự do (:) quanh nguyên tử. */
export function layoutAtomMarks(
  graph: OrgGraph,
  atom: OrgAtom,
  lbl: AtomLabelLayout | null,
  opts?: OrgRenderOptions,
): AtomMarksLayout | null {
  const charge = atom.charge ?? 0
  const radical = !!atom.radical
  const lonePairs = atom.lonePairs ?? 0
  if (charge === 0 && !radical && lonePairs === 0) return null

  const chargeText = formatCharge(charge)
  const isUnitCircled = !!opts?.circledCharge && (charge === 1 || charge === -1)
  let chargeX = lbl ? lbl.boxRight + (isUnitCircled ? 7 : 2) : atom.x + (isUnitCircled ? 12 : 8)
  let chargeY = lbl ? lbl.boxTop + 5 : atom.y - 6
  if (atom.chargeOffset) {
    chargeX = atom.x + atom.chargeOffset.dx - (isUnitCircled ? 0 : (chargeText.length * 4.5))
    chargeY = atom.y + atom.chargeOffset.dy + 5
  }
  const chargeCircle = isUnitCircled
    ? { cx: atom.chargeOffset ? atom.x + atom.chargeOffset.dx : chargeX, cy: atom.chargeOffset ? atom.y + atom.chargeOffset.dy : chargeY - 4.5, r: 6.5 }
    : undefined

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

  return { chargeText, chargeX, chargeY, chargeCircle, dots }
}

/** Tạo đường SVG lượn sóng hình sin mượt giữa (x1,y1) và (x2,y2) (chuẩn ChemDraw wavy line). */
export function computeWavyLinePath(x1: number, y1: number, x2: number, y2: number, amp = 4.5, halfWave = 6): string {
  const dx = x2 - x1
  const dy = y2 - y1
  const len = Math.hypot(dx, dy)
  if (len < 2) return `M ${x1.toFixed(1)} ${y1.toFixed(1)}`
  const ux = dx / len
  const uy = dy / len
  const nx = -uy
  const ny = ux
  const count = Math.max(2, Math.round(len / halfWave))
  const step = len / count
  let d = `M ${x1.toFixed(1)} ${y1.toFixed(1)}`
  for (let i = 0; i < count; i++) {
    const sign = i % 2 === 0 ? 1 : -1
    const mx = x1 + ux * (step * (i + 0.5)) + nx * amp * sign
    const my = y1 + uy * (step * (i + 0.5)) + ny * amp * sign
    const ex = x1 + ux * (step * (i + 1))
    const ey = y1 + uy * (step * (i + 1))
    d += ` Q ${mx.toFixed(1)} ${my.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`
  }
  return d
}

/** Tính đường cung tròn (270°, 180°, 120°, 90°) từ điểm kéo (x1,y1) → (x2,y2). */
export function computeArcPath(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  sweepDeg: 270 | 180 | 120 | 90,
): { d: string; cx: number; cy: number; r: number } {
  const cx = (x1 + x2) / 2
  const cy = (y1 + y2) / 2
  const r = Math.max(10, Math.hypot(x2 - x1, y2 - y1) / 2)
  const dragAng = Math.hypot(x2 - x1, y2 - y1) < 2 ? 0 : Math.atan2(y2 - y1, x2 - x1)
  const midAng = dragAng - Math.PI / 2
  const halfRad = (sweepDeg * Math.PI) / 360
  const startAng = midAng - halfRad
  const endAng = midAng + halfRad
  const sx = cx + Math.cos(startAng) * r
  const sy = cy + Math.sin(startAng) * r
  const ex = cx + Math.cos(endAng) * r
  const ey = cy + Math.sin(endAng) * r
  const largeArc = sweepDeg > 180 ? 1 : 0
  return {
    d: `M ${sx.toFixed(1)} ${sy.toFixed(1)} A ${r.toFixed(1)} ${r.toFixed(1)} 0 ${largeArc} 1 ${ex.toFixed(1)} ${ey.toFixed(1)}`,
    cx,
    cy,
    r,
  }
}

export function getOrgShapeBounds(s: OrgShape): { minX: number; minY: number; maxX: number; maxY: number } {
  if (s.kind === 'circle') {
    const cx = (s.x1 + s.x2) / 2
    const cy = (s.y1 + s.y2) / 2
    const r = Math.max(8, Math.max(Math.abs(s.x2 - s.x1), Math.abs(s.y2 - s.y1)) / 2)
    return { minX: cx - r - 6, minY: cy - r - 6, maxX: cx + r + 8, maxY: cy + r + 8 }
  }
  if (s.kind === 'arc-270' || s.kind === 'arc-180' || s.kind === 'arc-120' || s.kind === 'arc-90') {
    const cx = (s.x1 + s.x2) / 2
    const cy = (s.y1 + s.y2) / 2
    const r = Math.max(10, Math.hypot(s.x2 - s.x1, s.y2 - s.y1) / 2)
    return { minX: cx - r - 6, minY: cy - r - 6, maxX: cx + r + 6, maxY: cy + r + 6 }
  }
  const minX = Math.min(s.x1, s.x2)
  const maxX = Math.max(s.x1, s.x2)
  const minY = Math.min(s.y1, s.y2)
  const maxY = Math.max(s.y1, s.y2)
  return { minX: minX - 8, minY: minY - 8, maxX: maxX + 10, maxY: maxY + 10 }
}

/** Kiểm tra điểm (x, y) có chạm vào hình vẽ ChemDraw hay không (dùng cho Tẩy và Di chuyển). */
export function hitTestOrgShape(s: OrgShape, x: number, y: number, tol = 10): boolean {
  if (s.kind === 'line' || s.kind === 'dashed-line' || s.kind === 'wavy-line' || s.kind === 'bold-line') {
    return pointToSegment(x, y, s.x1, s.y1, s.x2, s.y2) <= Math.max(tol, s.kind === 'bold-line' ? 12 : 10)
  }
  if (s.kind === 'arc-270' || s.kind === 'arc-180' || s.kind === 'arc-120' || s.kind === 'arc-90') {
    const cx = (s.x1 + s.x2) / 2
    const cy = (s.y1 + s.y2) / 2
    const r = Math.max(10, Math.hypot(s.x2 - s.x1, s.y2 - s.y1) / 2)
    return Math.abs(dist(x, y, cx, cy) - r) <= tol + 2
  }
  if (s.kind === 'circle') {
    const cx = (s.x1 + s.x2) / 2
    const cy = (s.y1 + s.y2) / 2
    const r = Math.max(8, Math.max(Math.abs(s.x2 - s.x1), Math.abs(s.y2 - s.y1)) / 2)
    const d = dist(x, y, cx, cy)
    if (s.style === 'filled' || s.style === 'shaded' || s.style === 'shadow') return d <= r + tol
    return Math.abs(d - r) <= tol || d <= r
  }
  const minX = Math.min(s.x1, s.x2)
  const maxX = Math.max(s.x1, s.x2)
  const minY = Math.min(s.y1, s.y2)
  const maxY = Math.max(s.y1, s.y2)
  return x >= minX - tol && x <= maxX + tol && y >= minY - tol && y <= maxY + tol
}

/** Xuất mã SVG cho 1 hình vẽ ChemDraw (hỗ trợ màu viền `strokeColor` và màu nền `fillColor` riêng biệt). */
function renderOrgShapeSvg(s: OrgShape, color: string, isDark?: boolean): { defs?: string; body: string } {
  const gradId = `org-sh-${s.id}`
  const lineCol = s.strokeColor || color
  const customFill = s.fillColor && s.fillColor !== 'transparent' ? s.fillColor : null
  const shadowFill = isDark ? 'rgba(255,255,255,0.28)' : 'rgba(0,0,0,0.28)'
  const bgFill = isDark ? '#1e293b' : '#ffffff'

  if (s.kind === 'line') {
    return {
      body: `<line x1="${s.x1.toFixed(1)}" y1="${s.y1.toFixed(1)}" x2="${s.x2.toFixed(1)}" y2="${s.y2.toFixed(1)}" stroke="${lineCol}" stroke-width="${ACS_LINE_WIDTH}"/>`,
    }
  }
  if (s.kind === 'dashed-line') {
    return {
      body: `<line x1="${s.x1.toFixed(1)}" y1="${s.y1.toFixed(1)}" x2="${s.x2.toFixed(1)}" y2="${s.y2.toFixed(1)}" stroke="${lineCol}" stroke-width="${ACS_LINE_WIDTH}" stroke-dasharray="6 4"/>`,
    }
  }
  if (s.kind === 'bold-line') {
    return {
      body: `<line x1="${s.x1.toFixed(1)}" y1="${s.y1.toFixed(1)}" x2="${s.x2.toFixed(1)}" y2="${s.y2.toFixed(1)}" stroke="${lineCol}" stroke-width="${ACS_BOLD_WIDTH}" stroke-linecap="butt"/>`,
    }
  }
  if (s.kind === 'wavy-line') {
    const d = computeWavyLinePath(s.x1, s.y1, s.x2, s.y2)
    return {
      body: `<path d="${d}" fill="none" stroke="${lineCol}" stroke-width="${ACS_LINE_WIDTH}"/>`,
    }
  }
  if (s.kind === 'arc-270' || s.kind === 'arc-180' || s.kind === 'arc-120' || s.kind === 'arc-90') {
    const deg = (s.kind === 'arc-270' ? 270 : s.kind === 'arc-180' ? 180 : s.kind === 'arc-120' ? 120 : 90) as
      | 270
      | 180
      | 120
      | 90
    const arc = computeArcPath(s.x1, s.y1, s.x2, s.y2, deg)
    const da = s.style === 'dashed' ? ' stroke-dasharray="3.5 3"' : ''
    return {
      body: `<path d="${arc.d}" fill="none" stroke="${lineCol}" stroke-width="${ACS_LINE_WIDTH}"${da}/>`,
    }
  }

  const shadeBase = customFill || lineCol
  const defs =
    s.style === 'shaded'
      ? `<radialGradient id="${gradId}" cx="35%" cy="30%" r="70%"><stop offset="0%" stop-color="#ffffff"/><stop offset="52%" stop-color="${shadeBase}" stop-opacity="0.82"/><stop offset="100%" stop-color="${shadeBase}"/></radialGradient>`
      : undefined
  const fillAttr =
    s.style === 'filled'
      ? customFill || lineCol
      : s.style === 'shaded'
        ? `url(#${gradId})`
        : s.style === 'shadow'
          ? customFill || bgFill
          : customFill || 'none'
  const dashAttr = s.style === 'dashed' ? ' stroke-dasharray="4 3.5"' : ''

  if (s.kind === 'circle') {
    const cx = (s.x1 + s.x2) / 2
    const cy = (s.y1 + s.y2) / 2
    const r = Math.max(8, Math.max(Math.abs(s.x2 - s.x1), Math.abs(s.y2 - s.y1)) / 2)
    const shadow =
      s.style === 'shadow'
        ? `<circle cx="${(cx + 4).toFixed(1)}" cy="${(cy + 4).toFixed(1)}" r="${r.toFixed(1)}" fill="${shadowFill}" stroke="none"/>`
        : ''
    return {
      defs,
      body: `${shadow}<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(1)}" fill="${fillAttr}" stroke="${lineCol}" stroke-width="${ACS_LINE_WIDTH}"${dashAttr}/>`,
    }
  }

  const lx = Math.min(s.x1, s.x2)
  const ty = Math.min(s.y1, s.y2)
  const w = Math.max(12, Math.abs(s.x2 - s.x1))
  const h = Math.max(12, Math.abs(s.y2 - s.y1))

  if (s.kind === 'oval') {
    const cx = lx + w / 2
    const cy = ty + h / 2
    const rx = w / 2
    const ry = h / 2
    const shadow =
      s.style === 'shadow'
        ? `<ellipse cx="${(cx + 4).toFixed(1)}" cy="${(cy + 4).toFixed(1)}" rx="${rx.toFixed(1)}" ry="${ry.toFixed(1)}" fill="${shadowFill}" stroke="none"/>`
        : ''
    return {
      defs,
      body: `${shadow}<ellipse cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" rx="${rx.toFixed(1)}" ry="${ry.toFixed(1)}" fill="${fillAttr}" stroke="${lineCol}" stroke-width="${ACS_LINE_WIDTH}"${dashAttr}/>`,
    }
  }

  const rxAttr = s.kind === 'rounded-rect' ? ` rx="${Math.min(12, Math.min(w, h) * 0.28).toFixed(1)}"` : ''
  const shadow =
    s.style === 'shadow'
      ? `<rect x="${(lx + 4).toFixed(1)}" y="${(ty + 4).toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}"${rxAttr} fill="${shadowFill}" stroke="none"/>`
      : ''
  return {
    defs,
    body: `${shadow}<rect x="${lx.toFixed(1)}" y="${ty.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}"${rxAttr} fill="${fillAttr}" stroke="${lineCol}" stroke-width="${ACS_LINE_WIDTH}"${dashAttr}/>`,
  }
}

/** Xuất đồ thị thành SVG vector chuẩn ACS Document 1996 + ChemDraw label anchor, font Times New Roman. */
export function exportOrganicSvg(
  graph: OrgGraph,
  color: string,
  opts?: OrgRenderOptions,
): { dataURL: string; width: number; height: number; x: number; y: number } | null {
  if (
    graph.atoms.length === 0 &&
    !(graph.reactionArrows?.length) &&
    !(graph.plusSigns?.length) &&
    !(graph.brackets?.length) &&
    !(graph.shapes?.length)
  ) {
    return null
  }
  const atomMap = new Map(graph.atoms.map((a) => [a.id, a]))
  const labels = new Map<string, AtomLabelLayout | null>(
    graph.atoms.map((a) => [a.id, layoutAtomLabel(graph, a, opts)]),
  )
  const marks = new Map<string, AtomMarksLayout | null>(
    graph.atoms.map((a) => [a.id, layoutAtomMarks(graph, a, labels.get(a.id) ?? null, opts)]),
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
        minX = Math.min(minX, mk.chargeX - 10)
        maxX = Math.max(maxX, mk.chargeX + mk.chargeText.length * 10 + 8)
        minY = Math.min(minY, mk.chargeY - 14)
        maxY = Math.max(maxY, mk.chargeY + 8)
      }
      for (const d of mk.dots) {
        minX = Math.min(minX, d.x - d.r - 2)
        maxX = Math.max(maxX, d.x + d.r + 2)
        minY = Math.min(minY, d.y - d.r - 2)
        maxY = Math.max(maxY, d.y + d.r + 2)
      }
    }
    const loc = layoutAtomLocant(graph, a)
    if (loc) {
      minX = Math.min(minX, loc.x - 10)
      maxX = Math.max(maxX, loc.x + 10)
      minY = Math.min(minY, loc.y - 12)
      maxY = Math.max(maxY, loc.y + 4)
    }
  }

  for (const br of graph.brackets ?? []) {
    minX = Math.min(minX, br.x1 - 6, br.x2 - 6)
    maxX = Math.max(maxX, br.x1 + 22, br.x2 + 22)
    minY = Math.min(minY, br.y1 - 12, br.y2 - 12)
    maxY = Math.max(maxY, br.y1 + 14, br.y2 + 14)
  }
  for (const ra of graph.reactionArrows ?? []) {
    minX = Math.min(minX, ra.x1 - 10, ra.x2 - 10)
    maxX = Math.max(maxX, ra.x1 + 10, ra.x2 + 10)
    minY = Math.min(minY, ra.y1 - (ra.above ? 28 : 12), ra.y2 - (ra.above ? 28 : 12))
    maxY = Math.max(maxY, ra.y1 + (ra.below ? 28 : 12), ra.y2 + (ra.below ? 28 : 12))
  }
  for (const p of graph.plusSigns ?? []) {
    minX = Math.min(minX, p.x - 14)
    maxX = Math.max(maxX, p.x + 14)
    minY = Math.min(minY, p.y - 14)
    maxY = Math.max(maxY, p.y + 14)
  }
  for (const ca of graph.curvedArrows ?? []) {
    minX = Math.min(minX, ca.x1 - 24, ca.x2 - 24)
    maxX = Math.max(maxX, ca.x1 + 24, ca.x2 + 24)
    minY = Math.min(minY, ca.y1 - 24, ca.y2 - 24)
    maxY = Math.max(maxY, ca.y1 + 24, ca.y2 + 24)
  }
  for (const sh of graph.shapes ?? []) {
    const b = getOrgShapeBounds(sh)
    minX = Math.min(minX, b.minX)
    maxX = Math.max(maxX, b.maxX)
    minY = Math.min(minY, b.minY)
    maxY = Math.max(maxY, b.maxY)
  }
  for (const ex of opts?.extraLabels ?? []) {
    minX = Math.min(minX, ex.x - 18)
    maxX = Math.max(maxX, ex.x + 18)
    minY = Math.min(minY, ex.y - 14)
    maxY = Math.max(maxY, ex.y + 8)
  }

  const pad = 12
  const vx = Math.floor(minX - pad)
  const vy = Math.floor(minY - pad)
  const vw = Math.max(50, Math.ceil(maxX - minX + pad * 2))
  const vh = Math.max(50, Math.ceil(maxY - minY + pad * 2))

  const defsParts: string[] = []
  const parts: string[] = []
  for (const sh of graph.shapes ?? []) {
    const rendered = renderOrgShapeSvg(sh, color, opts?.isDark)
    if (rendered.defs) defsParts.push(rendered.defs)
    parts.push(rendered.body)
  }
  for (const b of graph.bonds) {
    const geom = computeBondGeometry(graph, b, labels, atomMap)
    if (!geom) continue
    for (const l of geom.lines) {
      const sw = l.strokeWidth ? ` stroke-width="${l.strokeWidth}"` : ''
      const da = l.dashArray ? ` stroke-dasharray="${l.dashArray}"` : ''
      parts.push(`<line x1="${l.x1.toFixed(1)}" y1="${l.y1.toFixed(1)}" x2="${l.x2.toFixed(1)}" y2="${l.y2.toFixed(1)}"${sw}${da}/>`)
    }
    if (geom.dots) {
      for (const d of geom.dots) {
        parts.push(`<circle cx="${d.x.toFixed(1)}" cy="${d.y.toFixed(1)}" r="${d.r}" fill="${color}" stroke="none"/>`)
      }
    }
    if (geom.polygon) {
      parts.push(`<polygon fill="${color}" stroke="none" points="${geom.polygon}"/>`)
    }
  }

  for (const a of graph.atoms) {
    const lbl = labels.get(a.id)
    const atomColor = elementInkColor(lbl?.text ?? a.label, color, opts)
    if (lbl) {
      parts.push(
        `<text x="${lbl.textX.toFixed(1)}" y="${lbl.baselineY.toFixed(1)}" text-anchor="${lbl.textAnchor}" dominant-baseline="alphabetic" font-family="'Times New Roman', Times, serif" font-size="${ACS_FONT_SIZE}" fill="${atomColor}" stroke="none">${renderFormulaTspansSvg(lbl.text, ACS_FONT_SIZE)}</text>`,
      )
    }
    const mk = marks.get(a.id)
    if (mk) {
      if (mk.chargeCircle) {
        parts.push(
          `<circle cx="${mk.chargeCircle.cx.toFixed(1)}" cy="${mk.chargeCircle.cy.toFixed(1)}" r="${mk.chargeCircle.r}" fill="none" stroke="${atomColor}" stroke-width="1.1"/>`,
          `<text x="${mk.chargeCircle.cx.toFixed(1)}" y="${(mk.chargeCircle.cy + 4.5).toFixed(1)}" text-anchor="middle" dominant-baseline="alphabetic" font-family="'Times New Roman', Times, serif" font-size="13" font-weight="600" fill="${atomColor}" stroke="none">${escapeXml(mk.chargeText)}</text>`,
        )
      } else if (mk.chargeText) {
        parts.push(
          `<text x="${mk.chargeX.toFixed(1)}" y="${mk.chargeY.toFixed(1)}" text-anchor="start" dominant-baseline="alphabetic" font-family="'Times New Roman', Times, serif" font-size="16" font-weight="600" fill="${atomColor}" stroke="none">${escapeXml(mk.chargeText)}</text>`,
        )
      }
      for (const d of mk.dots) {
        parts.push(`<circle cx="${d.x.toFixed(1)}" cy="${d.y.toFixed(1)}" r="${d.r}" fill="${atomColor}" stroke="none"/>`)
      }
    }
    const loc = layoutAtomLocant(graph, a)
    if (loc) {
      parts.push(
        `<text x="${loc.x.toFixed(1)}" y="${loc.y.toFixed(1)}" text-anchor="middle" dominant-baseline="alphabetic" font-family="'Times New Roman', Times, serif" font-size="13" fill="${color}" stroke="none">${escapeXml(loc.text)}</text>`,
      )
    }
  }

  // Dấu ngoặc Polyme [...]n & Trạng thái chuyển tiếp [...]‡
  for (const br of graph.brackets ?? []) {
    const lx = Math.min(br.x1, br.x2)
    const rx = Math.max(br.x1, br.x2)
    const ty = Math.min(br.y1, br.y2)
    const by = Math.max(br.y1, br.y2)
    const lip = 8
    parts.push(
      `<path d="M ${(lx + lip).toFixed(1)} ${ty.toFixed(1)} H ${lx.toFixed(1)} V ${by.toFixed(1)} H ${(lx + lip).toFixed(1)}" stroke="${color}" stroke-width="${ACS_LINE_WIDTH}" fill="none"/>`,
      `<path d="M ${(rx - lip).toFixed(1)} ${ty.toFixed(1)} H ${rx.toFixed(1)} V ${by.toFixed(1)} H ${(rx - lip).toFixed(1)}" stroke="${color}" stroke-width="${ACS_LINE_WIDTH}" fill="none"/>`,
    )
    if (br.kind === 'ts') {
      parts.push(
        `<text x="${(rx + 4).toFixed(1)}" y="${(ty + 10).toFixed(1)}" text-anchor="start" dominant-baseline="alphabetic" font-family="'Times New Roman', Times, serif" font-size="18" fill="${color}" stroke="none">‡</text>`,
      )
    } else if (br.subscript) {
      parts.push(
        `<text x="${(rx + 4).toFixed(1)}" y="${(by + 5).toFixed(1)}" text-anchor="start" dominant-baseline="alphabetic" font-family="'Times New Roman', Times, serif" font-size="18" font-style="italic" fill="${color}" stroke="none">${escapeXml(br.subscript)}</text>`,
      )
    }
  }

  // Dấu + giữa các chất tham gia / sản phẩm
  for (const p of graph.plusSigns ?? []) {
    parts.push(
      `<text x="${p.x.toFixed(1)}" y="${(p.y + 8).toFixed(1)}" text-anchor="middle" dominant-baseline="alphabetic" font-family="'Times New Roman', Times, serif" font-size="26" fill="${color}" stroke="none">+</text>`,
    )
  }

  // Mũi tên phản ứng (→, ⇌, ↔) + điều kiện trên/dưới (Times New Roman)
  for (const ra of graph.reactionArrows ?? []) {
    const dx = ra.x2 - ra.x1
    const dy = ra.y2 - ra.y1
    const len = Math.hypot(dx, dy) || 1
    const ux = dx / len
    const uy = dy / len
    const nx = -uy
    const ny = ux
    const mx = (ra.x1 + ra.x2) / 2
    const my = (ra.y1 + ra.y2) / 2

    if (ra.kind === 'equilibrium') {
      const o = 3.2
      const ax1 = ra.x1 + nx * o
      const ay1 = ra.y1 + ny * o
      const ax2 = ra.x2 + nx * o
      const ay2 = ra.y2 + ny * o
      const bx1 = ra.x1 - nx * o
      const by1 = ra.y1 - ny * o
      const bx2 = ra.x2 - nx * o
      const by2 = ra.y2 - ny * o
      parts.push(
        `<line x1="${ax1.toFixed(1)}" y1="${ay1.toFixed(1)}" x2="${ax2.toFixed(1)}" y2="${ay2.toFixed(1)}"/>`,
        `<path d="M ${ax2.toFixed(1)} ${ay2.toFixed(1)} L ${(ax2 - ux * 9 + nx * 4).toFixed(1)} ${(ay2 - uy * 9 + ny * 4).toFixed(1)}" fill="none"/>`,
        `<line x1="${bx1.toFixed(1)}" y1="${by1.toFixed(1)}" x2="${bx2.toFixed(1)}" y2="${by2.toFixed(1)}"/>`,
        `<path d="M ${bx1.toFixed(1)} ${by1.toFixed(1)} L ${(bx1 + ux * 9 - nx * 4).toFixed(1)} ${(by1 + uy * 9 - ny * 4).toFixed(1)}" fill="none"/>`,
      )
    } else {
      parts.push(`<line x1="${ra.x1.toFixed(1)}" y1="${ra.y1.toFixed(1)}" x2="${ra.x2.toFixed(1)}" y2="${ra.y2.toFixed(1)}"/>`)
      parts.push(
        `<polygon fill="${color}" stroke="none" points="${ra.x2.toFixed(1)},${ra.y2.toFixed(1)} ${(ra.x2 - ux * 10 + nx * 4).toFixed(1)},${(ra.y2 - uy * 10 + ny * 4).toFixed(1)} ${(ra.x2 - ux * 10 - nx * 4).toFixed(1)},${(ra.y2 - uy * 10 - ny * 4).toFixed(1)}"/>`,
      )
      if (ra.kind === 'resonance') {
        parts.push(
          `<polygon fill="${color}" stroke="none" points="${ra.x1.toFixed(1)},${ra.y1.toFixed(1)} ${(ra.x1 + ux * 10 + nx * 4).toFixed(1)},${(ra.y1 + uy * 10 + ny * 4).toFixed(1)} ${(ra.x1 + ux * 10 - nx * 4).toFixed(1)},${(ra.y1 + uy * 10 - ny * 4).toFixed(1)}"/>`,
        )
      }
    }
    if (ra.above) {
      parts.push(
        `<text x="${mx.toFixed(1)}" y="${(my - 10).toFixed(1)}" text-anchor="middle" dominant-baseline="alphabetic" font-family="'Times New Roman', Times, serif" font-size="16" fill="${color}" stroke="none">${renderFormulaTspansSvg(ra.above, 16)}</text>`,
      )
    }
    if (ra.below) {
      parts.push(
        `<text x="${mx.toFixed(1)}" y="${(my + 20).toFixed(1)}" text-anchor="middle" dominant-baseline="alphabetic" font-family="'Times New Roman', Times, serif" font-size="16" fill="${color}" stroke="none">${renderFormulaTspansSvg(ra.below, 16)}</text>`,
      )
    }
  }

  // Mũi tên cong chuyển electron (2e đầy / 1e fishhook)
  for (const ca of graph.curvedArrows ?? []) {
    const g = computeCurvedArrowGeometry(ca)
    parts.push(`<path d="${g.path}" stroke="${color}" stroke-width="1.4" fill="none"/>`)
    if (ca.electrons === 1) {
      parts.push(`<path d="${g.head}" stroke="${color}" stroke-width="1.4" fill="none"/>`)
    } else {
      parts.push(`<polygon fill="${color}" stroke="none" points="${g.head}"/>`)
    }
  }

  // Nhãn lập thể (R)/(S)/(E)/(Z) & đánh số hợp chất 1, 2, 3...
  for (const ex of opts?.extraLabels ?? []) {
    const fs = ex.fontSize ?? 14
    const fi = ex.italic ? ' font-style="italic"' : ''
    const fw = ex.bold ? ' font-weight="700"' : ''
    parts.push(
      `<text x="${ex.x.toFixed(1)}" y="${ex.y.toFixed(1)}" text-anchor="middle" dominant-baseline="alphabetic" font-family="'Times New Roman', Times, serif" font-size="${fs}"${fi}${fw} fill="${color}" stroke="none">${escapeXml(ex.text)}</text>`,
    )
  }

  const defsXml = defsParts.length > 0 ? `<defs>${defsParts.join('')}</defs>` : ''
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vx} ${vy} ${vw} ${vh}" width="${vw}" height="${vh}" fill="none" stroke="${color}" stroke-width="${ACS_LINE_WIDTH}" stroke-linecap="round" stroke-linejoin="round">` +
    defsXml +
    parts.join('') +
    `</svg>`

  const scale = opts?.exportScale ?? 1.6
  return {
    dataURL: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg),
    width: Math.round(vw * scale),
    height: Math.round(vh * scale),
    x: vx,
    y: vy,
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
  if (type === 'hbond' || type === 'partial') return 0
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
    const hetero = parseSimpleHetero(raw)
    if (hetero) {
      const maxH = adjustedValence(hetero.sym, hetero.sym === 'S' ? 6 : hetero.baseValence, charge, radical)
      if (used + hetero.explicitH > maxH) {
        errors.set(a.id, `${raw} vượt hóa trị ${maxH} (hiện có ${used + hetero.explicitH} liên kết)`)
      }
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

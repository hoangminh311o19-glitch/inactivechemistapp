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

export const BOND_LEN = 52
export const SNAP_DIST = 18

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
    const hit = nextAtoms.find((a) => dist(a.x, a.y, x, y) < 14)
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

/** Tính điểm đầu/cuối của liên kết sau khi rút ngắn nếu đầu mút có nhãn nguyên tử (tránh đè chữ). */
export function trimBondEnds(a1: OrgAtom, a2: OrgAtom) {
  const dx = a2.x - a1.x
  const dy = a2.y - a1.y
  const len = Math.hypot(dx, dy) || 1
  const ux = dx / len
  const uy = dy / len
  const t1 = a1.label ? Math.min(15 + Math.max(0, a1.label.length - 1) * 3, len * 0.42) : 0
  const t2 = a2.label ? Math.min(15 + Math.max(0, a2.label.length - 1) * 3, len * 0.42) : 0
  return {
    x1: a1.x + ux * t1,
    y1: a1.y + uy * t1,
    x2: a2.x - ux * t2,
    y2: a2.y - uy * t2,
    ux,
    uy,
  }
}

/** Xuất đồ thị thành SVG vector sắc nét, nền trong suốt, cắt sát bounding box. */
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
    const padX = a.label ? Math.max(18, a.label.length * 7) : 10
    minX = Math.min(minX, a.x - padX)
    maxX = Math.max(maxX, a.x + padX)
    minY = Math.min(minY, a.y - 16)
    maxY = Math.max(maxY, a.y + 16)
  }

  const pad = 16
  const vx = Math.floor(minX - pad)
  const vy = Math.floor(minY - pad)
  const vw = Math.max(60, Math.ceil(maxX - minX + pad * 2))
  const vh = Math.max(60, Math.ceil(maxY - minY + pad * 2))

  const parts: string[] = []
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
      const o = 3.2
      parts.push(
        `<line x1="${(x1 + nx * o).toFixed(1)}" y1="${(y1 + ny * o).toFixed(1)}" x2="${(x2 + nx * o).toFixed(1)}" y2="${(y2 + ny * o).toFixed(1)}"/>`,
        `<line x1="${(x1 - nx * o).toFixed(1)}" y1="${(y1 - ny * o).toFixed(1)}" x2="${(x2 - nx * o).toFixed(1)}" y2="${(y2 - ny * o).toFixed(1)}"/>`,
      )
    } else if (b.type === 'triple') {
      const o = 4.6
      parts.push(
        `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"/>`,
        `<line x1="${(x1 + nx * o).toFixed(1)}" y1="${(y1 + ny * o).toFixed(1)}" x2="${(x2 + nx * o).toFixed(1)}" y2="${(y2 + ny * o).toFixed(1)}"/>`,
        `<line x1="${(x1 - nx * o).toFixed(1)}" y1="${(y1 - ny * o).toFixed(1)}" x2="${(x2 - nx * o).toFixed(1)}" y2="${(y2 - ny * o).toFixed(1)}"/>`,
      )
    } else if (b.type === 'wedge') {
      const w = 5.5
      parts.push(
        `<polygon fill="${color}" stroke="none" points="${x1.toFixed(1)},${y1.toFixed(1)} ${(x2 + nx * w).toFixed(1)},${(y2 + ny * w).toFixed(1)} ${(x2 - nx * w).toFixed(1)},${(y2 - ny * w).toFixed(1)}"/>`,
      )
    } else if (b.type === 'dash') {
      const steps = 6
      for (let i = 1; i <= steps; i++) {
        const t = i / (steps + 1)
        const cx = x1 + (x2 - x1) * t
        const cy = y1 + (y2 - y1) * t
        const w = 1.5 + t * 4
        parts.push(
          `<line x1="${(cx + nx * w).toFixed(1)}" y1="${(cy + ny * w).toFixed(1)}" x2="${(cx - nx * w).toFixed(1)}" y2="${(cy - ny * w).toFixed(1)}"/>`,
        )
      }
    }
  }

  for (const a of graph.atoms) {
    if (!a.label) continue
    parts.push(
      `<text x="${a.x.toFixed(1)}" y="${a.y.toFixed(1)}" text-anchor="middle" dominant-baseline="central" font-family="Arial, Helvetica, sans-serif" font-size="16" font-weight="600" fill="${color}" stroke="none">${escapeXml(a.label)}</text>`,
    )
  }

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vx} ${vy} ${vw} ${vh}" width="${vw}" height="${vh}" fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">` +
    parts.join('') +
    `</svg>`

  // Phóng nhẹ 1.25x khi dán vào Excalidraw để dễ nhìn khi giảng dạy
  return {
    dataURL: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg),
    width: Math.round(vw * 1.25),
    height: Math.round(vh * 1.25),
  }
}

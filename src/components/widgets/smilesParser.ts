import { BOND_LEN, dist, type BondType, type OrgAtom, type OrgBond, type OrgGraph } from './organicGraph'

interface ParsedAtom {
  idx: number
  element: string
  aromatic: boolean
  explicitH: number | null
  charge: number
}

interface ParsedBond {
  a: number
  b: number
  order: 1 | 2 | 3
  aromatic: boolean
}

const ORGANIC_TWO = new Set(['Cl', 'Br'])
const ORGANIC_ONE = new Set(['B', 'C', 'N', 'O', 'P', 'S', 'F', 'I'])
const AROMATIC_ONE = new Set(['b', 'c', 'n', 'o', 'p', 's'])

function parseBracketAtom(inner: string): Omit<ParsedAtom, 'idx'> | null {
  let i = 0
  // Bỏ qua số khối đồng vị nếu có (vd [13C])
  while (i < inner.length && /\d/.test(inner[i])) i++
  if (i >= inner.length) return null

  let element = ''
  let aromatic = false
  if (/[a-z]/.test(inner[i])) {
    aromatic = true
    element = inner[i].toUpperCase()
    i++
  } else if (/[A-Z]/.test(inner[i])) {
    element = inner[i++]
    if (i < inner.length && /[a-z]/.test(inner[i])) element += inner[i++]
  } else {
    return null
  }

  // Bỏ qua ký hiệu lập thể @ / @@
  while (i < inner.length && inner[i] === '@') i++

  let explicitH: number | null = null
  if (i < inner.length && inner[i] === 'H') {
    i++
    let num = ''
    while (i < inner.length && /\d/.test(inner[i])) num += inner[i++]
    explicitH = num ? Number(num) : 1
  }

  let charge = 0
  while (i < inner.length && (inner[i] === '+' || inner[i] === '-')) {
    const sign = inner[i++] === '+' ? 1 : -1
    let num = ''
    while (i < inner.length && /\d/.test(inner[i])) num += inner[i++]
    charge += sign * (num ? Number(num) : 1)
  }

  return { element, aromatic, explicitH, charge }
}

/**
 * Parser SMILES gọn nhẹ 100% offline: hỗ trợ nguyên tử hữu cơ, ngoặc [...],
 * phân nhánh (...), liên kết -, =, #, :, đóng vòng 1..9 / %10.., và vòng thơm (Kekulé).
 */
export function parseSmilesToGraph(input: string, cx = 380, cy = 210): OrgGraph | null {
  const s = input.trim()
  if (!s || /\s/.test(s)) return null

  const atoms: ParsedAtom[] = []
  const bonds: ParsedBond[] = []
  const branchStack: (number | null)[] = []
  const ringOpen = new Map<number, { atomIdx: number; pendingOrder: 1 | 2 | 3 | null; pendingArom: boolean }>()

  let prev: number | null = null
  let pendingOrder: 1 | 2 | 3 | null = null
  let pendingArom = false
  let i = 0

  const addBond = (a: number, b: number, order: 1 | 2 | 3 | null, arom: boolean) => {
    if (a === b) return
    if (bonds.some((e) => (e.a === a && e.b === b) || (e.a === b && e.b === a))) return
    const isArom = arom || (order === null && atoms[a].aromatic && atoms[b].aromatic)
    bonds.push({ a, b, order: order ?? 1, aromatic: isArom })
  }

  while (i < s.length) {
    const ch = s[i]

    if (ch === '(') {
      branchStack.push(prev)
      i++
      continue
    }
    if (ch === ')') {
      if (branchStack.length === 0) return null
      prev = branchStack.pop() ?? null
      pendingOrder = null
      pendingArom = false
      i++
      continue
    }
    if (ch === '.') {
      prev = null
      pendingOrder = null
      pendingArom = false
      i++
      continue
    }
    if (ch === '-' || ch === '/' || ch === '\\') {
      pendingOrder = 1
      pendingArom = false
      i++
      continue
    }
    if (ch === '=') {
      pendingOrder = 2
      pendingArom = false
      i++
      continue
    }
    if (ch === '#') {
      pendingOrder = 3
      pendingArom = false
      i++
      continue
    }
    if (ch === ':') {
      pendingOrder = 1
      pendingArom = true
      i++
      continue
    }

    // Đóng/mở vòng (1..9 hoặc %nn)
    if (/[0-9]/.test(ch) || ch === '%') {
      if (prev === null) return null
      let ringNum = 0
      if (ch === '%') {
        const two = s.slice(i + 1, i + 3)
        if (!/^\d\d$/.test(two)) return null
        ringNum = Number(two)
        i += 3
      } else {
        ringNum = Number(ch)
        i++
      }
      const opened = ringOpen.get(ringNum)
      if (opened) {
        addBond(opened.atomIdx, prev, pendingOrder ?? opened.pendingOrder, pendingArom || opened.pendingArom)
        ringOpen.delete(ringNum)
      } else {
        ringOpen.set(ringNum, { atomIdx: prev, pendingOrder, pendingArom })
      }
      pendingOrder = null
      pendingArom = false
      continue
    }

    // Nguyên tử trong ngoặc vuông [...]
    if (ch === '[') {
      const end = s.indexOf(']', i + 1)
      if (end < 0) return null
      const parsed = parseBracketAtom(s.slice(i + 1, end))
      if (!parsed) return null
      const idx = atoms.length
      atoms.push({ idx, ...parsed })
      if (prev !== null) addBond(prev, idx, pendingOrder, pendingArom)
      prev = idx
      pendingOrder = null
      pendingArom = false
      i = end + 1
      continue
    }

    // Nguyên tử hữu cơ 2 ký tự (Cl, Br) hoặc 1 ký tự
    const two = s.slice(i, i + 2)
    if (ORGANIC_TWO.has(two)) {
      const idx = atoms.length
      atoms.push({ idx, element: two, aromatic: false, explicitH: null, charge: 0 })
      if (prev !== null) addBond(prev, idx, pendingOrder, pendingArom)
      prev = idx
      pendingOrder = null
      pendingArom = false
      i += 2
      continue
    }
    if (ORGANIC_ONE.has(ch) || AROMATIC_ONE.has(ch)) {
      const aromatic = AROMATIC_ONE.has(ch)
      const idx = atoms.length
      atoms.push({ idx, element: ch.toUpperCase(), aromatic, explicitH: null, charge: 0 })
      if (prev !== null) addBond(prev, idx, pendingOrder, pendingArom)
      prev = idx
      pendingOrder = null
      pendingArom = false
      i++
      continue
    }

    // Ký tự không hợp lệ cho SMILES
    return null
  }

  if (atoms.length === 0 || branchStack.length > 0 || ringOpen.size > 0) return null

  // 1. Kekulize các liên kết thơm (c1ccccc1, c1ccncc1, c1ccc2ccccc2c1...)
  const aromMatched = new Set<number>()
  const canTakeDouble = (idx: number) => {
    if (aromMatched.has(idx)) return false
    const a = atoms[idx]
    if (!a.aromatic) return false
    if (a.element === 'O' || a.element === 'S') return false
    if (a.element === 'N' && (a.explicitH ?? 0) > 0) return false
    // Không gắn nối đôi thơm nếu nguyên tử đã có nối đôi ngoại vòng (vd C=O trong purin/pyridon)
    if (bonds.some((b) => !b.aromatic && b.order >= 2 && (b.a === idx || b.b === idx))) return false
    return true
  }
  for (const b of bonds) {
    if (b.aromatic && canTakeDouble(b.a) && canTakeDouble(b.b)) {
      b.order = 2
      aromMatched.add(b.a)
      aromMatched.add(b.b)
    }
  }

  // 2. Xây dựng danh sách kề & tìm các vòng cơ sở (3..8 đỉnh)
  const adj: number[][] = Array.from({ length: atoms.length }, () => [])
  for (const b of bonds) {
    adj[b.a].push(b.b)
    adj[b.b].push(b.a)
  }

  const rings: number[][] = []
  const ringKeys = new Set<string>()
  for (const b of bonds) {
    // BFS tìm đường ngắn nhất từ b.a -> b.b không đi qua cạnh b
    const queue: number[][] = [[b.a]]
    const seen = new Set<number>([b.a])
    let found: number[] | null = null
    while (queue.length > 0) {
      const path = queue.shift()!
      if (path.length > 7) continue
      const cur = path[path.length - 1]
      for (const nxt of adj[cur]) {
        if (cur === b.a && nxt === b.b) continue
        if (nxt === b.b) {
          found = [...path, nxt]
          break
        }
        if (!seen.has(nxt)) {
          seen.add(nxt)
          queue.push([...path, nxt])
        }
      }
      if (found) break
    }
    if (found && found.length >= 3 && found.length <= 8) {
      const key = [...found].sort((x, y) => x - y).join(',')
      if (!ringKeys.has(key)) {
        ringKeys.add(key)
        rings.push(found)
      }
    }
  }

  // 3. Layout 2D: đặt các vòng trước (ưu tiên vòng nối chung cạnh), sau đó trải nhánh BFS
  const pos = new Map<number, { x: number; y: number }>()
  const placedRings = new Set<number>()

  const placeFreeRing = (ring: number[], rcx: number, rcy: number) => {
    const n = ring.length
    const r = BOND_LEN / (2 * Math.sin(Math.PI / n))
    for (let k = 0; k < n; k++) {
      const ang = -Math.PI / 2 + (k * 2 * Math.PI) / n
      pos.set(ring[k], { x: rcx + Math.cos(ang) * r, y: rcy + Math.sin(ang) * r })
    }
  }

  if (rings.length > 0) {
    // Đặt vòng đầu tiên ở gốc
    placeFreeRing(rings[0], 0, 0)
    placedRings.add(0)

    // Lặp đặt các vòng ghép chung cạnh / chung đỉnh
    let progress = true
    while (progress) {
      progress = false
      for (let ri = 0; ri < rings.length; ri++) {
        if (placedRings.has(ri)) continue
        const ring = rings[ri]
        const n = ring.length

        // Tìm cạnh chung đã đặt tọa độ
        let sharedEdge: [number, number] | null = null
        for (let k = 0; k < n; k++) {
          const u = ring[k]
          const v = ring[(k + 1) % n]
          if (pos.has(u) && pos.has(v)) {
            sharedEdge = [k, (k + 1) % n]
            break
          }
        }
        if (sharedEdge) {
          const [k1, k2] = sharedEdge
          const p1 = pos.get(ring[k1])!
          const p2 = pos.get(ring[k2])!
          const dx = p2.x - p1.x
          const dy = p2.y - p1.y
          const L = Math.hypot(dx, dy) || BOND_LEN
          const nx = -dy / L
          const ny = dx / L
          // Chọn phía xa trọng tâm các nguyên tử đã đặt
          let avgX = 0
          let avgY = 0
          for (const p of pos.values()) {
            avgX += p.x
            avgY += p.y
          }
          avgX /= pos.size
          avgY /= pos.size
          const mx = (p1.x + p2.x) / 2
          const my = (p1.y + p2.y) / 2
          const side = (avgX - mx) * nx + (avgY - my) * ny > 0 ? -1 : 1
          const apothem = (L / 2) / Math.tan(Math.PI / n)
          const rcx = mx + side * nx * apothem
          const rcy = my + side * ny * apothem
          const r = (L / 2) / Math.sin(Math.PI / n)
          const ang1 = Math.atan2(p1.y - rcy, p1.x - rcx)
          const ang2 = Math.atan2(p2.y - rcy, p2.x - rcx)
          const step = (2 * Math.PI) / n
          const diff = Math.atan2(Math.sin(ang2 - ang1), Math.cos(ang2 - ang1))
          const dir = diff >= 0 ? 1 : -1
          for (let m = 1; m <= n - 2; m++) {
            const targetIdx = ring[(k2 + m) % n]
            if (!pos.has(targetIdx)) {
              const ang = ang2 + dir * step * m
              pos.set(targetIdx, { x: rcx + Math.cos(ang) * r, y: rcy + Math.sin(ang) * r })
            }
          }
          placedRings.add(ri)
          progress = true
        }
      }
    }
  }

  // Đặt các nguyên tử còn lại theo BFS (góc 120° tự nhiên, 180° nếu nối ba)
  const bondMap = new Map<string, ParsedBond>()
  for (const b of bonds) {
    bondMap.set(`${b.a},${b.b}`, b)
    bondMap.set(`${b.b},${b.a}`, b)
  }

  const pickBestAngle = (u: number, child: number): number => {
    const pu = pos.get(u)!
    const used: number[] = []
    let tripleOpp: number | null = null
    for (const nb of adj[u]) {
      const pn = pos.get(nb)
      if (!pn) continue
      const ang = Math.atan2(pn.y - pu.y, pn.x - pu.x)
      used.push(ang)
      const b1 = bondMap.get(`${u},${nb}`)
      const b2 = bondMap.get(`${u},${child}`)
      if (b1?.order === 3 || b2?.order === 3) tripleOpp = ang + Math.PI
    }
    if (tripleOpp !== null) return tripleOpp
    if (used.length === 0) return -Math.PI / 6

    // Thử 12 hướng bội số 30°; ưu tiên hướng xa các liên kết kề và không đè nguyên tử cũ
    let bestAng = -Math.PI / 6
    let bestScore = -Infinity
    for (let k = 0; k < 12; k++) {
      const cand = ((k * 30 - 30) * Math.PI) / 180
      let minSep = Math.PI
      for (const a of used) {
        let d = Math.abs(cand - a) % (2 * Math.PI)
        if (d > Math.PI) d = 2 * Math.PI - d
        if (d < minSep) minSep = d
      }
      const cx2 = pu.x + Math.cos(cand) * BOND_LEN
      const cy2 = pu.y + Math.sin(cand) * BOND_LEN
      let minDist = 999
      for (const p of pos.values()) {
        const d = dist(p.x, p.y, cx2, cy2)
        if (d < minDist) minDist = d
      }
      const clashPenalty = minDist < BOND_LEN * 0.65 ? -5 : 0
      const score = minSep + clashPenalty
      if (score > bestScore + 0.001) {
        bestScore = score
        bestAng = cand
      }
    }
    return bestAng
  }

  let compOffsetX = 0
  while (pos.size < atoms.length) {
    // Ưu tiên mở rộng từ các đỉnh đã đặt
    const queue: number[] = [...pos.keys()]
    if (queue.length === 0) {
      const firstUnplaced = atoms.find((a) => !pos.has(a.idx))!
      pos.set(firstUnplaced.idx, { x: compOffsetX, y: 0 })
      queue.push(firstUnplaced.idx)
    }

    let expanded = false
    while (queue.length > 0) {
      const u = queue.shift()!
      for (const v of adj[u]) {
        if (pos.has(v)) continue
        // Nếu v thuộc 1 vòng chưa đặt -> đặt luôn cả vòng đó nối vào u
        const unplacedRingIdx = rings.findIndex((r, ri) => !placedRings.has(ri) && r.includes(v))
        const ang = pickBestAngle(u, v)
        const pu = pos.get(u)!
        const vx = pu.x + Math.cos(ang) * BOND_LEN
        const vy = pu.y + Math.sin(ang) * BOND_LEN
        if (unplacedRingIdx >= 0) {
          const ring = rings[unplacedRingIdx]
          const n = ring.length
          const rad = BOND_LEN / (2 * Math.sin(Math.PI / n))
          const rcx = vx + Math.cos(ang) * rad
          const rcy = vy + Math.sin(ang) * rad
          const startPos = ring.indexOf(v)
          const baseAng = ang + Math.PI
          for (let k = 0; k < n; k++) {
            const idx = ring[(startPos + k) % n]
            const a = baseAng + (k * 2 * Math.PI) / n
            pos.set(idx, { x: rcx + Math.cos(a) * rad, y: rcy + Math.sin(a) * rad })
            queue.push(idx)
          }
          placedRings.add(unplacedRingIdx)
        } else {
          pos.set(v, { x: vx, y: vy })
          queue.push(v)
        }
        expanded = true
      }
    }

    if (!expanded) {
      // Thành phần rời (muối, vd CC(=O)[O-].[Na+])
      let maxX = -Infinity
      for (const p of pos.values()) maxX = Math.max(maxX, p.x)
      compOffsetX = Number.isFinite(maxX) ? maxX + BOND_LEN * 2.2 : 0
      const nextUnplaced = atoms.find((a) => !pos.has(a.idx))!
      pos.set(nextUnplaced.idx, { x: compOffsetX, y: 0 })
    }
  }

  // 4. Chuyển sang OrgGraph (nhãn nhóm chức gọn kiểu ChemDraw + căn giữa canvas)
  const orderSum = new Array<number>(atoms.length).fill(0)
  for (const b of bonds) {
    orderSum[b.a] += b.order
    orderSum[b.b] += b.order
  }

  const SUB = '₀₁₂₃₄₅₆₇₈₉'
  const makeLabel = (a: ParsedAtom): string => {
    const used = orderSum[a.idx]
    if (a.element === 'C' && a.charge === 0 && atoms.length > 1) return ''
    if (a.element === 'C' && atoms.length === 1) return a.charge === 0 ? 'CH₄' : 'C'

    if (a.explicitH !== null) {
      if (a.explicitH === 0) return a.element
      return a.explicitH === 1 ? `${a.element}H` : `${a.element}H${SUB[a.explicitH] ?? a.explicitH}`
    }

    // Tự ghi H rõ cho dị tố O, N, S khi trung hòa để đẹp kiểu ChemDraw (OH, NH₂, NH, SH)
    if (a.charge === 0) {
      if (a.element === 'O' && used === 1) return 'OH'
      if (a.element === 'S' && used === 1) return 'SH'
      if (a.element === 'N') {
        const h = Math.max(0, 3 - used)
        if (h === 1) return 'NH'
        if (h === 2) return 'NH₂'
        if (h === 3) return 'NH₃'
      }
    }
    return a.element
  }

  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (const p of pos.values()) {
    minX = Math.min(minX, p.x)
    maxX = Math.max(maxX, p.x)
    minY = Math.min(minY, p.y)
    maxY = Math.max(maxY, p.y)
  }
  const w = maxX - minX || 1
  const h = maxY - minY || 1
  const scale = Math.min(1, 640 / w, 320 / h)
  const midX = (minX + maxX) / 2
  const midY = (minY + maxY) / 2

  const seq = Math.random().toString(36).slice(2, 6)
  const orgAtoms: OrgAtom[] = atoms.map((a) => {
    const p = pos.get(a.idx)!
    return {
      id: `sm_${seq}_${a.idx}`,
      x: Math.round(cx + (p.x - midX) * scale),
      y: Math.round(cy + (p.y - midY) * scale),
      label: makeLabel(a),
      charge: a.charge !== 0 ? a.charge : undefined,
    }
  })

  const orgBonds: OrgBond[] = bonds.map((b, bi) => ({
    id: `smb_${seq}_${bi}`,
    from: orgAtoms[b.a].id,
    to: orgAtoms[b.b].id,
    type: (b.order === 2 ? 'double' : b.order === 3 ? 'triple' : 'single') as BondType,
  }))

  return { atoms: orgAtoms, bonds: orgBonds }
}

/* ==================== XUẤT SMILES TỪ ĐỒ THỊ (GRAPH -> SMILES) ==================== */

const GROUP_TO_SMILES: Record<string, string> = {
  OH: 'O',
  HO: 'O',
  'NH₂': 'N',
  'H₂N': 'N',
  NH: 'N',
  HN: 'N',
  SH: 'S',
  HS: 'S',
  'CH₃': 'C',
  'H₃C': 'C',
  'CH₂': 'C',
  'H₂C': 'C',
  CH: 'C',
  HC: 'C',
  'CH₄': 'C',
  'CH₂OH': 'CO',
  'HOCH₂': 'CO',
  COOH: 'C(=O)O',
  HOOC: 'C(=O)O',
  CHO: 'C=O',
  OHC: 'C=O',
  'NO₂': '[N+](=O)[O-]',
  'O₂N': '[N+](=O)[O-]',
  'SO₃H': 'S(=O)(=O)O',
  'HO₃S': 'S(=O)(=O)O',
  CN: 'C#N',
  NC: 'C#N',
  'OCH₃': 'OC',
  'H₃CO': 'OC',
  'C₂H₅': 'CC',
  'H₅C₂': 'CC',
}

function atomToSmilesToken(a: OrgAtom): string {
  const raw = a.label.trim()
  const ch = a.charge ?? 0
  if (ch !== 0) {
    const sym = !raw ? 'C' : raw.match(/^([A-Z][a-z]?)/)?.[1] ?? 'C'
    const sign = ch > 0 ? '+' : '-'
    const mag = Math.abs(ch) > 1 ? String(Math.abs(ch)) : ''
    return `[${sym}${sign}${mag}]`
  }
  if (!raw) return 'C'
  if (raw in GROUP_TO_SMILES) return GROUP_TO_SMILES[raw]
  if (/^(Cl|Br|[BCNOPSFHI])$/.test(raw)) return raw
  return `[${raw}]`
}

function bondSym(t: BondType): string {
  if (t === 'double') return '='
  if (t === 'triple') return '#'
  return ''
}

/** Xuất đồ thị phân tử sang chuỗi SMILES chuẩn (DFS spanning tree + đóng vòng tự động + nhiều thành phần). */
export function graphToSmiles(graph: OrgGraph): string {
  if (graph.atoms.length === 0) return ''

  // Chỉ lấy liên kết cộng hóa trị (bỏ qua liên kết H / bán phần)
  const covBonds = graph.bonds.filter((b) => b.type !== 'hbond' && b.type !== 'partial')
  const adj = new Map<string, { to: string; bond: OrgBond }[]>()
  for (const a of graph.atoms) adj.set(a.id, [])
  for (const b of covBonds) {
    adj.get(b.from)?.push({ to: b.to, bond: b })
    adj.get(b.to)?.push({ to: b.from, bond: b })
  }

  const visited = new Set<string>()
  const parent = new Map<string, string | null>()
  const treeChildren = new Map<string, { to: string; bond: OrgBond }[]>()
  const ringClosures = new Map<string, { num: number; sym: string }[]>()
  const seenBackEdges = new Set<string>()
  let nextRing = 1

  const addClosure = (id: string, num: number, sym: string) => {
    const list = ringClosures.get(id) ?? []
    list.push({ num, sym })
    ringClosures.set(id, list)
  }

  const dfsBuild = (u: string, p: string | null) => {
    visited.add(u)
    parent.set(u, p)
    const children: { to: string; bond: OrgBond }[] = []
    for (const edge of adj.get(u) ?? []) {
      if (edge.to === p) continue
      if (!visited.has(edge.to)) {
        children.push(edge)
        dfsBuild(edge.to, u)
      } else {
        const key = [u, edge.to].sort().join('|')
        if (!seenBackEdges.has(key)) {
          seenBackEdges.add(key)
          const rNum = nextRing++
          addClosure(u, rNum, bondSym(edge.bond.type))
          addClosure(edge.to, rNum, '')
        }
      }
    }
    treeChildren.set(u, children)
  }

  const atomMap = new Map(graph.atoms.map((a) => [a.id, a]))
  const formatRingNum = (n: number) => (n >= 10 ? `%${n}` : String(n))

  const emit = (u: string): string => {
    const a = atomMap.get(u)!
    let out = atomToSmilesToken(a)
    for (const cl of ringClosures.get(u) ?? []) {
      out += cl.sym + formatRingNum(cl.num)
    }
    const children = treeChildren.get(u) ?? []
    for (let i = 0; i < children.length; i++) {
      const ch = children[i]
      const seg = bondSym(ch.bond.type) + emit(ch.to)
      out += i < children.length - 1 ? `(${seg})` : seg
    }
    return out
  }

  const components: string[] = []
  for (const a of graph.atoms) {
    if (!visited.has(a.id)) {
      dfsBuild(a.id, null)
      components.push(emit(a.id))
    }
  }
  return components.join('.')
}

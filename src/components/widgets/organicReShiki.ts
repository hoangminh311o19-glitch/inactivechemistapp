/**
 * Các tính năng hóa học 2D & tiện ích nâng cao được port 100% offline từ ReShiki:
 * - Nhận diện lập thể CIP (R)/(S) và (E)/(Z) (calculation_stereo.rs)
 * - Làm đẹp cấu trúc 2D chuẩn ACS 1996 (app/cleanup.rs)
 * - Bung nhóm chức viết tắt thành đồ thị nguyên tử thật (app/abbreviations.rs)
 * - Tính Exact Mass, độ bất bão hòa (DBE / Δ) & phân tích thành phần % nguyên tố (naming.rs)
 * - Kéo cắt mảnh phổ khối MS Scissors (canvas/ms_scissors.rs)
 * - Xuất / nhập MDL Molfile V2000 (clipboard.rs)
 * - Đánh số hợp chất tự động 1, 2, 3... dưới mỗi phân tử (app/compound_numbers.rs)
 */
import { ELEMENTS } from '../../data/elements'
import {
  addOrUpdateBond,
  analyzeFormula,
  BOND_LEN,
  nextBondAngle,
  straightenTripleBond,
  type BondType,
  type OrgAtom,
  type OrgBond,
  type OrgGraph,
} from './organicGraph'
import { parseSmilesToGraph } from './smilesParser'

const uid = () => Math.random().toString(36).slice(2, 9)

/** Khối lượng đồng vị phổ biến nhất (Monoisotopic Exact Mass) cho các nguyên tố hữu cơ. */
const EXACT_MASS: Record<string, number> = {
  H: 1.00782503,
  D: 2.01410178,
  B: 11.009305,
  C: 12.0,
  N: 14.003074005,
  O: 15.99491462,
  F: 18.99840316,
  Na: 22.98976928,
  Mg: 23.9850417,
  Si: 27.97692653,
  P: 30.973761998,
  S: 31.972071174,
  Cl: 34.96885268,
  K: 38.96370649,
  Br: 78.9183376,
  I: 126.9044719,
  Li: 7.01600344,
}

const ATOMIC_NUM_MAP = new Map(ELEMENTS.map((e) => [e.symbol, e.z]))
const ATOMIC_MASS_MAP = new Map(ELEMENTS.map((e) => [e.symbol, e.mass]))

function primarySymbol(label: string): string {
  const clean = label.trim()
  if (!clean) return 'C'
  if (clean === 'D') return 'H'
  const m = clean.match(/^([A-Z][a-z]?)/)
  return m ? m[1] : 'C'
}

function atomicZ(label: string): number {
  const clean = label.trim()
  if (clean === 'D') return 1.5 // Deuterium ưu tiên cao hơn H theo CIP
  return ATOMIC_NUM_MAP.get(primarySymbol(clean)) ?? 6
}

function bondOrderNum(t: BondType): number {
  if (t === 'double') return 2
  if (t === 'triple') return 3
  if (t === 'hbond' || t === 'partial') return 0
  return 1
}

/* ============================================================================
 * 1. TÍNH CHẤT PHÂN TỬ: EXACT MASS, DBE (Δ), PHÂN TÍCH % NGUYÊN TỐ
 * ========================================================================== */

export interface MolProperties {
  exactMass: number
  dbe: number
  elementalAnalysis: string
}

export function computeMolProperties(graph: OrgGraph): MolProperties | null {
  const info = analyzeFormula(graph)
  if (!info) return null

  let exactMass = 0
  const entries = Object.entries(info.counts).sort(([a], [b]) => {
    if (a === 'C') return -1
    if (b === 'C') return 1
    if (a === 'H') return -1
    if (b === 'H') return 1
    return a.localeCompare(b)
  })

  for (const [el, n] of entries) {
    exactMass += (EXACT_MASS[el] ?? ATOMIC_MASS_MAP.get(el) ?? 0) * n
  }

  const c = (info.counts.C ?? 0) + (info.counts.Si ?? 0)
  const h = (info.counts.H ?? 0) + (info.counts.D ?? 0)
  const hal = (info.counts.F ?? 0) + (info.counts.Cl ?? 0) + (info.counts.Br ?? 0) + (info.counts.I ?? 0)
  const n = (info.counts.N ?? 0) + (info.counts.P ?? 0)
  const dbe = Math.max(0, Math.round((c - (h + hal) / 2 + n / 2 + 1) * 2) / 2)

  const elementalAnalysis =
    info.mw > 0
      ? entries
          .map(([el, cnt]) => {
            const pct = (((ATOMIC_MASS_MAP.get(el) ?? 0) * cnt) / info.mw) * 100
            return `${el} ${pct.toFixed(2)}%`
          })
          .join(', ')
      : ''

  return { exactMass, dbe, elementalAnalysis }
}

/* ============================================================================
 * 2. NHẬN DIỆN LẬP THỂ CIP: (R)/(S) VÀ (E)/(Z)
 * ========================================================================== */

export interface StereoLabel {
  id: string
  x: number
  y: number
  text: '(R)' | '(S)' | '(E)' | '(Z)'
}

/** Tính khóa ưu tiên CIP đệ quy (tối đa sâu 5 tầng) cho một nhánh xuất phát từ `startId` bỏ qua `parentId`. */
function cipSignature(
  graph: OrgGraph,
  atomMap: Map<string, OrgAtom>,
  adj: Map<string, { to: string; order: number }[]>,
  startId: string,
  parentId: string,
  depth: number,
  visited: Set<string>,
): string {
  const atom = atomMap.get(startId)
  if (!atom) return '000'
  const z = atomicZ(atom.label)
  const zStr = String(Math.round(z * 10)).padStart(4, '0')
  if (depth <= 0) return zStr

  const nextVisited = new Set(visited)
  nextVisited.add(startId)

  const subs: string[] = []
  // Nếu nguyên tử mang nhãn viết tắt (vd OH, COOH, NH₂, CH₃, CF₃...), bổ sung chữ ký nội bộ
  const lbl = atom.label.trim()
  if (lbl && lbl !== primarySymbol(lbl)) {
    if (lbl === 'OH' || lbl === 'HO') subs.push('0010')
    else if (lbl === 'NH₂' || lbl === 'H₂N') subs.push('0010', '0010')
    else if (lbl === 'CH₃' || lbl === 'H₃C') subs.push('0010', '0010', '0010')
    else if (lbl === 'COOH' || lbl === 'HOOC') subs.push('0080', '0080', '0080')
    else if (lbl === 'CHO' || lbl === 'OHC') subs.push('0080', '0080', '0010')
    else if (lbl === 'CF₃' || lbl === 'F₃C') subs.push('0090', '0090', '0090')
    else if (lbl === 'NO₂' || lbl === 'O₂N') subs.push('0080', '0080', '0080')
    else if (lbl === 'CN' || lbl === 'NC') subs.push('0070', '0070', '0070')
    else if (lbl === 'OCH₃' || lbl === 'H₃CO') subs.push('0060')
    else if (lbl === 'C₂H₅' || lbl === 'H₅C₂') subs.push('0060', '0010', '0010')
    else subs.push(lbl)
  }

  for (const nb of adj.get(startId) ?? []) {
    if (nb.to === parentId) continue
    // Phantom atoms cho liên kết đôi/ba theo quy tắc CIP
    const targetZ = String(Math.round(atomicZ(atomMap.get(nb.to)?.label ?? '') * 10)).padStart(4, '0')
    for (let k = 1; k < nb.order; k++) subs.push(targetZ)
    if (nextVisited.has(nb.to)) {
      subs.push(targetZ)
    } else {
      subs.push(cipSignature(graph, atomMap, adj, nb.to, startId, depth - 1, nextVisited))
    }
  }
  subs.sort().reverse()
  return `${zStr}(${subs.join(',')})`
}

export function computeStereoLabels(graph: OrgGraph): StereoLabel[] {
  const out: StereoLabel[] = []
  const atomMap = new Map(graph.atoms.map((a) => [a.id, a]))
  const adj = new Map<string, { to: string; order: number; bond: OrgBond }[]>()
  for (const a of graph.atoms) adj.set(a.id, [])
  for (const b of graph.bonds) {
    const order = bondOrderNum(b.type)
    if (order === 0) continue
    adj.get(b.from)?.push({ to: b.to, order, bond: b })
    adj.get(b.to)?.push({ to: b.from, order, bond: b })
  }

  // A. Tâm bất đối (R)/(S): đỉnh C sp³ có 3 hoặc 4 liên kết đơn và ít nhất 1 liên kết nêm (wedge/dash)
  for (const a of graph.atoms) {
    if (primarySymbol(a.label) !== 'C') continue
    const nbs = adj.get(a.id) ?? []
    if (nbs.length < 3 || nbs.length > 4) continue
    if (nbs.some((n) => n.order !== 1)) continue
    const hasStereoBond = nbs.some(
      (n) => (n.bond.type === 'wedge' || n.bond.type === 'dash') && n.bond.from === a.id,
    )
    const hasAnyStereo = nbs.some((n) => n.bond.type === 'wedge' || n.bond.type === 'dash')
    if (!hasStereoBond && !hasAnyStereo) continue

    type Ligand = { sig: string; vx: number; vy: number; vz: number }
    const ligands: Ligand[] = nbs.map((n) => {
      const target = atomMap.get(n.to)!
      const dx = target.x - a.x
      const dy = target.y - a.y
      const len = Math.hypot(dx, dy) || 1
      let vz = 0
      if (n.bond.type === 'wedge') vz = 0.85
      else if (n.bond.type === 'dash') vz = -0.85
      return {
        sig: cipSignature(graph, atomMap, adj, n.to, a.id, 4, new Set([a.id])),
        vx: dx / len,
        vy: dy / len,
        vz,
      }
    })

    // Nếu chỉ có 3 nhóm thế hiển thị -> thêm H ẩn hướng ngược lại với nêm
    if (ligands.length === 3) {
      const zSum = ligands.reduce((s, l) => s + l.vz, 0)
      const avgX = ligands.reduce((s, l) => s + l.vx, 0)
      const avgY = ligands.reduce((s, l) => s + l.vy, 0)
      ligands.push({
        sig: '0010',
        vx: -avgX * 0.2,
        vy: -avgY * 0.2,
        vz: zSum >= 0 ? -0.9 : 0.9,
      })
    }

    // Kiểm tra 4 nhóm thế phải đôi một khác nhau
    const uniqueSigs = new Set(ligands.map((l) => l.sig))
    if (uniqueSigs.size < 4) continue

    // Sắp xếp giảm dần ưu tiên CIP: [0]=cao nhất (#1), [1]=#2, [2]=#3, [3]=thấp nhất (#4)
    ligands.sort((x, y) => (y.sig > x.sig ? 1 : y.sig < x.sig ? -1 : 0))

    // Tính định thức 3D có dấu của 3 vector từ #4 đến #1, #2, #3 (trục Y SVG hướng xuống -> đảo dấu)
    const [p1, p2, p3, p4] = ligands
    const ax = p1.vx - p4.vx, ay = -(p1.vy - p4.vy), az = p1.vz - p4.vz
    const bx = p2.vx - p4.vx, by = -(p2.vy - p4.vy), bz = p2.vz - p4.vz
    const cx = p3.vx - p4.vx, cy = -(p3.vy - p4.vy), cz = p3.vz - p4.vz
    const det =
      ax * (by * cz - bz * cy) -
      ay * (bx * cz - bz * cx) +
      az * (bx * cy - by * cx)
    if (Math.abs(det) < 1e-4) continue

    const ang = nextBondAngle(graph, a)
    out.push({
      id: `rs-${a.id}`,
      x: Math.round(a.x + Math.cos(ang) * 16),
      y: Math.round(a.y + Math.sin(ang) * 16),
      text: det < 0 ? '(R)' : '(S)',
    })
  }

  // B. Liên kết đôi C=C: nhận diện (E)/(Z)
  for (const b of graph.bonds) {
    if (b.type !== 'double') continue
    const a1 = atomMap.get(b.from)
    const a2 = atomMap.get(b.to)
    if (!a1 || !a2) continue
    if (primarySymbol(a1.label) !== 'C' || primarySymbol(a2.label) !== 'C') continue

    // Bỏ qua liên kết đôi trong vòng nhỏ (<= 7 cạnh)
    const isSmallRing = (() => {
      const q: { id: string; d: number }[] = [{ id: a1.id, d: 0 }]
      const vis = new Set([a1.id])
      while (q.length > 0) {
        const cur = q.shift()!
        if (cur.d >= 6) continue
        for (const nb of adj.get(cur.id) ?? []) {
          if (cur.id === a1.id && nb.to === a2.id) continue
          if (nb.to === a2.id) return true
          if (!vis.has(nb.to)) {
            vis.add(nb.to)
            q.push({ id: nb.to, d: cur.d + 1 })
          }
        }
      }
      return false
    })()
    if (isSmallRing) continue

    const pickTop = (center: OrgAtom, otherId: string) => {
      const subs = (adj.get(center.id) ?? [])
        .filter((n) => n.to !== otherId)
        .map((n) => {
          const t = atomMap.get(n.to)!
          return {
            sig: cipSignature(graph, atomMap, adj, n.to, center.id, 4, new Set([center.id])),
            x: t.x,
            y: t.y,
          }
        })
      if (subs.length === 0 || subs.length > 2) return null
      if (subs.length === 1) {
        // Nhóm còn lại là H ẩn (ưu tiên thấp nhất '0010')
        if (subs[0].sig === '0010') return null
        return subs[0]
      }
      if (subs[0].sig === subs[1].sig) return null
      return subs[0].sig > subs[1].sig ? subs[0] : subs[1]
    }

    const top1 = pickTop(a1, a2.id)
    const top2 = pickTop(a2, a1.id)
    if (!top1 || !top2) continue

    const dx = a2.x - a1.x
    const dy = a2.y - a1.y
    const s1 = dx * (top1.y - a1.y) - dy * (top1.x - a1.x)
    const s2 = dx * (top2.y - a1.y) - dy * (top2.x - a1.x)
    if (Math.abs(s1) < 1e-3 || Math.abs(s2) < 1e-3) continue

    const isZ = s1 * s2 > 0
    const mx = (a1.x + a2.x) / 2
    const my = (a1.y + a2.y) / 2
    const len = Math.hypot(dx, dy) || 1
    out.push({
      id: `ez-${b.id}`,
      x: Math.round(mx - (dy / len) * 14),
      y: Math.round(my + (dx / len) * 14),
      text: isZ ? '(Z)' : '(E)',
    })
  }

  return out
}

/* ============================================================================
 * 3. LÀM ĐẸP CẤU TRÚC 2D (CLEANUP — HỌC TỪ ReShiki `app/cleanup.rs`)
 * ========================================================================== */

/**
 * Chuẩn hóa chiều dài mọi liên kết về đúng `BOND_LEN` (36px), làm mượt góc về bội số 30°,
 * giữ nguyên các vòng và duỗi thẳng liên kết ba về 180°.
 */
export function cleanupGraph(graph: OrgGraph, selectedIds?: Set<string>): OrgGraph {
  if (graph.atoms.length < 2) return graph
  const scope =
    selectedIds && selectedIds.size >= 2
      ? selectedIds
      : new Set(graph.atoms.map((a) => a.id))

  const atoms = graph.atoms.map((a) => ({ ...a }))
  const atomMap = new Map(atoms.map((a) => [a.id, a]))
  const activeBonds = graph.bonds.filter((b) => scope.has(b.from) && scope.has(b.to))
  if (activeBonds.length === 0) return graph

  // Xây dựng danh sách kề trong phạm vi
  const adj = new Map<string, string[]>()
  for (const id of scope) adj.set(id, [])
  for (const b of activeBonds) {
    adj.get(b.from)?.push(b.to)
    adj.get(b.to)?.push(b.from)
  }

  // Duyệt BFS từng thành phần liên thông để tái tạo tọa độ chuẩn BOND_LEN
  const visited = new Set<string>()
  for (const startId of scope) {
    if (visited.has(startId)) continue
    const compIds: string[] = []
    const q = [startId]
    visited.add(startId)
    while (q.length > 0) {
      const cur = q.shift()!
      compIds.push(cur)
      for (const nb of adj.get(cur) ?? []) {
        if (!visited.has(nb)) {
          visited.add(nb)
          q.push(nb)
        }
      }
    }
    if (compIds.length < 2) continue

    // Bảo toàn tâm khối lượng ban đầu
    const oldCx = compIds.reduce((s, id) => s + atomMap.get(id)!.x, 0) / compIds.length
    const oldCy = compIds.reduce((s, id) => s + atomMap.get(id)!.y, 0) / compIds.length

    // Tối ưu lò xo có hướng (25 vòng): kéo độ dài cạnh về BOND_LEN + góc cạnh về bội 30°
    const compSet = new Set(compIds)
    const compBonds = activeBonds.filter((b) => compSet.has(b.from) && compSet.has(b.to))

    for (let iter = 0; iter < 28; iter++) {
      const fx = new Map<string, number>()
      const fy = new Map<string, number>()
      for (const id of compIds) {
        fx.set(id, 0)
        fy.set(id, 0)
      }

      // Lực lò xo kéo độ dài liên kết về đúng BOND_LEN & hút góc về bội số 30°
      for (const b of compBonds) {
        const a = atomMap.get(b.from)!
        const c = atomMap.get(b.to)!
        const dx = c.x - a.x
        const dy = c.y - a.y
        const d = Math.hypot(dx, dy) || 1
        const rawAng = Math.atan2(dy, dx)
        const snappedAng = Math.round(rawAng / (Math.PI / 6)) * (Math.PI / 6)
        const targetAng = rawAng + (snappedAng - rawAng) * 0.35
        const tx = Math.cos(targetAng) * BOND_LEN
        const ty = Math.sin(targetAng) * BOND_LEN
        const ex = (tx - dx) * 0.28
        const ey = (ty - dy) * 0.28
        fx.set(a.id, fx.get(a.id)! - ex)
        fy.set(a.id, fy.get(a.id)! - ey)
        fx.set(c.id, fx.get(c.id)! + ex)
        fy.set(c.id, fy.get(c.id)! + ey)
        void d
      }

      // Lực đẩy nhẹ giữa các đỉnh không nối trực tiếp nếu quá gần (< 0.72 * BOND_LEN)
      const minSep = BOND_LEN * 0.72
      for (let i = 0; i < compIds.length; i++) {
        const a = atomMap.get(compIds[i])!
        for (let j = i + 1; j < compIds.length; j++) {
          const c = atomMap.get(compIds[j])!
          if ((adj.get(a.id) ?? []).includes(c.id)) continue
          const dx = c.x - a.x
          const dy = c.y - a.y
          const d = Math.hypot(dx, dy) || 0.1
          if (d < minSep) {
            const push = ((minSep - d) / d) * 0.25
            fx.set(a.id, fx.get(a.id)! - dx * push)
            fy.set(a.id, fy.get(a.id)! - dy * push)
            fx.set(c.id, fx.get(c.id)! + dx * push)
            fy.set(c.id, fy.get(c.id)! + dy * push)
          }
        }
      }

      for (const id of compIds) {
        const a = atomMap.get(id)!
        a.x += fx.get(id)!
        a.y += fy.get(id)!
      }
    }

    // Dịch lại về đúng tâm khối lượng cũ
    const newCx = compIds.reduce((s, id) => s + atomMap.get(id)!.x, 0) / compIds.length
    const newCy = compIds.reduce((s, id) => s + atomMap.get(id)!.y, 0) / compIds.length
    for (const id of compIds) {
      const a = atomMap.get(id)!
      a.x = Math.round(a.x + (oldCx - newCx))
      a.y = Math.round(a.y + (oldCy - newCy))
    }
  }

  let next: OrgGraph = { ...graph, atoms }
  for (const b of activeBonds) {
    if (b.type === 'triple') next = straightenTripleBond(next, b.id)
  }
  return next
}

/* ============================================================================
 * 4. BUNG NHÓM CHỨC VIẾT TẮT (EXPAND ABBREVIATIONS — ReShiki `abbreviations.rs`)
 * ========================================================================== */

const ABBREV_SMILES: Record<string, string> = {
  COOH: 'C(=O)O',
  HOOC: 'C(=O)O',
  CHO: 'C=O',
  OHC: 'C=O',
  COOCH3: 'C(=O)OC',
  COOMe: 'C(=O)OC',
  COOC2H5: 'C(=O)OCC',
  COOEt: 'C(=O)OCC',
  NO2: 'N(=O)O',
  O2N: 'N(=O)O',
  CN: 'C#N',
  NC: 'C#N',
  CF3: 'C(F)(F)F',
  F3C: 'C(F)(F)F',
  OCH3: 'OC',
  OMe: 'OC',
  H3CO: 'OC',
  OEt: 'OCC',
  OC2H5: 'OCC',
  C2H5: 'CC',
  Et: 'CC',
  iPr: 'C(C)C',
  tBu: 'C(C)(C)C',
  Ph: 'c1ccccc1',
  Ac: 'C(=O)C',
  COCH3: 'C(=O)C',
  CONH2: 'C(=O)N',
  SO3H: 'S(=O)(=O)O',
  CH2OH: 'CO',
  HOCH2: 'CO',
  OTs: 'OS(=O)(=O)c1ccc(C)cc1',
  Ts: 'S(=O)(=O)c1ccc(C)cc1',
  Boc: 'C(=O)OC(C)(C)C',
}

function normalizeAbbrevKey(label: string): string {
  const subMap: Record<string, string> = {
    '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4',
    '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9',
  }
  return label.trim().replace(/[₀-₉]/g, (ch) => subMap[ch] ?? ch)
}

export function canExpandAbbreviation(label: string): boolean {
  return normalizeAbbrevKey(label) in ABBREV_SMILES
}

/** Bung 1 đỉnh viết tắt (vd `COOH`, `Ph`, `tBu`, `NO₂`, `Boc`...) thành các nguyên tử & liên kết thật. */
export function expandAbbreviation(graph: OrgGraph, atomId: string): OrgGraph | null {
  const atom = graph.atoms.find((a) => a.id === atomId)
  if (!atom) return null
  const smi = ABBREV_SMILES[normalizeAbbrevKey(atom.label)]
  if (!smi) return null

  const sub = parseSmilesToGraph(smi, atom.x, atom.y)
  if (!sub || sub.atoms.length === 0) return null

  // Căn chỉnh đỉnh gốc sub.atoms[0] trùng khớp atomId, xoay hướng ra ngoài liên kết cũ
  const anchor = sub.atoms[0]
  const outAng = nextBondAngle(graph, atom)
  const subDx = sub.atoms.length > 1 ? sub.atoms[1].x - anchor.x : 1
  const subDy = sub.atoms.length > 1 ? sub.atoms[1].y - anchor.y : 0
  const subAng = Math.atan2(subDy, subDx)
  const rot = outAng - subAng
  const cos = Math.cos(rot)
  const sin = Math.sin(rot)

  const idMap = new Map<string, string>()
  idMap.set(anchor.id, atomId)

  const nextAtoms = graph.atoms.map((a) =>
    a.id === atomId ? { ...a, label: anchor.label } : { ...a },
  )
  for (let i = 1; i < sub.atoms.length; i++) {
    const sa = sub.atoms[i]
    const rx = sa.x - anchor.x
    const ry = sa.y - anchor.y
    const nid = uid()
    idMap.set(sa.id, nid)
    nextAtoms.push({
      ...sa,
      id: nid,
      x: Math.round(atom.x + rx * cos - ry * sin),
      y: Math.round(atom.y + rx * sin + ry * cos),
    })
  }

  let next: OrgGraph = { ...graph, atoms: nextAtoms, bonds: [...graph.bonds] }
  for (const sb of sub.bonds) {
    const f = idMap.get(sb.from)
    const t = idMap.get(sb.to)
    if (f && t) next = addOrUpdateBond(next, f, t, sb.type)
  }
  return next
}

export function expandAllAbbreviations(graph: OrgGraph): OrgGraph {
  let cur = graph
  for (const a of graph.atoms) {
    if (canExpandAbbreviation(a.label)) {
      const next = expandAbbreviation(cur, a.id)
      if (next) cur = next
    }
  }
  return cur
}

/* ============================================================================
 * 5. KÉO CẮT MẢNH PHỔ KHỐI MS SCISSORS (ReShiki `canvas/ms_scissors.rs`)
 * ========================================================================== */

export interface MsFragmentBadge {
  id: string
  x: number
  y: number
  formulaUnicode: string
  exactMass: number
  color: string
}

const MS_COLORS = ['#1d4ed8', '#b45309', '#047857', '#7c3aed']

/**
 * Cắt tạm thời các liên kết đi qua đoạn thẳng `(x1,y1)-(x2,y2)` (không làm thay đổi graph gốc)
 * và trả về công thức + exact mass (`m/z`) của từng mảnh thu được.
 */
export function sliceBondFragments(
  graph: OrgGraph,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): { cutBondIds: string[]; fragments: MsFragmentBadge[] } | null {
  const atomMap = new Map(graph.atoms.map((a) => [a.id, a]))
  const side = (ax: number, ay: number, bx: number, by: number, px: number, py: number) =>
    (bx - ax) * (py - ay) - (by - ay) * (px - ax)

  const cutBondIds: string[] = []
  for (const b of graph.bonds) {
    const a = atomMap.get(b.from)
    const c = atomMap.get(b.to)
    if (!a || !c) continue
    const s1 = side(x1, y1, x2, y2, a.x, a.y)
    const s2 = side(x1, y1, x2, y2, c.x, c.y)
    const s3 = side(a.x, a.y, c.x, c.y, x1, y1)
    const s4 = side(a.x, a.y, c.x, c.y, x2, y2)
    if (s1 * s2 < 0 && s3 * s4 < 0) {
      cutBondIds.push(b.id)
    }
  }
  if (cutBondIds.length === 0) return null

  const cutSet = new Set(cutBondIds)
  const remainBonds = graph.bonds.filter((b) => !cutSet.has(b.id))

  // Tìm các thành phần liên thông có chứa ít nhất 1 đầu mút của liên kết bị cắt
  const touchedAtoms = new Set<string>()
  for (const b of graph.bonds) {
    if (cutSet.has(b.id)) {
      touchedAtoms.add(b.from)
      touchedAtoms.add(b.to)
    }
  }

  const adj = new Map<string, string[]>()
  for (const a of graph.atoms) adj.set(a.id, [])
  for (const b of remainBonds) {
    adj.get(b.from)?.push(b.to)
    adj.get(b.to)?.push(b.from)
  }

  const visited = new Set<string>()
  const fragments: MsFragmentBadge[] = []
  for (const startId of touchedAtoms) {
    if (visited.has(startId)) continue
    const compIds = new Set<string>()
    const q = [startId]
    visited.add(startId)
    while (q.length > 0) {
      const cur = q.shift()!
      compIds.add(cur)
      for (const nb of adj.get(cur) ?? []) {
        if (!visited.has(nb)) {
          visited.add(nb)
          q.push(nb)
        }
      }
    }

    // Đếm số liên kết bị đứt tại các đỉnh khung carbon (label rỗng hoặc 1 nguyên tố) -> trừ H ẩn bị cộng dư
    let cutImplicitH = 0
    for (const b of graph.bonds) {
      if (!cutSet.has(b.id)) continue
      const inA = compIds.has(b.from)
      const inB = compIds.has(b.to)
      if (inA !== inB) {
        const endAtom = atomMap.get(inA ? b.from : b.to)
        const lbl = endAtom?.label.trim() ?? ''
        if (!lbl || /^[A-Z][a-z]?$/.test(lbl)) cutImplicitH += bondOrderNum(b.type)
      }
    }

    const subGraph: OrgGraph = {
      atoms: graph.atoms.filter((a) => compIds.has(a.id)),
      bonds: remainBonds.filter((b) => compIds.has(b.from) && compIds.has(b.to)),
    }
    const info = analyzeFormula(subGraph)
    const props = computeMolProperties(subGraph)
    if (!info || !props) continue

    // Điều chỉnh giảm H ẩn cho vị trí liên kết bị cắt (radical cation [F]+)
    const adjustedMass = Math.max(1, props.exactMass - cutImplicitH * EXACT_MASS.H)
    const cx = subGraph.atoms.reduce((s, a) => s + a.x, 0) / subGraph.atoms.length
    const cy = Math.min(...subGraph.atoms.map((a) => a.y)) - 18

    fragments.push({
      id: `ms-${fragments.length}`,
      x: Math.round(cx),
      y: Math.round(cy),
      formulaUnicode: info.formulaUnicode,
      exactMass: adjustedMass,
      color: MS_COLORS[fragments.length % MS_COLORS.length],
    })
  }

  return { cutBondIds, fragments }
}

/* ============================================================================
 * 6. XUẤT & NHẬP MDL MOLFILE V2000 (ReShiki `clipboard.rs`)
 * ========================================================================== */

/** Xuất `OrgGraph` sang chuẩn MDL Molfile V2000 (tương thích ChemDraw, PubChem, RDKit). */
export function graphToMolfile(graph: OrgGraph, title = 'ChemTeacher'): string {
  const atoms = graph.atoms
  const bonds = graph.bonds.filter((b) => b.type !== 'hbond' && b.type !== 'partial')
  const idIndex = new Map(atoms.map((a, i) => [a.id, i + 1]))

  // Chuyển từ pixel (BOND_LEN=36) sang Angstrom (1.5 Å) và lật trục Y
  const scale = 1.5 / BOND_LEN
  const cx = atoms.length ? atoms.reduce((s, a) => s + a.x, 0) / atoms.length : 0
  const cy = atoms.length ? atoms.reduce((s, a) => s + a.y, 0) / atoms.length : 0

  const lines: string[] = [
    title,
    '  ChemTeacher2D',
    '',
    `${String(atoms.length).padStart(3)}${String(bonds.length).padStart(3)}  0  0  0  0  0  0  0  0999 V2000`,
  ]

  const chgEntries: [number, number][] = []
  atoms.forEach((a, idx) => {
    const x = ((a.x - cx) * scale).toFixed(4).padStart(10)
    const y = (-(a.y - cy) * scale).toFixed(4).padStart(10)
    const z = '    0.0000'
    const sym = primarySymbol(a.label).padEnd(3)
    lines.push(`${x}${y}${z} ${sym} 0  0  0  0  0  0  0  0  0  0  0  0`)
    if (a.charge) chgEntries.push([idx + 1, a.charge])
  })

  for (const b of bonds) {
    const i1 = idIndex.get(b.from)
    const i2 = idIndex.get(b.to)
    if (!i1 || !i2) continue
    const bType = b.type === 'double' ? 2 : b.type === 'triple' ? 3 : 1
    const stereo = b.type === 'wedge' ? 1 : b.type === 'dash' ? 6 : 0
    lines.push(
      `${String(i1).padStart(3)}${String(i2).padStart(3)}${String(bType).padStart(3)}${String(stereo).padStart(3)}  0  0  0`,
    )
  }

  if (chgEntries.length > 0) {
    const parts = chgEntries.map(([i, c]) => `${String(i).padStart(4)}${String(c).padStart(4)}`).join('')
    lines.push(`M  CHG${String(chgEntries.length).padStart(3)}${parts}`)
  }
  lines.push('M  END')
  return lines.join('\n')
}

/** Đọc chuỗi MDL Molfile V2000 thành `OrgGraph` đặt quanh `(cx, cy)`. */
export function parseMolfileToGraph(mol: string, cx: number, cy: number): OrgGraph | null {
  const lines = mol.replace(/\r\n/g, '\n').split('\n')
  const countIdx = lines.findIndex((l) => l.includes('V2000'))
  if (countIdx < 0) return null

  const countLine = lines[countIdx]
  const nAtoms = parseInt(countLine.slice(0, 3).trim(), 10)
  const nBonds = parseInt(countLine.slice(3, 6).trim(), 10)
  if (!Number.isFinite(nAtoms) || nAtoms <= 0 || nAtoms > 300) return null

  const rawAtoms: { x: number; y: number; sym: string }[] = []
  for (let i = 0; i < nAtoms; i++) {
    const line = lines[countIdx + 1 + i]
    if (!line) return null
    const x = parseFloat(line.slice(0, 10).trim())
    const y = parseFloat(line.slice(10, 20).trim())
    const sym = line.slice(31, 34).trim() || 'C'
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null
    rawAtoms.push({ x, y, sym })
  }

  const rawBonds: { from: number; to: number; type: BondType }[] = []
  for (let i = 0; i < nBonds; i++) {
    const line = lines[countIdx + 1 + nAtoms + i]
    if (!line) break
    const a1 = parseInt(line.slice(0, 3).trim(), 10) - 1
    const a2 = parseInt(line.slice(3, 6).trim(), 10) - 1
    const order = parseInt(line.slice(6, 9).trim(), 10)
    const stereo = parseInt(line.slice(9, 12).trim(), 10) || 0
    if (a1 < 0 || a2 < 0 || a1 >= nAtoms || a2 >= nAtoms) continue
    let type: BondType = 'single'
    if (order === 2) type = 'double'
    else if (order === 3) type = 'triple'
    else if (stereo === 1) type = 'wedge'
    else if (stereo === 6) type = 'dash'
    rawBonds.push({ from: a1, to: a2, type })
  }

  // Tính hệ số scale để chiều dài liên kết trung bình khớp đúng BOND_LEN (36px)
  let sumLen = 0
  let lenCnt = 0
  for (const b of rawBonds) {
    const d = Math.hypot(rawAtoms[b.to].x - rawAtoms[b.from].x, rawAtoms[b.to].y - rawAtoms[b.from].y)
    if (d > 0.05) {
      sumLen += d
      lenCnt++
    }
  }
  const scale = lenCnt > 0 ? BOND_LEN / (sumLen / lenCnt) : BOND_LEN / 1.5
  const avgX = rawAtoms.reduce((s, a) => s + a.x, 0) / rawAtoms.length
  const avgY = rawAtoms.reduce((s, a) => s + a.y, 0) / rawAtoms.length

  const atoms: OrgAtom[] = rawAtoms.map((a) => ({
    id: uid(),
    x: Math.round(cx + (a.x - avgX) * scale),
    y: Math.round(cy - (a.y - avgY) * scale),
    label: a.sym === 'C' ? '' : a.sym,
  }))

  // Đọc thêm dòng M  CHG nếu có
  for (let i = countIdx + 1 + nAtoms + nBonds; i < lines.length; i++) {
    const l = lines[i]
    if (l.startsWith('M  CHG')) {
      const nums = l.slice(6).trim().split(/\s+/).map(Number)
      const pairs = nums[0] || 0
      for (let k = 0; k < pairs; k++) {
        const idx = nums[1 + k * 2] - 1
        const chg = nums[2 + k * 2]
        if (atoms[idx] && Number.isFinite(chg)) atoms[idx].charge = chg
      }
    }
    if (l.startsWith('M  END')) break
  }

  const bonds: OrgBond[] = rawBonds.map((b) => ({
    id: uid(),
    from: atoms[b.from].id,
    to: atoms[b.to].id,
    type: b.type,
  }))

  return { atoms, bonds }
}

/* ============================================================================
 * 7. ĐÁNH SỐ HỢP CHẤT TỰ ĐỘNG (1, 2, 3...) DƯỚI MỖI PHÂN TỬ
 * ========================================================================== */

export interface CompoundNumberLabel {
  num: number
  x: number
  y: number
}

/** Tự động đánh số 1, 2, 3... theo thứ tự từ trái sang phải bên dưới mỗi thành phần liên thông. */
export function computeCompoundNumbers(graph: OrgGraph): CompoundNumberLabel[] {
  if (graph.atoms.length === 0) return []
  const adj = new Map<string, string[]>()
  for (const a of graph.atoms) adj.set(a.id, [])
  for (const b of graph.bonds) {
    adj.get(b.from)?.push(b.to)
    adj.get(b.to)?.push(b.from)
  }

  const atomMap = new Map(graph.atoms.map((a) => [a.id, a]))
  const visited = new Set<string>()
  const comps: { cx: number; maxY: number }[] = []

  for (const a of graph.atoms) {
    if (visited.has(a.id)) continue
    const ids: string[] = []
    const q = [a.id]
    visited.add(a.id)
    while (q.length > 0) {
      const cur = q.shift()!
      ids.push(cur)
      for (const nb of adj.get(cur) ?? []) {
        if (!visited.has(nb)) {
          visited.add(nb)
          q.push(nb)
        }
      }
    }
    const xs = ids.map((id) => atomMap.get(id)!.x)
    const ys = ids.map((id) => atomMap.get(id)!.y)
    comps.push({
      cx: (Math.min(...xs) + Math.max(...xs)) / 2,
      maxY: Math.max(...ys),
    })
  }

  comps.sort((a, b) => a.cx - b.cx)
  return comps.map((c, idx) => ({
    num: idx + 1,
    x: Math.round(c.cx),
    y: Math.round(c.maxY + 26),
  }))
}

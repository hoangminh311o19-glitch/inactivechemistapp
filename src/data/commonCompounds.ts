import { BOND_LEN, dist, type BondType, type OrgAtom, type OrgBond, type OrgGraph } from '../components/widgets/organicGraph'
import { parseSmilesToGraph } from '../components/widgets/smilesParser'
import {
  COMPOUND_CATEGORIES,
  EXTENDED_SMILES_COMPOUNDS,
  type CompoundCategory,
} from './extendedCompounds'

export { COMPOUND_CATEGORIES, type CompoundCategory }

export interface CompoundEntry {
  id: string
  /** Tên thông thường (tiếng Việt / tiếng Anh) */
  commonName: string
  /** Tên danh pháp IUPAC */
  iupac: string
  /** Từ khóa tìm kiếm bổ sung (không dấu / biệt danh) */
  aliases?: string[]
  /** Công thức phân tử hệ Hill (ASCII, vd: C6H6) */
  formula: string
  /** Phân tử khối (g/mol) */
  mw: number
  /** Nhóm chức chính để lọc nhanh */
  category?: Exclude<CompoundCategory, 'all'>
  /** Sinh đồ thị 2D căn giữa tại (cx, cy) */
  buildGraph: (cx: number, cy: number) => OrgGraph
}

const rad = (deg: number) => (deg * Math.PI) / 180

/** Bộ dựng đồ thị hữu cơ 2D gọn nhẹ, đảm bảo chuẩn hình học và căn giữa canvas. */
class MolBuilder {
  atoms: OrgAtom[] = []
  bonds: OrgBond[] = []
  private seq = 0

  private nextId() {
    return `m${++this.seq}_${Math.random().toString(36).slice(2, 6)}`
  }

  atom(x: number, y: number, label = ''): number {
    this.atoms.push({ id: this.nextId(), x, y, label })
    return this.atoms.length - 1
  }

  setLabel(idx: number, label: string): this {
    this.atoms[idx].label = label
    return this
  }

  bond(i: number, j: number, type: BondType = 'single'): this {
    const a = this.atoms[i].id
    const b = this.atoms[j].id
    const existing = this.bonds.find((x) => (x.from === a && x.to === b) || (x.from === b && x.to === a))
    if (existing) existing.type = type
    else this.bonds.push({ id: this.nextId(), from: a, to: b, type })
    return this
  }

  /** Nối một nguyên tử mới từ đỉnh `from` theo góc `deg` (0°=phải, -90°=lên, 90°=xuống). */
  ext(from: number, deg: number, label = '', type: BondType = 'single', len = BOND_LEN): number {
    const p = this.atoms[from]
    const nx = p.x + Math.cos(rad(deg)) * len
    const ny = p.y + Math.sin(rad(deg)) * len
    const idx = this.atom(nx, ny, label)
    this.bond(from, idx, type)
    return idx
  }

  /** Dựng mạch zigzag từ danh sách nhãn (rỗng = C ẩn). Trả về mảng chỉ số đỉnh. */
  zigzag(labels: string[], bondTypes?: Record<number, BondType>, startUp = true, len = BOND_LEN): number[] {
    const ids: number[] = []
    let x = 0
    let y = 0
    for (let i = 0; i < labels.length; i++) {
      if (i > 0) {
        const deg = (i % 2 === 1) === startUp ? -30 : 30
        x += Math.cos(rad(deg)) * len
        y += Math.sin(rad(deg)) * len
      }
      ids.push(this.atom(x, y, labels[i]))
      if (i > 0) this.bond(ids[i - 1], ids[i], bondTypes?.[i - 1] ?? 'single')
    }
    return ids
  }

  /** Dựng vòng đa giác đều n cạnh; tự ghép đỉnh trùng (<12px). */
  ring(sides: number, cx = 0, cy = 0, aromatic = false, startDeg = -90, len = BOND_LEN): number[] {
    const r = len / (2 * Math.sin(Math.PI / sides))
    const ids: number[] = []
    for (let i = 0; i < sides; i++) {
      const ang = rad(startDeg + (i * 360) / sides)
      const x = cx + Math.cos(ang) * r
      const y = cy + Math.sin(ang) * r
      const hitIdx = this.atoms.findIndex((a) => dist(a.x, a.y, x, y) < 10)
      if (hitIdx >= 0) ids.push(hitIdx)
      else ids.push(this.atom(x, y, ''))
    }
    for (let i = 0; i < sides; i++) {
      const type: BondType = aromatic && i % 2 === 0 ? 'double' : 'single'
      this.bond(ids[i], ids[(i + 1) % sides], type)
    }
    return ids
  }

  /** Căn giữa đồ thị vào (cx, cy), tự thu nhỏ nhẹ nếu quá rộng (vd axit béo mạch dài). */
  build(cx: number, cy: number): OrgGraph {
    if (this.atoms.length === 0) return { atoms: [], bonds: [] }
    let minX = Infinity
    let maxX = -Infinity
    let minY = Infinity
    let maxY = -Infinity
    for (const a of this.atoms) {
      minX = Math.min(minX, a.x)
      maxX = Math.max(maxX, a.x)
      minY = Math.min(minY, a.y)
      maxY = Math.max(maxY, a.y)
    }
    const w = maxX - minX || 1
    const h = maxY - minY || 1
    const scale = Math.min(1, 640 / w, 320 / h)
    const midX = (minX + maxX) / 2
    const midY = (minY + maxY) / 2
    return {
      atoms: this.atoms.map((a) => ({
        ...a,
        x: Math.round(cx + (a.x - midX) * scale),
        y: Math.round(cy + (a.y - midY) * scale),
      })),
      bonds: this.bonds,
    }
  }
}

const make = (fn: (b: MolBuilder) => void) => (cx: number, cy: number) => {
  const b = new MolBuilder()
  fn(b)
  return b.build(cx, cy)
}

/** Dựng nhanh axit béo mạch thẳng C(n)H(2n)O2 (hoặc có nối đôi ở vị trí cis). */
const fattyAcid = (carbons: number, doubleAt?: number[]) =>
  make((b) => {
    const labels = Array.from({ length: carbons }, (_, i) => (i === 0 ? 'CH₃' : ''))
    const bonds: Record<number, BondType> = {}
    if (doubleAt) {
      for (const pos of doubleAt) bonds[pos] = 'double'
    }
    const ids = b.zigzag(labels, bonds, true, BOND_LEN)
    const last = ids[ids.length - 1]
    const lastUp = (ids.length - 1) % 2 === 1
    b.ext(last, lastUp ? -90 : 90, 'O', 'double', BOND_LEN)
    b.ext(last, lastUp ? 30 : -30, 'OH', 'single', BOND_LEN)
  })

export const COMMON_COMPOUNDS: CompoundEntry[] = [
  /* ==================== 1. HIĐROCACBON (THPT) ==================== */
  {
    id: 'methane',
    commonName: 'Methane',
    iupac: 'Methane',
    formula: 'CH4',
    mw: 16.04,
    buildGraph: make((b) => {
      b.atom(0, 0, 'CH₄')
    }),
  },
  {
    id: 'ethane',
    commonName: 'Ethane',
    iupac: 'Ethane',
    formula: 'C2H6',
    mw: 30.07,
    buildGraph: make((b) => {
      const a = b.atom(0, 0, 'CH₃')
      b.ext(a, 0, 'CH₃')
    }),
  },
  {
    id: 'propane',
    commonName: 'Propane',
    iupac: 'Propane',
    formula: 'C3H8',
    mw: 44.1,
    buildGraph: make((b) => {
      b.zigzag(['CH₃', '', 'CH₃'])
    }),
  },
  {
    id: 'butane',
    commonName: 'Butane',
    iupac: 'Butane',
    formula: 'C4H10',
    mw: 58.12,
    buildGraph: make((b) => {
      b.zigzag(['', '', '', ''])
    }),
  },
  {
    id: 'isobutane',
    commonName: 'Isobutane',
    iupac: '2-Methylpropane',
    formula: 'C4H10',
    mw: 58.12,
    buildGraph: make((b) => {
      const c = b.atom(0, 0, '')
      b.ext(c, -90, 'CH₃')
      b.ext(c, 30, 'CH₃')
      b.ext(c, 150, 'CH₃')
    }),
  },
  {
    id: 'pentane',
    commonName: 'Pentane',
    iupac: 'Pentane',
    formula: 'C5H12',
    mw: 72.15,
    buildGraph: make((b) => {
      b.zigzag(['', '', '', '', ''])
    }),
  },
  {
    id: 'hexane',
    commonName: 'Hexane',
    iupac: 'Hexane',
    formula: 'C6H14',
    mw: 86.18,
    buildGraph: make((b) => {
      b.zigzag(['', '', '', '', '', ''])
    }),
  },
  {
    id: 'ethylene',
    commonName: 'Ethylene',
    iupac: 'Ethene',
    formula: 'C2H4',
    mw: 28.05,
    buildGraph: make((b) => {
      const a = b.atom(0, 0, 'CH₂')
      b.ext(a, 0, 'CH₂', 'double')
    }),
  },
  {
    id: 'propene',
    commonName: 'Propene (Propylene)',
    iupac: 'Propene',
    formula: 'C3H6',
    mw: 42.08,
    buildGraph: make((b) => {
      b.zigzag(['CH₃', '', 'CH₂'], { 1: 'double' })
    }),
  },
  {
    id: 'butadiene',
    commonName: 'Buta-1,3-diene',
    iupac: 'Buta-1,3-diene',
    formula: 'C4H6',
    mw: 54.09,
    buildGraph: make((b) => {
      b.zigzag(['', '', '', ''], { 0: 'double', 2: 'double' })
    }),
  },
  {
    id: 'isoprene',
    commonName: 'Isoprene',
    iupac: '2-Methylbuta-1,3-diene',
    formula: 'C5H8',
    mw: 68.12,
    buildGraph: make((b) => {
      const ids = b.zigzag(['', '', '', ''], { 0: 'double', 2: 'double' })
      b.ext(ids[1], -90, '')
    }),
  },
  {
    id: 'acetylene',
    commonName: 'Acetylene',
    iupac: 'Ethyne',
    formula: 'C2H2',
    mw: 26.04,
    buildGraph: make((b) => {
      const a = b.atom(0, 0, 'CH')
      b.ext(a, 0, 'CH', 'triple')
    }),
  },
  {
    id: 'cyclopropane',
    commonName: 'Cyclopropane',
    iupac: 'Cyclopropane',
    formula: 'C3H6',
    mw: 42.08,
    buildGraph: make((b) => {
      b.ring(3)
    }),
  },
  {
    id: 'cyclopentane',
    commonName: 'Cyclopentane',
    iupac: 'Cyclopentane',
    formula: 'C5H10',
    mw: 70.13,
    buildGraph: make((b) => {
      b.ring(5)
    }),
  },
  {
    id: 'cyclohexane',
    commonName: 'Cyclohexane',
    iupac: 'Cyclohexane',
    formula: 'C6H12',
    mw: 84.16,
    buildGraph: make((b) => {
      b.ring(6)
    }),
  },
  {
    id: 'cyclohexene',
    commonName: 'Cyclohexene',
    iupac: 'Cyclohexene',
    formula: 'C6H10',
    mw: 82.14,
    buildGraph: make((b) => {
      const r = b.ring(6)
      b.bond(r[0], r[1], 'double')
    }),
  },
  {
    id: 'benzene',
    commonName: 'Benzene',
    iupac: 'Benzene',
    formula: 'C6H6',
    mw: 78.11,
    buildGraph: make((b) => {
      b.ring(6, 0, 0, true)
    }),
  },
  {
    id: 'toluene',
    commonName: 'Toluene',
    iupac: 'Methylbenzene',
    formula: 'C7H8',
    mw: 92.14,
    buildGraph: make((b) => {
      const r = b.ring(6, 0, 0, true)
      b.ext(r[0], -90, 'CH₃')
    }),
  },
  {
    id: 'p-xylene',
    commonName: 'p-Xylene',
    iupac: '1,4-Dimethylbenzene',
    formula: 'C8H10',
    mw: 106.17,
    buildGraph: make((b) => {
      const r = b.ring(6, 0, 0, true)
      b.ext(r[0], -90, 'CH₃')
      b.ext(r[3], 90, 'CH₃')
    }),
  },
  {
    id: 'styrene',
    commonName: 'Styrene',
    iupac: 'Ethenylbenzene',
    formula: 'C8H8',
    mw: 104.15,
    buildGraph: make((b) => {
      const r = b.ring(6, 0, 0, true)
      const c1 = b.ext(r[1], -30, '')
      b.ext(c1, 30, 'CH₂', 'double')
    }),
  },
  {
    id: 'cumene',
    commonName: 'Cumene',
    iupac: 'Isopropylbenzene',
    formula: 'C9H12',
    mw: 120.19,
    buildGraph: make((b) => {
      const r = b.ring(6, 0, 0, true)
      const c = b.ext(r[0], -90, '')
      b.ext(c, -150, 'CH₃')
      b.ext(c, -30, 'CH₃')
    }),
  },
  {
    id: 'naphthalene',
    commonName: 'Naphthalene',
    iupac: 'Naphthalene',
    formula: 'C10H8',
    mw: 128.17,
    buildGraph: make((b) => {
      const dx = BOND_LEN * Math.sqrt(3)
      b.ring(6, 0, 0, true)
      const r2 = b.ring(6, dx, 0, false)
      b.bond(r2[0], r2[1], 'double')
      b.bond(r2[2], r2[3], 'double')
    }),
  },

  /* ==================== 2. DẪN XUẤT HALOGEN & ANCOL & PHENOL ==================== */
  {
    id: 'chloroform',
    commonName: 'Chloroform',
    iupac: 'Trichloromethane',
    formula: 'CHCl3',
    mw: 119.38,
    buildGraph: make((b) => {
      const c = b.atom(0, 0, '')
      b.ext(c, -90, 'Cl')
      b.ext(c, 30, 'Cl')
      b.ext(c, 150, 'Cl')
    }),
  },
  {
    id: 'vinyl-chloride',
    commonName: 'Vinyl chloride',
    iupac: 'Chloroethene',
    formula: 'C2H3Cl',
    mw: 62.5,
    buildGraph: make((b) => {
      b.zigzag(['CH₂', '', 'Cl'], { 0: 'double' })
    }),
  },
  {
    id: 'methanol',
    commonName: 'Methanol',
    iupac: 'Methanol',
    aliases: ['ancol metylic', 'con cong nghiep'],
    formula: 'CH4O',
    mw: 32.04,
    buildGraph: make((b) => {
      const c = b.atom(0, 0, 'CH₃')
      b.ext(c, 0, 'OH')
    }),
  },
  {
    id: 'ethanol',
    commonName: 'Ethanol',
    iupac: 'Ethanol',
    aliases: ['ancol etylic', 'ruou etylic'],
    formula: 'C2H6O',
    mw: 46.07,
    buildGraph: make((b) => {
      b.zigzag(['CH₃', '', 'OH'])
    }),
  },
  {
    id: 'propan-1-ol',
    commonName: 'Propan-1-ol',
    iupac: 'Propan-1-ol',
    formula: 'C3H8O',
    mw: 60.1,
    buildGraph: make((b) => {
      b.zigzag(['CH₃', '', '', 'OH'])
    }),
  },
  {
    id: 'isopropanol',
    commonName: 'Isopropyl alcohol (Propan-2-ol)',
    iupac: 'Propan-2-ol',
    formula: 'C3H8O',
    mw: 60.1,
    buildGraph: make((b) => {
      const ids = b.zigzag(['CH₃', '', 'CH₃'])
      b.ext(ids[1], -90, 'OH')
    }),
  },
  {
    id: 'ethylene-glycol',
    commonName: 'Ethylene glycol',
    iupac: 'Ethane-1,2-diol',
    formula: 'C2H6O2',
    mw: 62.07,
    buildGraph: make((b) => {
      b.zigzag(['HO', '', '', 'OH'])
    }),
  },
  {
    id: 'glycerol',
    commonName: 'Glycerol',
    iupac: 'Propane-1,2,3-triol',
    aliases: ['glixerin', 'glycerin'],
    formula: 'C3H8O3',
    mw: 92.09,
    buildGraph: make((b) => {
      const ids = b.zigzag(['HO', '', '', '', 'OH'])
      b.ext(ids[2], 90, 'OH')
    }),
  },
  {
    id: 'benzyl-alcohol',
    commonName: 'Benzyl alcohol',
    iupac: 'Phenylmethanol',
    formula: 'C7H8O',
    mw: 108.14,
    buildGraph: make((b) => {
      const r = b.ring(6, 0, 0, true)
      const c = b.ext(r[1], -30, '')
      b.ext(c, 30, 'OH')
    }),
  },
  {
    id: 'phenol',
    commonName: 'Phenol',
    iupac: 'Phenol',
    formula: 'C6H6O',
    mw: 94.11,
    buildGraph: make((b) => {
      const r = b.ring(6, 0, 0, true)
      b.ext(r[0], -90, 'OH')
    }),
  },
  {
    id: 'picric-acid',
    commonName: 'Picric acid',
    iupac: '2,4,6-Trinitrophenol',
    formula: 'C6H3N3O7',
    mw: 229.1,
    buildGraph: make((b) => {
      const r = b.ring(6, 0, 0, true)
      b.ext(r[0], -90, 'OH')
      b.ext(r[1], -30, 'NO₂')
      b.ext(r[3], 90, 'NO₂')
      b.ext(r[5], -150, 'NO₂')
    }),
  },
  {
    id: 'menthol',
    commonName: 'Menthol',
    iupac: '5-Methyl-2-(propan-2-yl)cyclohexan-1-ol',
    aliases: ['bac ha'],
    formula: 'C10H20O',
    mw: 156.27,
    buildGraph: make((b) => {
      const r = b.ring(6)
      b.ext(r[0], -90, 'CH₃')
      b.ext(r[2], 30, 'OH')
      const iso = b.ext(r[3], 90, '')
      b.ext(iso, 150, 'CH₃')
      b.ext(iso, 30, 'CH₃')
    }),
  },

  /* ==================== 3. ANĐEHIT - XETON - AXIT CACBOXYLIC - ESTE ==================== */
  {
    id: 'formaldehyde',
    commonName: 'Formaldehyde',
    iupac: 'Methanal',
    aliases: ['fomon', 'formalin'],
    formula: 'CH2O',
    mw: 30.03,
    buildGraph: make((b) => {
      const c = b.atom(0, 0, '')
      b.ext(c, -90, 'O', 'double')
      b.ext(c, 150, 'H')
      b.ext(c, 30, 'H')
    }),
  },
  {
    id: 'acetaldehyde',
    commonName: 'Acetaldehyde',
    iupac: 'Ethanal',
    formula: 'C2H4O',
    mw: 44.05,
    buildGraph: make((b) => {
      const c = b.atom(0, 0, '')
      b.ext(c, 150, 'CH₃')
      b.ext(c, -90, 'O', 'double')
      b.ext(c, 30, 'H')
    }),
  },
  {
    id: 'benzaldehyde',
    commonName: 'Benzaldehyde',
    iupac: 'Benzaldehyde',
    formula: 'C7H6O',
    mw: 106.12,
    buildGraph: make((b) => {
      const r = b.ring(6, 0, 0, true)
      b.ext(r[0], -90, 'CHO')
    }),
  },
  {
    id: 'acetone',
    commonName: 'Acetone',
    iupac: 'Propan-2-one',
    formula: 'C3H6O',
    mw: 58.08,
    buildGraph: make((b) => {
      const ids = b.zigzag(['CH₃', '', 'CH₃'])
      b.ext(ids[1], -90, 'O', 'double')
    }),
  },
  {
    id: 'formic-acid',
    commonName: 'Formic acid',
    iupac: 'Methanoic acid',
    formula: 'CH2O2',
    mw: 46.03,
    buildGraph: make((b) => {
      const c = b.atom(0, 0, '')
      b.ext(c, 150, 'H')
      b.ext(c, -90, 'O', 'double')
      b.ext(c, 30, 'OH')
    }),
  },
  {
    id: 'acetic-acid',
    commonName: 'Acetic acid',
    iupac: 'Ethanoic acid',
    aliases: ['giam an'],
    formula: 'C2H4O2',
    mw: 60.05,
    buildGraph: make((b) => {
      const c = b.atom(0, 0, '')
      b.ext(c, 150, 'CH₃')
      b.ext(c, -90, 'O', 'double')
      b.ext(c, 30, 'OH')
    }),
  },
  {
    id: 'propionic-acid',
    commonName: 'Propionic acid',
    iupac: 'Propanoic acid',
    formula: 'C3H6O2',
    mw: 74.08,
    buildGraph: make((b) => {
      const ids = b.zigzag(['CH₃', '', ''])
      b.ext(ids[2], -90, 'O', 'double')
      b.ext(ids[2], 30, 'OH')
    }),
  },
  {
    id: 'acrylic-acid',
    commonName: 'Acrylic acid',
    iupac: 'Prop-2-enoic acid',
    formula: 'C3H4O2',
    mw: 72.06,
    buildGraph: make((b) => {
      const ids = b.zigzag(['CH₂', '', ''], { 0: 'double' })
      b.ext(ids[2], -90, 'O', 'double')
      b.ext(ids[2], 30, 'OH')
    }),
  },
  {
    id: 'oxalic-acid',
    commonName: 'Oxalic acid',
    iupac: 'Ethanedioic acid',
    formula: 'C2H2O4',
    mw: 90.03,
    buildGraph: make((b) => {
      const c1 = b.atom(-BOND_LEN / 2, 0, '')
      const c2 = b.atom(BOND_LEN / 2, 0, '')
      b.bond(c1, c2, 'single')
      b.ext(c1, -120, 'O', 'double')
      b.ext(c1, 120, 'OH')
      b.ext(c2, -60, 'O', 'double')
      b.ext(c2, 60, 'OH')
    }),
  },
  {
    id: 'lactic-acid',
    commonName: 'Lactic acid',
    iupac: '2-Hydroxypropanoic acid',
    formula: 'C3H6O3',
    mw: 90.08,
    buildGraph: make((b) => {
      const ids = b.zigzag(['CH₃', '', ''])
      b.ext(ids[1], -90, 'OH')
      b.ext(ids[2], -30, 'O', 'double')
      b.ext(ids[2], 90, 'OH')
    }),
  },
  {
    id: 'citric-acid',
    commonName: 'Citric acid',
    iupac: '2-Hydroxypropane-1,2,3-tricarboxylic acid',
    aliases: ['axit chanh'],
    formula: 'C6H8O7',
    mw: 192.12,
    buildGraph: make((b) => {
      const ids = b.zigzag(['HOOC', '', '', '', 'COOH'])
      b.ext(ids[2], -90, 'OH')
      b.ext(ids[2], 90, 'COOH')
    }),
  },
  {
    id: 'benzoic-acid',
    commonName: 'Benzoic acid',
    iupac: 'Benzoic acid',
    formula: 'C7H6O2',
    mw: 122.12,
    buildGraph: make((b) => {
      const r = b.ring(6, 0, 0, true)
      b.ext(r[0], -90, 'COOH')
    }),
  },
  {
    id: 'salicylic-acid',
    commonName: 'Salicylic acid',
    iupac: '2-Hydroxybenzoic acid',
    formula: 'C7H6O3',
    mw: 138.12,
    buildGraph: make((b) => {
      const r = b.ring(6, 0, 0, true)
      b.ext(r[0], -90, 'COOH')
      b.ext(r[1], -30, 'OH')
    }),
  },
  {
    id: 'terephthalic-acid',
    commonName: 'Terephthalic acid',
    iupac: 'Benzene-1,4-dicarboxylic acid',
    formula: 'C8H6O4',
    mw: 166.13,
    buildGraph: make((b) => {
      const r = b.ring(6, 0, 0, true)
      b.ext(r[0], -90, 'COOH')
      b.ext(r[3], 90, 'COOH')
    }),
  },
  {
    id: 'ethyl-acetate',
    commonName: 'Ethyl acetate',
    iupac: 'Ethyl ethanoate',
    formula: 'C4H8O2',
    mw: 88.11,
    buildGraph: make((b) => {
      const ids = b.zigzag(['CH₃', '', 'O', '', 'CH₃'])
      b.ext(ids[1], -90, 'O', 'double')
    }),
  },
  {
    id: 'methyl-methacrylate',
    commonName: 'Methyl methacrylate',
    iupac: 'Methyl 2-methylprop-2-enoate',
    aliases: ['thuy tinh huu co', 'pmma'],
    formula: 'C5H8O2',
    mw: 100.12,
    buildGraph: make((b) => {
      const ids = b.zigzag(['CH₂', '', '', 'O', 'CH₃'], { 0: 'double' })
      b.ext(ids[1], -90, 'CH₃')
      b.ext(ids[2], 90, 'O', 'double')
    }),
  },
  {
    id: 'methyl-salicylate',
    commonName: 'Methyl salicylate',
    iupac: 'Methyl 2-hydroxybenzoate',
    aliases: ['dau gio'],
    formula: 'C8H8O3',
    mw: 152.15,
    buildGraph: make((b) => {
      const r = b.ring(6, 0, 0, true)
      const c = b.ext(r[0], -90, '')
      b.ext(c, -150, 'O', 'double')
      const o = b.ext(c, -30, 'O')
      b.ext(o, 30, 'CH₃')
      b.ext(r[1], -30, 'OH')
    }),
  },
  {
    id: 'palmitic-acid',
    commonName: 'Palmitic acid',
    iupac: 'Hexadecanoic acid',
    formula: 'C16H32O2',
    mw: 256.42,
    buildGraph: fattyAcid(16),
  },
  {
    id: 'stearic-acid',
    commonName: 'Stearic acid',
    iupac: 'Octadecanoic acid',
    formula: 'C18H36O2',
    mw: 284.48,
    buildGraph: fattyAcid(18),
  },
  {
    id: 'oleic-acid',
    commonName: 'Oleic acid',
    iupac: '(9Z)-Octadec-9-enoic acid',
    formula: 'C18H34O2',
    mw: 282.46,
    buildGraph: fattyAcid(18, [8]),
  },

  /* ==================== 4. CACBOHIĐRAT ==================== */
  {
    id: 'glucose',
    commonName: 'Glucose',
    iupac: '(2R,3S,4R,5R)-2,3,4,5,6-Pentahydroxyhexanal',
    aliases: ['gluco', 'duong nho'],
    formula: 'C6H12O6',
    mw: 180.16,
    buildGraph: make((b) => {
      // Dạng vòng pyranose (α-D-glucopyranose) gọn, dễ dạy
      const r = b.ring(6)
      b.setLabel(r[1], 'O')
      b.ext(r[0], -90, 'CH₂OH')
      b.ext(r[2], 30, 'OH')
      b.ext(r[3], 90, 'OH')
      b.ext(r[4], 150, 'OH')
      b.ext(r[5], -150, 'OH')
    }),
  },
  {
    id: 'fructose',
    commonName: 'Fructose',
    iupac: '(3S,4R,5R)-1,3,4,5,6-Pentahydroxyhexan-2-one',
    aliases: ['duong mat ong'],
    formula: 'C6H12O6',
    mw: 180.16,
    buildGraph: make((b) => {
      // Dạng vòng furanose (β-D-fructofuranose)
      const r = b.ring(5)
      b.setLabel(r[0], 'O')
      b.ext(r[1], -15, 'CH₂OH')
      b.ext(r[1], 35, 'OH')
      b.ext(r[2], 70, 'OH')
      b.ext(r[3], 125, 'OH')
      b.ext(r[4], -165, 'CH₂OH')
    }),
  },
  {
    id: 'sorbitol',
    commonName: 'Sorbitol',
    iupac: 'Hexane-1,2,3,4,5,6-hexol',
    formula: 'C6H14O6',
    mw: 182.17,
    buildGraph: make((b) => {
      const ids = b.zigzag(['HO', '', '', '', '', '', '', 'OH'], undefined, true, BOND_LEN)
      b.ext(ids[2], 90, 'OH', 'single', BOND_LEN)
      b.ext(ids[3], -90, 'OH', 'single', BOND_LEN)
      b.ext(ids[4], 90, 'OH', 'single', BOND_LEN)
      b.ext(ids[5], -90, 'OH', 'single', BOND_LEN)
    }),
  },

  /* ==================== 5. AMIN - AMINO AXIT - HỢP CHẤT NITƠ ==================== */
  {
    id: 'methylamine',
    commonName: 'Methylamine',
    iupac: 'Methanamine',
    formula: 'CH5N',
    mw: 31.06,
    buildGraph: make((b) => {
      const c = b.atom(0, 0, 'CH₃')
      b.ext(c, 0, 'NH₂')
    }),
  },
  {
    id: 'ethylamine',
    commonName: 'Ethylamine',
    iupac: 'Ethanamine',
    formula: 'C2H7N',
    mw: 45.08,
    buildGraph: make((b) => {
      b.zigzag(['CH₃', '', 'NH₂'])
    }),
  },
  {
    id: 'aniline',
    commonName: 'Aniline',
    iupac: 'Benzenamine',
    formula: 'C6H7N',
    mw: 93.13,
    buildGraph: make((b) => {
      const r = b.ring(6, 0, 0, true)
      b.ext(r[0], -90, 'NH₂')
    }),
  },
  {
    id: 'nitrobenzene',
    commonName: 'Nitrobenzene',
    iupac: 'Nitrobenzene',
    formula: 'C6H5NO2',
    mw: 123.11,
    buildGraph: make((b) => {
      const r = b.ring(6, 0, 0, true)
      b.ext(r[0], -90, 'NO₂')
    }),
  },
  {
    id: 'tnt',
    commonName: 'TNT (2,4,6-Trinitrotoluene)',
    iupac: '2-Methyl-1,3,5-trinitrobenzene',
    aliases: ['trinitrotoluen'],
    formula: 'C7H5N3O6',
    mw: 227.13,
    buildGraph: make((b) => {
      const r = b.ring(6, 0, 0, true)
      b.ext(r[0], -90, 'CH₃')
      b.ext(r[1], -30, 'NO₂')
      b.ext(r[3], 90, 'NO₂')
      b.ext(r[5], -150, 'NO₂')
    }),
  },
  {
    id: 'urea',
    commonName: 'Urea',
    iupac: 'Carbonyl diamide',
    aliases: ['phan dam ure'],
    formula: 'CH4N2O',
    mw: 60.06,
    buildGraph: make((b) => {
      const c = b.atom(0, 0, '')
      b.ext(c, -90, 'O', 'double')
      b.ext(c, 150, 'H₂N')
      b.ext(c, 30, 'NH₂')
    }),
  },
  {
    id: 'glycine',
    commonName: 'Glycine',
    iupac: '2-Aminoethanoic acid',
    aliases: ['gly'],
    formula: 'C2H5NO2',
    mw: 75.07,
    buildGraph: make((b) => {
      const ids = b.zigzag(['H₂N', '', ''])
      b.ext(ids[2], -30, 'O', 'double')
      b.ext(ids[2], 90, 'OH')
    }),
  },
  {
    id: 'alanine',
    commonName: 'Alanine',
    iupac: '2-Aminopropanoic acid',
    aliases: ['ala'],
    formula: 'C3H7NO2',
    mw: 89.09,
    buildGraph: make((b) => {
      const ids = b.zigzag(['CH₃', '', ''])
      b.ext(ids[1], -90, 'NH₂')
      b.ext(ids[2], -30, 'O', 'double')
      b.ext(ids[2], 90, 'OH')
    }),
  },
  {
    id: 'valine',
    commonName: 'Valine',
    iupac: '2-Amino-3-methylbutanoic acid',
    aliases: ['val'],
    formula: 'C5H11NO2',
    mw: 117.15,
    buildGraph: make((b) => {
      const ids = b.zigzag(['CH₃', '', '', ''])
      b.ext(ids[1], -90, 'CH₃')
      b.ext(ids[2], 90, 'NH₂')
      b.ext(ids[3], -90, 'O', 'double')
      b.ext(ids[3], 30, 'OH')
    }),
  },
  {
    id: 'glutamic-acid',
    commonName: 'Glutamic acid',
    iupac: '2-Aminopentanedioic acid',
    aliases: ['glu', 'bot ngot', 'mi chinh'],
    formula: 'C5H9NO4',
    mw: 147.13,
    buildGraph: make((b) => {
      const ids = b.zigzag(['HOOC', '', '', '', 'COOH'])
      b.ext(ids[3], -90, 'NH₂')
    }),
  },
  {
    id: 'lysine',
    commonName: 'Lysine',
    iupac: '2,6-Diaminohexanoic acid',
    aliases: ['lys'],
    formula: 'C6H14N2O2',
    mw: 146.19,
    buildGraph: make((b) => {
      const ids = b.zigzag(['H₂N', '', '', '', '', '', 'COOH'], undefined, true, BOND_LEN)
      b.ext(ids[5], -90, 'NH₂', 'single', BOND_LEN)
    }),
  },
  {
    id: 'phenylalanine',
    commonName: 'Phenylalanine',
    iupac: '2-Amino-3-phenylpropanoic acid',
    aliases: ['phe'],
    formula: 'C9H11NO2',
    mw: 165.19,
    buildGraph: make((b) => {
      const r = b.ring(6, 0, 0, true)
      const c1 = b.ext(r[1], -30, '')
      const c2 = b.ext(c1, 30, '')
      b.ext(c2, 90, 'NH₂')
      b.ext(c2, -30, 'COOH')
    }),
  },

  /* ==================== 6. DƯỢC PHẨM & HỢP CHẤT ĐỜI SỐNG NỔI BẬT ==================== */
  {
    id: 'aspirin',
    commonName: 'Aspirin (Acetylsalicylic acid)',
    iupac: '2-Acetoxybenzoic acid',
    aliases: ['thuoc giam dau'],
    formula: 'C9H8O4',
    mw: 180.16,
    buildGraph: make((b) => {
      const r = b.ring(6, 0, 0, true)
      b.ext(r[0], -90, 'COOH')
      const o = b.ext(r[1], -30, 'O')
      const c = b.ext(o, 30, '')
      b.ext(c, 90, 'O', 'double')
      b.ext(c, -30, 'CH₃')
    }),
  },
  {
    id: 'paracetamol',
    commonName: 'Paracetamol (Acetaminophen)',
    iupac: 'N-(4-Hydroxyphenyl)acetamide',
    aliases: ['panadol', 'ha sot', 'tylenol'],
    formula: 'C8H9NO2',
    mw: 151.16,
    buildGraph: make((b) => {
      const r = b.ring(6, 0, 0, true)
      b.ext(r[4], 150, 'OH')
      const n = b.ext(r[1], -30, 'NH')
      const c = b.ext(n, 30, '')
      b.ext(c, 90, 'O', 'double')
      b.ext(c, -30, 'CH₃')
    }),
  },
  {
    id: 'vitamin-c',
    commonName: 'Vitamin C (Ascorbic acid)',
    iupac: '(5R)-5-[(1S)-1,2-Dihydroxyethyl]-3,4-dihydroxyfuran-2(5H)-one',
    aliases: ['ascorbic acid', 'axit ascorbic'],
    formula: 'C6H8O6',
    mw: 176.12,
    buildGraph: make((b) => {
      // Vòng lacton 5 cạnh: O(0) - C(=O)(1) - C(OH)(2) = C(OH)(3) - CH(4)
      const r = b.ring(5)
      b.setLabel(r[0], 'O')
      b.bond(r[2], r[3], 'double')
      b.ext(r[1], -15, 'O', 'double')
      b.ext(r[2], 65, 'OH')
      b.ext(r[3], 130, 'OH')
      const c5 = b.ext(r[4], -165, '')
      b.ext(c5, -105, 'OH')
      const c6 = b.ext(c5, 135, '')
      b.ext(c6, 195, 'OH')
    }),
  },
  {
    id: 'caffeine',
    commonName: 'Caffeine',
    iupac: '1,3,7-Trimethylpurine-2,6-dione',
    aliases: ['ca phe', 'coffee'],
    formula: 'C8H10N4O2',
    mw: 194.19,
    buildGraph: make((b) => {
      // Hệ vòng purin: vòng 6 cạnh pyrimidinedion ghép vòng 5 cạnh imidazol
      const r6 = b.ring(6, 0, 0, false)
      // r6[0]=N1(top), r6[1]=C6(top-right), r6[2]=C5(bot-right), r6[3]=C4(bot), r6[4]=N3(bot-left), r6[5]=C2(top-left)
      // Chỉnh lại theo chuẩn ngang: cạnh r6[1]-r6[2] nằm bên phải làm cạnh chung với vòng 5
      b.setLabel(r6[0], 'C')
      b.setLabel(r6[1], '') // C5
      b.setLabel(r6[2], '') // C4
      b.setLabel(r6[3], 'N') // N3
      b.setLabel(r6[4], '') // C2
      b.setLabel(r6[5], 'N') // N1
      b.bond(r6[1], r6[2], 'double')
      b.ext(r6[0], -90, 'O', 'double')
      b.ext(r6[4], 150, 'O', 'double')
      b.ext(r6[5], -150, 'CH₃')
      b.ext(r6[3], 90, 'CH₃')
      // Vòng 5 cạnh ghép vào r6[1] (trên-phải) và r6[2] (dưới-phải)
      const p1 = b.atoms[r6[1]]
      const p2 = b.atoms[r6[2]]
      const midY = (p1.y + p2.y) / 2
      const n7 = b.atom(p1.x + BOND_LEN * 0.92, p1.y - BOND_LEN * 0.27, 'N')
      const n9 = b.atom(p2.x + BOND_LEN * 0.92, p2.y + BOND_LEN * 0.27, 'N')
      const c8 = b.atom(p1.x + BOND_LEN * 1.46, midY, '')
      b.bond(r6[1], n7, 'single')
      b.bond(n7, c8, 'single')
      b.bond(c8, n9, 'double')
      b.bond(n9, r6[2], 'single')
      b.ext(n7, -55, 'CH₃')
    }),
  },
  {
    id: 'vanillin',
    commonName: 'Vanillin',
    iupac: '4-Hydroxy-3-methoxybenzaldehyde',
    aliases: ['vani'],
    formula: 'C8H8O3',
    mw: 152.15,
    buildGraph: make((b) => {
      const r = b.ring(6, 0, 0, true)
      b.ext(r[0], -90, 'CHO')
      b.ext(r[3], 90, 'OH')
      const o = b.ext(r[2], 30, 'O')
      b.ext(o, -30, 'CH₃')
    }),
  },
  {
    id: 'pyridine',
    commonName: 'Pyridine',
    iupac: 'Pyridine',
    formula: 'C5H5N',
    mw: 79.1,
    buildGraph: make((b) => {
      const r = b.ring(6, 0, 0, true)
      b.setLabel(r[3], 'N')
    }),
  },
  {
    id: 'furan',
    commonName: 'Furan',
    iupac: 'Furan',
    formula: 'C4H4O',
    mw: 68.07,
    buildGraph: make((b) => {
      const r = b.ring(5)
      b.setLabel(r[0], 'O')
      b.bond(r[1], r[2], 'double')
      b.bond(r[3], r[4], 'double')
    }),
  },
]

/** Gộp 78 chất vẽ tay chuẩn hình học + 420+ chất chuẩn IUPAC dựng từ SMILES (tổng ~500 chất, 100% offline). */
function inferCategory(c: CompoundEntry): Exclude<CompoundCategory, 'all'> {
  const s = `${c.id} ${c.commonName} ${c.iupac}`.toLowerCase()
  if (/glycine|alanine|valine|lysine|glutamic/.test(s)) return 'amino'
  if (/glucose|fructose|sucrose|saccharose|cellulose|starch/.test(s)) return 'carb'
  if (/aspirin|paracetamol|caffeine|morphine|cholesterol/.test(s)) return 'bio'
  if (/pyridine|furan|pyrrole|thiophene|indole/.test(s)) return 'hetero'
  if (/acetate|formate|methacrylate|olein|stearin|palmitin|ester/.test(s)) return 'ester'
  if (/acid|oic|oxalic|adipic|terephthalic|salicylic|citric|lactic/.test(s)) return 'acid'
  if (/al\b|aldehyde|ketone|acetone|vanillin|benzaldehyde/.test(s)) return 'carbonyl'
  if (/amine|aniline|nitro|tnt|nitrile/.test(s)) return 'amine'
  if (/ol\b|phenol|glycerol|glycol/.test(s)) return 'alcohol'
  if (/chloro|bromo|iodo|fluoro/.test(s)) return 'halogen'
  if (/ether/.test(s)) return 'ether'
  return 'hydrocarbon'
}

const existingIds = new Set(COMMON_COMPOUNDS.map((c) => c.id))
const existingNames = new Set(COMMON_COMPOUNDS.map((c) => c.commonName.toLowerCase()))

export const ALL_COMPOUNDS: CompoundEntry[] = [
  ...COMMON_COMPOUNDS.map((c) => ({ ...c, category: c.category ?? inferCategory(c) })),
  ...EXTENDED_SMILES_COMPOUNDS.filter(
    ([id, commonName]) => !existingIds.has(id) && !existingNames.has(commonName.toLowerCase()),
  ).map(([id, commonName, iupac, formula, mw, smiles, category, aliases]) => ({
    id,
    commonName,
    iupac,
    formula,
    mw,
    category,
    aliases: aliases ? [...aliases] : undefined,
    buildGraph: (cx: number, cy: number) => parseSmilesToGraph(smiles, cx, cy) ?? { atoms: [], bonds: [] },
  })),
]

export const COMPOUND_COUNT = ALL_COMPOUNDS.length

/** Chuẩn hóa chuỗi tiếng Việt không dấu + chữ thường để tìm kiếm dễ dàng. */
export function normalizeQuery(s: string): string {
  return s
    .toLowerCase()
    .replace(/đ/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
}

export function searchCompounds(query: string, category: CompoundCategory = 'all'): CompoundEntry[] {
  const pool = category === 'all' ? ALL_COMPOUNDS : ALL_COMPOUNDS.filter((c) => c.category === category)
  const q = normalizeQuery(query)
  if (!q) return pool.slice(0, 40)
  return pool.filter((c) => {
    if (normalizeQuery(c.commonName).includes(q)) return true
    if (normalizeQuery(c.iupac).includes(q)) return true
    if (c.formula.toLowerCase() === q) return true
    if (c.aliases?.some((a) => normalizeQuery(a).includes(q))) return true
    return false
  })
}

export function findCompoundsByFormula(formula: string): CompoundEntry[] {
  return ALL_COMPOUNDS.filter((c) => c.formula === formula)
}

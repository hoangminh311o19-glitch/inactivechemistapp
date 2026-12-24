/**
 * Động cơ vẽ Dụng cụ thí nghiệm Hóa học dạng Parametric SVG kiểu ReShiki (100% offline, 0 thư viện ngoài).
 * Hỗ trợ chỉnh thời gian thực: mực nước (0–100%), màu dung dịch, bọt khí, ngọn lửa đèn cồn, nút đậy, nhãn điện cực.
 */

import { EXTRA_LABWARE_DEFS, renderExtraLabwareBody } from './labwareExtra'
import { renderReShikiFullBody, RESHIKI_FULL_DEFS } from './labwareReShikiFull'

export type LabwareCategory = 'glassware' | 'gasline' | 'measuring' | 'heating' | 'electro'

export interface LabwareState {
  itemId: string
  liquidLevel: number // 0..100 (hoặc pít-tông xy-lanh / độ căng bóng khí)
  liquidColor: string
  liquidOpacity?: number
  hasBubbles?: boolean
  hasFlame?: boolean
  hasStopper?: boolean
  isValveOpen?: boolean
  electrodeLabel?: 'Cu' | 'Zn' | 'Pt' | 'C'
}

export interface LabwareDef {
  id: string
  name: string
  enName: string
  category: LabwareCategory
  width: number
  height: number
  supportsLiquid: boolean
  supportsBubbles?: boolean
  supportsFlame?: boolean
  supportsStopper?: boolean
  supportsValve?: boolean
  supportsElectrode?: boolean
  sliderLabel?: string
  defaultState: LabwareState
}

export const LABWARE_CATEGORIES: { id: 'all' | LabwareCategory; label: string }[] = [
  { id: 'all', label: 'Tất cả' },
  { id: 'glassware', label: 'Dụng cụ thủy tinh' },
  { id: 'gasline', label: 'Hệ thống dẫn khí' },
  { id: 'measuring', label: 'Đo lường & Chiết' },
  { id: 'heating', label: 'Gia nhiệt & Giá đỡ' },
  { id: 'electro', label: 'Điện hóa' },
]

export const SOLUTION_COLORS: { name: string; color: string }[] = [
  { name: 'Chỉ thị đỏ / Br₂', color: '#ef4444' },
  { name: 'Cam (K₂Cr₂O₇)', color: '#f97316' },
  { name: 'Vàng (FeCl₃ / S)', color: '#eab308' },
  { name: 'Xanh lá (FeSO₄)', color: '#22c55e' },
  { name: 'Xanh ngọc (Cyan)', color: '#06b6d4' },
  { name: 'Xanh dương (CuSO₄)', color: '#3b82f6' },
  { name: 'Xanh tím (Indigo)', color: '#6366f1' },
  { name: 'Tím (KMnO₄)', color: '#a855f7' },
  { name: 'Hồng (Phenolphthalein)', color: '#ec4899' },
  { name: 'Nâu đỏ (Fe(OH)₃)', color: '#92400e' },
  { name: 'Đen (CuO / MnO₂)', color: '#18181b' },
  { name: 'Trắng (Kết tủa BaSO₄)', color: '#ffffff' },
  { name: 'Xám đậm', color: '#52525b' },
  { name: 'Xám nhạt / Nước', color: '#d4d4d8' },
]

export const ELECTRODE_PRESETS: { label: 'Cu' | 'Zn' | 'Pt' | 'C'; fill: string; name: string }[] = [
  { label: 'Cu', fill: '#d97706', name: 'Copper (Cu)' },
  { label: 'Zn', fill: '#94a3b8', name: 'Zinc (Zn)' },
  { label: 'Pt', fill: '#cbd5e1', name: 'Platinum (Pt)' },
  { label: 'C', fill: '#334155', name: 'Carbon / Graphite (C)' },
]

export const BUILTIN_LABWARE: LabwareDef[] = [
  // Bình & Cốc (Glassware)
  {
    id: 'beaker',
    name: 'Cốc thủy tinh',
    enName: 'Beaker',
    category: 'glassware',
    width: 140,
    height: 160,
    supportsLiquid: true,
    supportsBubbles: true,
    defaultState: { itemId: 'beaker', liquidLevel: 55, liquidColor: '#38bdf8', liquidOpacity: 0.65, hasBubbles: false },
  },
  {
    id: 'erlenmeyer',
    name: 'Bình tam giác',
    enName: 'Erlenmeyer flask',
    category: 'glassware',
    width: 140,
    height: 175,
    supportsLiquid: true,
    supportsBubbles: true,
    supportsStopper: true,
    defaultState: { itemId: 'erlenmeyer', liquidLevel: 45, liquidColor: '#f472b6', liquidOpacity: 0.65, hasBubbles: false, hasStopper: false },
  },
  {
    id: 'round-flask',
    name: 'Bình cầu đáy tròn',
    enName: 'Round-bottom flask',
    category: 'glassware',
    width: 140,
    height: 185,
    supportsLiquid: true,
    supportsBubbles: true,
    supportsStopper: true,
    defaultState: { itemId: 'round-flask', liquidLevel: 50, liquidColor: '#f59e0b', liquidOpacity: 0.65, hasBubbles: false, hasStopper: false },
  },
  {
    id: 'volumetric-flask',
    name: 'Bình định mức',
    enName: 'Volumetric flask',
    category: 'glassware',
    width: 130,
    height: 195,
    supportsLiquid: true,
    supportsStopper: true,
    defaultState: { itemId: 'volumetric-flask', liquidLevel: 65, liquidColor: '#bae6fd', liquidOpacity: 0.7, hasStopper: true },
  },
  {
    id: 'test-tube',
    name: 'Ống nghiệm',
    enName: 'Test tube',
    category: 'glassware',
    width: 72,
    height: 195,
    supportsLiquid: true,
    supportsBubbles: true,
    supportsStopper: true,
    defaultState: { itemId: 'test-tube', liquidLevel: 45, liquidColor: '#4ade80', liquidOpacity: 0.7, hasBubbles: false, hasStopper: false },
  },
  {
    id: 'reagent-bottle',
    name: 'Lọ hóa chất có nắp',
    enName: 'Reagent bottle',
    category: 'glassware',
    width: 120,
    height: 175,
    supportsLiquid: true,
    supportsStopper: true,
    defaultState: { itemId: 'reagent-bottle', liquidLevel: 60, liquidColor: '#a855f7', liquidOpacity: 0.65, hasStopper: true },
  },

  // Đo lường & Chiết/Lọc
  {
    id: 'graduated-cylinder',
    name: 'Ống đong',
    enName: 'Graduated cylinder',
    category: 'measuring',
    width: 92,
    height: 210,
    supportsLiquid: true,
    defaultState: { itemId: 'graduated-cylinder', liquidLevel: 60, liquidColor: '#38bdf8', liquidOpacity: 0.65 },
  },
  {
    id: 'burette',
    name: 'Buret chuẩn độ',
    enName: 'Burette',
    category: 'measuring',
    width: 78,
    height: 250,
    supportsLiquid: true,
    defaultState: { itemId: 'burette', liquidLevel: 75, liquidColor: '#bae6fd', liquidOpacity: 0.75 },
  },
  {
    id: 'pipette',
    name: 'Pipet bầu',
    enName: 'Pipette',
    category: 'measuring',
    width: 64,
    height: 230,
    supportsLiquid: true,
    defaultState: { itemId: 'pipette', liquidLevel: 65, liquidColor: '#38bdf8', liquidOpacity: 0.7 },
  },
  {
    id: 'funnel',
    name: 'Phễu lọc thường',
    enName: 'Filter funnel',
    category: 'measuring',
    width: 125,
    height: 165,
    supportsLiquid: true,
    defaultState: { itemId: 'funnel', liquidLevel: 40, liquidColor: '#bae6fd', liquidOpacity: 0.65 },
  },
  {
    id: 'sep-funnel',
    name: 'Phễu chiết',
    enName: 'Separatory funnel',
    category: 'measuring',
    width: 120,
    height: 225,
    supportsLiquid: true,
    supportsStopper: true,
    defaultState: { itemId: 'sep-funnel', liquidLevel: 55, liquidColor: '#f59e0b', liquidOpacity: 0.7, hasStopper: true },
  },

  // Gia nhiệt & Giá đỡ
  {
    id: 'alcohol-lamp',
    name: 'Đèn cồn',
    enName: 'Alcohol lamp',
    category: 'heating',
    width: 130,
    height: 165,
    supportsLiquid: true,
    supportsFlame: true,
    defaultState: { itemId: 'alcohol-lamp', liquidLevel: 65, liquidColor: '#bae6fd', liquidOpacity: 0.55, hasFlame: true },
  },
  {
    id: 'stand-clamp',
    name: 'Giá đỡ sắt + kẹp',
    enName: 'Retort stand & clamp',
    category: 'heating',
    width: 180,
    height: 250,
    supportsLiquid: false,
    defaultState: { itemId: 'stand-clamp', liquidLevel: 0, liquidColor: '#bae6fd' },
  },
  {
    id: 'tripod',
    name: 'Kiềng đun 3 chân',
    enName: 'Tripod & wire gauze',
    category: 'heating',
    width: 160,
    height: 135,
    supportsLiquid: false,
    defaultState: { itemId: 'tripod', liquidLevel: 0, liquidColor: '#bae6fd' },
  },

  // Đường dẫn khí & Điện hóa
  {
    id: 'gas-tube',
    name: 'Ống dẫn khí chữ L (90°)',
    enName: '90° elbow delivery tube',
    category: 'gasline',
    width: 165,
    height: 135,
    supportsLiquid: false,
    defaultState: { itemId: 'gas-tube', liquidLevel: 0, liquidColor: '#bae6fd' },
  },
  {
    id: 'rubber-stopper',
    name: 'Nút cao su đặc',
    enName: 'Solid rubber stopper',
    category: 'gasline',
    width: 90,
    height: 70,
    supportsLiquid: false,
    defaultState: { itemId: 'rubber-stopper', liquidLevel: 0, liquidColor: '#bae6fd' },
  },
  {
    id: 'electrode',
    name: 'Thanh điện cực',
    enName: 'Electrode (Cu/Zn/Pt/C)',
    category: 'electro',
    width: 72,
    height: 175,
    supportsLiquid: false,
    supportsElectrode: true,
    defaultState: { itemId: 'electrode', liquidLevel: 0, liquidColor: '#bae6fd', electrodeLabel: 'Cu' },
  },
  ...EXTRA_LABWARE_DEFS,
  ...RESHIKI_FULL_DEFS,
]

export function getLabwareDef(itemId: string): LabwareDef | undefined {
  return BUILTIN_LABWARE.find((d) => d.id === itemId)
}

interface VesselGeom {
  clipPath: string
  liqTop: number
  liqBot: number
  cx: number
  rx: number
}

function renderBubbles(cx: number, yTop: number, yBot: number, stroke: string): string {
  const h = yBot - yTop
  if (h < 18) return ''
  const pts = [
    { x: cx - 10, y: yBot - h * 0.2, r: 2.6 },
    { x: cx + 8, y: yBot - h * 0.35, r: 2.1 },
    { x: cx - 3, y: yBot - h * 0.55, r: 3.0 },
    { x: cx + 11, y: yBot - h * 0.72, r: 1.9 },
    { x: cx - 7, y: yBot - h * 0.85, r: 2.3 },
  ]
  return pts
    .map(
      (b) =>
        `<circle cx="${b.x.toFixed(1)}" cy="${b.y.toFixed(1)}" r="${b.r}" fill="#ffffff" fill-opacity="0.7" stroke="${stroke}" stroke-width="1"/>`,
    )
    .join('')
}

function renderClippedLiquid(
  clipId: string,
  geom: VesselGeom,
  state: LabwareState,
  stroke: string,
): string {
  const lvl = Math.max(0, Math.min(100, Number(state.liquidLevel) || 0))
  if (lvl <= 0) return ''
  const ySurf = geom.liqBot - ((geom.liqBot - geom.liqTop) * lvl) / 100
  const op = state.liquidOpacity ?? 0.65
  const color = state.liquidColor || '#38bdf8'
  const bubbles = state.hasBubbles ? renderBubbles(geom.cx, ySurf + 4, geom.liqBot - 4, stroke) : ''
  return `
    <defs><clipPath id="${clipId}">${geom.clipPath}</clipPath></defs>
    <g clip-path="url(#${clipId})">
      <rect x="0" y="${ySurf.toFixed(1)}" width="300" height="${(geom.liqBot - ySurf + 12).toFixed(1)}" fill="${color}" fill-opacity="${op}" />
      <ellipse cx="${geom.cx}" cy="${ySurf.toFixed(1)}" rx="${geom.rx}" ry="4.5" fill="${color}" fill-opacity="${Math.min(0.95, op + 0.18)}" stroke="${stroke}" stroke-width="1.2" stroke-opacity="0.55" />
      ${bubbles}
    </g>`
}

function renderStopper(cx: number, yTop: number, wTop: number, wBot: number, h: number, stroke: string): string {
  const x1 = cx - wTop / 2
  const x2 = cx + wTop / 2
  const x3 = cx + wBot / 2
  const x4 = cx - wBot / 2
  return `<polygon points="${x1},${yTop} ${x2},${yTop} ${x3},${yTop + h} ${x4},${yTop + h}" fill="#64748b" fill-opacity="0.85" stroke="${stroke}" stroke-width="1.8" stroke-linejoin="round"/>`
}

let clipCounter = 0

/**
 * Sinh chuỗi SVG + dataURL cho 1 dụng cụ thí nghiệm parametric ở trạng thái `state`.
 */
export function renderLabwareSvg(
  state: LabwareState,
  dark = false,
): { svg: string; dataURL: string; width: number; height: number } {
  const def = getLabwareDef(state.itemId) ?? BUILTIN_LABWARE[0]
  const stroke = dark ? '#f1f5f9' : '#1e293b'
  const glassFill = dark ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.45)'
  const clipId = `lw_${def.id}_${++clipCounter}_${Math.floor(Math.random() * 1e5)}`
  const W = def.width
  const H = def.height

  let body = ''

  switch (def.id) {
    case 'beaker': {
      const geom: VesselGeom = {
        clipPath: '<path d="M 28 30 L 28 134 Q 28 144 38 144 L 106 144 Q 116 144 116 134 L 116 30 Z"/>',
        liqTop: 38,
        liqBot: 144,
        cx: 72,
        rx: 46,
      }
      body = `
        <path d="M 28 30 L 28 134 Q 28 144 38 144 L 106 144 Q 116 144 116 134 L 116 30 Z" fill="${glassFill}"/>
        ${renderClippedLiquid(clipId, geom, state, stroke)}
        <path d="M 20 26 Q 28 28 28 36 L 28 134 Q 28 144 38 144 L 106 144 Q 116 144 116 134 L 116 28 L 122 26" fill="none" stroke="${stroke}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
        <ellipse cx="72" cy="27" rx="44" ry="4" fill="none" stroke="${stroke}" stroke-width="1.4" stroke-opacity="0.45"/>
        <path d="M 96 52 H 108 M 100 72 H 108 M 96 92 H 108 M 100 112 H 108 M 96 130 H 108" stroke="${stroke}" stroke-width="1.4" stroke-opacity="0.7" stroke-linecap="round"/>`
      break
    }

    case 'erlenmeyer': {
      const geom: VesselGeom = {
        clipPath: '<path d="M 55 34 L 55 68 L 22 146 Q 18 158 32 158 L 108 158 Q 122 158 118 146 L 85 68 L 85 34 Z"/>',
        liqTop: 72,
        liqBot: 158,
        cx: 70,
        rx: 50,
      }
      body = `
        <path d="M 55 34 L 55 68 L 22 146 Q 18 158 32 158 L 108 158 Q 122 158 118 146 L 85 68 L 85 34 Z" fill="${glassFill}"/>
        ${renderClippedLiquid(clipId, geom, state, stroke)}
        ${state.hasStopper ? renderStopper(70, 14, 34, 26, 22, stroke) : ''}
        <path d="M 50 32 L 55 35 L 55 68 L 22 146 Q 18 158 32 158 L 108 158 Q 122 158 118 146 L 85 68 L 85 35 L 90 32" fill="none" stroke="${stroke}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M 55 34 H 85" stroke="${stroke}" stroke-width="2" stroke-linecap="round"/>
        <path d="M 88 108 H 98 M 92 126 H 104 M 96 144 H 108" stroke="${stroke}" stroke-width="1.3" stroke-opacity="0.65" stroke-linecap="round"/>`
      break
    }

    case 'round-flask': {
      const geom: VesselGeom = {
        clipPath: '<path d="M 56 34 L 56 76 A 48 48 0 1 0 84 76 L 84 34 Z"/>',
        liqTop: 78,
        liqBot: 168,
        cx: 70,
        rx: 49,
      }
      body = `
        <path d="M 56 34 L 56 76 A 48 48 0 1 0 84 76 L 84 34 Z" fill="${glassFill}"/>
        ${renderClippedLiquid(clipId, geom, state, stroke)}
        ${state.hasStopper ? renderStopper(70, 14, 32, 24, 22, stroke) : ''}
        <path d="M 51 32 L 56 35 L 56 76 A 48 48 0 1 0 84 76 L 84 35 L 89 32" fill="none" stroke="${stroke}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M 56 34 H 84" stroke="${stroke}" stroke-width="2" stroke-linecap="round"/>`
      break
    }

    case 'volumetric-flask': {
      const geom: VesselGeom = {
        clipPath: '<path d="M 58 32 L 58 102 C 30 112 22 142 26 168 Q 28 178 40 178 L 90 178 Q 102 178 104 168 C 108 142 100 112 72 102 L 72 32 Z"/>',
        liqTop: 62,
        liqBot: 178,
        cx: 65,
        rx: 42,
      }
      body = `
        <path d="M 58 32 L 58 102 C 30 112 22 142 26 168 Q 28 178 40 178 L 90 178 Q 102 178 104 168 C 108 142 100 112 72 102 L 72 32 Z" fill="${glassFill}"/>
        ${renderClippedLiquid(clipId, geom, state, stroke)}
        ${state.hasStopper ? renderStopper(65, 14, 20, 14, 20, stroke) : ''}
        <path d="M 54 30 L 58 33 L 58 102 C 30 112 22 142 26 168 Q 28 178 40 178 L 90 178 Q 102 178 104 168 C 108 142 100 112 72 102 L 72 33 L 76 30" fill="none" stroke="${stroke}" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>
        <line x1="54" y1="68" x2="76" y2="68" stroke="#dc2626" stroke-width="1.6"/>`
      break
    }

    case 'test-tube': {
      const geom: VesselGeom = {
        clipPath: '<path d="M 22 26 L 22 162 A 14 14 0 0 0 50 162 L 50 26 Z"/>',
        liqTop: 34,
        liqBot: 176,
        cx: 36,
        rx: 15,
      }
      body = `
        <path d="M 22 26 L 22 162 A 14 14 0 0 0 50 162 L 50 26 Z" fill="${glassFill}"/>
        ${renderClippedLiquid(clipId, geom, state, stroke)}
        ${state.hasStopper ? renderStopper(36, 10, 32, 24, 18, stroke) : ''}
        <path d="M 18 24 L 22 26 L 22 162 A 14 14 0 0 0 50 162 L 50 26 L 54 24" fill="none" stroke="${stroke}" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M 22 26 H 50" stroke="${stroke}" stroke-width="1.6" stroke-opacity="0.5"/>`
      break
    }

    case 'reagent-bottle': {
      const geom: VesselGeom = {
        clipPath: '<path d="M 44 46 L 44 64 L 24 78 L 24 156 Q 24 164 32 164 L 88 164 Q 96 164 96 156 L 96 78 L 76 64 L 76 46 Z"/>',
        liqTop: 72,
        liqBot: 164,
        cx: 60,
        rx: 38,
      }
      body = `
        <path d="M 44 46 L 44 64 L 24 78 L 24 156 Q 24 164 32 164 L 88 164 Q 96 164 96 156 L 96 78 L 76 64 L 76 46 Z" fill="${glassFill}"/>
        ${renderClippedLiquid(clipId, geom, state, stroke)}
        ${state.hasStopper ? `<rect x="40" y="18" width="40" height="12" rx="4" fill="#94a3b8" stroke="${stroke}" stroke-width="1.8"/><rect x="46" y="30" width="28" height="16" fill="#cbd5e1" stroke="${stroke}" stroke-width="1.6"/>` : ''}
        <path d="M 40 44 L 44 46 L 44 64 L 24 78 L 24 156 Q 24 164 32 164 L 88 164 Q 96 164 96 156 L 96 78 L 76 64 L 76 46 L 80 44" fill="none" stroke="${stroke}" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>
        <rect x="34" y="102" width="52" height="28" rx="3" fill="#ffffff" fill-opacity="0.82" stroke="${stroke}" stroke-width="1.2" stroke-opacity="0.55"/>`
      break
    }

    case 'graduated-cylinder': {
      const geom: VesselGeom = {
        clipPath: '<rect x="31" y="22" width="30" height="166" rx="2"/>',
        liqTop: 32,
        liqBot: 188,
        cx: 46,
        rx: 16,
      }
      const ticks = Array.from({ length: 10 }, (_, i) => {
        const ty = 42 + i * 14
        const len = i % 2 === 0 ? 12 : 7
        return `<line x1="${61 - len}" y1="${ty}" x2="61" y2="${ty}" stroke="${stroke}" stroke-width="1.3" stroke-opacity="0.75"/>`
      }).join('')
      body = `
        <rect x="31" y="22" width="30" height="166" fill="${glassFill}"/>
        ${renderClippedLiquid(clipId, geom, state, stroke)}
        <path d="M 27 20 L 31 23 L 31 188 L 61 188 L 61 23 L 65 20" fill="none" stroke="${stroke}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M 16 196 L 26 188 L 66 188 L 76 196 Z" fill="${glassFill}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>
        ${ticks}`
      break
    }

    case 'burette': {
      const geom: VesselGeom = {
        clipPath: '<rect x="31" y="18" width="16" height="166"/>',
        liqTop: 26,
        liqBot: 184,
        cx: 39,
        rx: 9,
      }
      const ticks = Array.from({ length: 12 }, (_, i) => {
        const ty = 32 + i * 12
        const len = i % 2 === 0 ? 7 : 4
        return `<line x1="${47 - len}" y1="${ty}" x2="47" y2="${ty}" stroke="${stroke}" stroke-width="1.2" stroke-opacity="0.75"/>`
      }).join('')
      body = `
        <rect x="31" y="18" width="16" height="166" fill="${glassFill}"/>
        ${renderClippedLiquid(clipId, geom, state, stroke)}
        <path d="M 27 16 L 31 19 L 31 184 L 36 196 L 36 228 L 39 236 L 42 228 L 42 196 L 47 184 L 47 19 L 51 16" fill="none" stroke="${stroke}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>
        <rect x="24" y="198" width="30" height="10" rx="3" fill="#e2e8f0" stroke="${stroke}" stroke-width="1.8"/>
        <line x1="54" y1="203" x2="66" y2="203" stroke="${stroke}" stroke-width="2.6" stroke-linecap="round"/>
        ${ticks}`
      break
    }

    case 'pipette': {
      const geom: VesselGeom = {
        clipPath: '<path d="M 28 18 L 28 84 C 16 96 16 132 28 144 L 28 206 L 32 218 L 36 206 L 36 144 C 48 132 48 96 36 84 L 36 18 Z"/>',
        liqTop: 50,
        liqBot: 214,
        cx: 32,
        rx: 14,
      }
      body = `
        <path d="M 28 18 L 28 84 C 16 96 16 132 28 144 L 28 206 L 32 218 L 36 206 L 36 144 C 48 132 48 96 36 84 L 36 18 Z" fill="${glassFill}"/>
        ${renderClippedLiquid(clipId, geom, state, stroke)}
        <path d="M 28 18 L 28 84 C 16 96 16 132 28 144 L 28 206 L 32 218 L 36 206 L 36 144 C 48 132 48 96 36 84 L 36 18" fill="none" stroke="${stroke}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>
        <line x1="24" y1="54" x2="40" y2="54" stroke="#dc2626" stroke-width="1.6"/>`
      break
    }

    case 'funnel': {
      const geom: VesselGeom = {
        clipPath: '<polygon points="18,28 107,28 70,92 55,92"/>',
        liqTop: 34,
        liqBot: 92,
        cx: 62.5,
        rx: 42,
      }
      body = `
        <polygon points="18,28 107,28 70,92 55,92" fill="${glassFill}"/>
        ${renderClippedLiquid(clipId, geom, state, stroke)}
        <path d="M 16 26 L 55 92 L 55 150 L 70 140 L 70 92 L 109 26" fill="none" stroke="${stroke}" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>
        <ellipse cx="62.5" cy="26" rx="46.5" ry="5" fill="none" stroke="${stroke}" stroke-width="1.5" stroke-opacity="0.5"/>`
      break
    }

    case 'sep-funnel': {
      const geom: VesselGeom = {
        clipPath: '<path d="M 52 36 L 52 50 C 24 62 20 100 54 146 L 66 146 C 100 100 96 62 68 50 L 68 36 Z"/>',
        liqTop: 58,
        liqBot: 146,
        cx: 60,
        rx: 36,
      }
      body = `
        <path d="M 52 36 L 52 50 C 24 62 20 100 54 146 L 66 146 C 100 100 96 62 68 50 L 68 36 Z" fill="${glassFill}"/>
        ${renderClippedLiquid(clipId, geom, state, stroke)}
        ${state.hasStopper ? renderStopper(60, 14, 22, 16, 22, stroke) : ''}
        <path d="M 48 34 L 52 36 L 52 50 C 24 62 20 100 54 146 L 54 206 L 66 198 L 66 146 C 100 100 96 62 68 50 L 68 36 L 72 34" fill="none" stroke="${stroke}" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>
        <rect x="44" y="158" width="32" height="11" rx="3" fill="#e2e8f0" stroke="${stroke}" stroke-width="1.8"/>
        <line x1="76" y1="163.5" x2="90" y2="163.5" stroke="${stroke}" stroke-width="2.6" stroke-linecap="round"/>`
      break
    }

    case 'alcohol-lamp': {
      const geom: VesselGeom = {
        clipPath: '<path d="M 48 76 L 26 116 Q 18 148 34 150 L 96 150 Q 112 148 104 116 L 82 76 Z"/>',
        liqTop: 84,
        liqBot: 150,
        cx: 65,
        rx: 42,
      }
      const flame = state.hasFlame
        ? `<path d="M 65 14 C 52 34 50 52 65 56 C 80 52 78 34 65 14 Z" fill="#f97316" fill-opacity="0.9" stroke="#ea580c" stroke-width="1.4"/>
           <path d="M 65 28 C 58 40 58 51 65 54 C 72 51 72 40 65 28 Z" fill="#fde047"/>`
        : ''
      body = `
        <path d="M 48 76 L 26 116 Q 18 148 34 150 L 96 150 Q 112 148 104 116 L 82 76 Z" fill="${glassFill}"/>
        ${renderClippedLiquid(clipId, geom, state, stroke)}
        <path d="M 65 54 L 65 138" stroke="#92400e" stroke-width="3.2" stroke-dasharray="4 2" stroke-linecap="round"/>
        ${flame}
        <rect x="53" y="60" width="24" height="16" rx="2" fill="#cbd5e1" stroke="${stroke}" stroke-width="2"/>
        <path d="M 48 76 L 26 116 Q 18 148 34 150 L 96 150 Q 112 148 104 116 L 82 76 Z" fill="none" stroke="${stroke}" stroke-width="2.4" stroke-linejoin="round"/>`
      break
    }

    case 'stand-clamp': {
      body = `
        <rect x="18" y="226" width="130" height="12" rx="3" fill="#64748b" fill-opacity="0.7" stroke="${stroke}" stroke-width="2.2"/>
        <rect x="44" y="18" width="8" height="208" rx="2" fill="#94a3b8" stroke="${stroke}" stroke-width="2"/>
        <rect x="38" y="88" width="22" height="16" rx="2" fill="#475569" stroke="${stroke}" stroke-width="1.8"/>
        <line x1="60" y1="96" x2="122" y2="96" stroke="${stroke}" stroke-width="4" stroke-linecap="round"/>
        <path d="M 122 86 C 142 80 156 88 156 96 C 156 104 142 112 122 106" fill="none" stroke="${stroke}" stroke-width="2.6" stroke-linecap="round"/>`
      break
    }

    case 'tripod': {
      body = `
        <rect x="20" y="24" width="120" height="8" rx="2" fill="#94a3b8" stroke="${stroke}" stroke-width="2"/>
        <ellipse cx="80" cy="24" rx="46" ry="5" fill="#e2e8f0" stroke="${stroke}" stroke-width="1.5"/>
        <line x1="34" y1="32" x2="18" y2="122" stroke="${stroke}" stroke-width="3.2" stroke-linecap="round"/>
        <line x1="126" y1="32" x2="142" y2="122" stroke="${stroke}" stroke-width="3.2" stroke-linecap="round"/>
        <line x1="80" y1="32" x2="80" y2="118" stroke="${stroke}" stroke-width="2.6" stroke-linecap="round" stroke-opacity="0.7"/>`
      break
    }

    case 'gas-tube': {
      body = `
        <path d="M 22 116 L 22 36 Q 22 22 36 22 L 136 22 Q 148 22 148 34 L 148 76" fill="none" stroke="${stroke}" stroke-width="7.5" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M 22 116 L 22 36 Q 22 22 36 22 L 136 22 Q 148 22 148 34 L 148 76" fill="none" stroke="${dark ? '#1f2d28' : '#ffffff'}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>`
      break
    }

    case 'rubber-stopper': {
      body = renderStopper(45, 14, 62, 44, 42, stroke)
      break
    }

    case 'electrode': {
      const lbl = state.electrodeLabel ?? 'Cu'
      const preset = ELECTRODE_PRESETS.find((e) => e.label === lbl) ?? ELECTRODE_PRESETS[0]
      body = `
        <line x1="36" y1="10" x2="36" y2="34" stroke="${stroke}" stroke-width="2.4" stroke-linecap="round"/>
        <rect x="22" y="34" width="28" height="126" rx="3" fill="${preset.fill}" fill-opacity="0.88" stroke="${stroke}" stroke-width="2.2"/>
        <text x="36" y="104" text-anchor="middle" font-family="Times New Roman, Times, serif" font-size="18" font-weight="bold" fill="#ffffff">${lbl}</text>`
      break
    }

    default: {
      const helpers = {
        clipId,
        stroke,
        glassFill,
        innerBg: dark ? '#1f2d28' : '#ffffff',
        renderClippedLiquid,
        renderStopper,
      }
      body =
        renderExtraLabwareBody(def.id, state, helpers) ??
        renderReShikiFullBody(def.id, state, helpers) ??
        ''
      break
    }
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${body}</svg>`
  const b64 =
    typeof window !== 'undefined'
      ? btoa(unescape(encodeURIComponent(svg)))
      : Buffer.from(svg, 'utf8').toString('base64')

  return {
    svg,
    dataURL: `data:image/svg+xml;base64,${b64}`,
    width: W,
    height: H,
  }
}

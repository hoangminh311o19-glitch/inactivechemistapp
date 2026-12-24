/**
 * Hoàn thiện toàn bộ bộ dụng cụ ReShiki còn lại (40 dụng cụ parametric SVG):
 * - Glassware (21 món): Vigreux, Cột nhồi, Dimroth, Claisen, Đầu chưng cất, Cow receiver, Khớp chân không,
 *   Nhiệt kế + khớp cắm, Cột sắc ký, Bình quả lê, Bình/Ống Schlenk, Bẫy lạnh, Ống sục dầu,
 *   Phễu nhỏ giọt cân bằng áp suất, Lọ cân, Lọ mẫu, Bình tỷ trọng, Ống thạch anh, Pipet Pasteur.
 * - Heating & Holding (7 món): Bếp khuấy từ, Cá từ, Bếp đun bình cầu, Bể dầu, Bình Dewar, Lò ống, Khớp đổi cỡ/Kẹp.
 * - Gas line (12 món): MFC, Van 1 chiều, Van kim, Van bi, Van xả an toàn, Van điều áp ngược,
 *   Cảm biến áp suất, Khớp chữ thập 4 ngả, Khớp giảm cỡ, Đầu nối khí khớp mài, Màng septum, Bình lấy mẫu 2 đầu van.
 */
import type { LabwareDef, LabwareState } from './labwareEngine'
import type { ExtraRenderHelpers } from './labwareExtra'

export const RESHIKI_FULL_DEFS: LabwareDef[] = [
  // ==================== GLASSWARE (CHƯNG CẤT, SẮC KÝ, SCHLENK, CHUYÊN DỤNG) ====================
  {
    id: 'vigreux-column',
    name: 'Cột chưng cất Vigreux',
    enName: 'Vigreux fractionating column',
    category: 'glassware',
    width: 76,
    height: 235,
    supportsLiquid: false,
    defaultState: { itemId: 'vigreux-column', liquidLevel: 0, liquidColor: '#bae6fd' },
  },
  {
    id: 'fractionating-column',
    name: 'Cột nhồi phân đoạn',
    enName: 'Packed fractionating column',
    category: 'glassware',
    width: 78,
    height: 235,
    supportsLiquid: false,
    defaultState: { itemId: 'fractionating-column', liquidLevel: 0, liquidColor: '#bae6fd' },
  },
  {
    id: 'dimroth-condenser',
    name: 'Ống sinh hàn xoắn (Dimroth)',
    enName: 'Dimroth coil condenser',
    category: 'glassware',
    width: 96,
    height: 235,
    supportsLiquid: true,
    defaultState: { itemId: 'dimroth-condenser', liquidLevel: 75, liquidColor: '#bae6fd', liquidOpacity: 0.45 },
  },
  {
    id: 'claisen-adapter',
    name: 'Đầu chưng cất Claisen',
    enName: 'Claisen adapter / distillation head',
    category: 'glassware',
    width: 145,
    height: 175,
    supportsLiquid: false,
    defaultState: { itemId: 'claisen-adapter', liquidLevel: 0, liquidColor: '#bae6fd' },
  },
  {
    id: 'distillation-head',
    name: 'Đầu chưng cất thẳng',
    enName: 'Distillation / Short-path head',
    category: 'glassware',
    width: 155,
    height: 155,
    supportsLiquid: false,
    defaultState: { itemId: 'distillation-head', liquidLevel: 0, liquidColor: '#bae6fd' },
  },
  {
    id: 'cow-receiver',
    name: 'Khớp thu 3 nhánh (Cow)',
    enName: 'Cow receiver adapter',
    category: 'glassware',
    width: 150,
    height: 150,
    supportsLiquid: false,
    defaultState: { itemId: 'cow-receiver', liquidLevel: 0, liquidColor: '#bae6fd' },
  },
  {
    id: 'vacuum-adapter',
    name: 'Khớp nối hút chân không',
    enName: 'Vacuum receiver adapter',
    category: 'glassware',
    width: 145,
    height: 145,
    supportsLiquid: false,
    defaultState: { itemId: 'vacuum-adapter', liquidLevel: 0, liquidColor: '#bae6fd' },
  },
  {
    id: 'thermometer',
    name: 'Nhiệt kế thí nghiệm',
    enName: 'Lab thermometer',
    category: 'glassware',
    width: 54,
    height: 235,
    supportsLiquid: true,
    sliderLabel: 'Nhiệt độ',
    defaultState: { itemId: 'thermometer', liquidLevel: 55, liquidColor: '#ef4444', liquidOpacity: 0.9 },
  },
  {
    id: 'thermometer-adapter',
    name: 'Khớp cắm nhiệt kế',
    enName: 'Thermometer adapter',
    category: 'glassware',
    width: 72,
    height: 115,
    supportsLiquid: false,
    defaultState: { itemId: 'thermometer-adapter', liquidLevel: 0, liquidColor: '#bae6fd' },
  },
  {
    id: 'chrom-column',
    name: 'Cột sắc ký',
    enName: 'Chromatography column',
    category: 'glassware',
    width: 82,
    height: 250,
    supportsLiquid: true,
    supportsValve: true,
    defaultState: { itemId: 'chrom-column', liquidLevel: 65, liquidColor: '#f59e0b', liquidOpacity: 0.65, isValveOpen: false },
  },
  {
    id: 'pear-flask',
    name: 'Bình đáy quả lê',
    enName: 'Pear-shaped flask',
    category: 'glassware',
    width: 120,
    height: 185,
    supportsLiquid: true,
    supportsBubbles: true,
    supportsStopper: true,
    defaultState: { itemId: 'pear-flask', liquidLevel: 50, liquidColor: '#38bdf8', liquidOpacity: 0.65 },
  },
  {
    id: 'schlenk-flask',
    name: 'Bình Schlenk',
    enName: 'Schlenk flask',
    category: 'glassware',
    width: 165,
    height: 190,
    supportsLiquid: true,
    supportsBubbles: true,
    supportsStopper: true,
    supportsValve: true,
    defaultState: { itemId: 'schlenk-flask', liquidLevel: 45, liquidColor: '#a855f7', liquidOpacity: 0.65, hasStopper: true, isValveOpen: true },
  },
  {
    id: 'schlenk-tube',
    name: 'Ống Schlenk',
    enName: 'Schlenk / J. Young tube',
    category: 'glassware',
    width: 125,
    height: 205,
    supportsLiquid: true,
    supportsBubbles: true,
    supportsStopper: true,
    supportsValve: true,
    defaultState: { itemId: 'schlenk-tube', liquidLevel: 45, liquidColor: '#4ade80', liquidOpacity: 0.65, hasStopper: true, isValveOpen: true },
  },
  {
    id: 'cold-trap',
    name: 'Bẫy lạnh (Cold trap)',
    enName: 'Cold trap',
    category: 'glassware',
    width: 145,
    height: 215,
    supportsLiquid: true,
    defaultState: { itemId: 'cold-trap', liquidLevel: 45, liquidColor: '#bae6fd', liquidOpacity: 0.6 },
  },
  {
    id: 'oil-bubbler',
    name: 'Ống sục dầu (Oil bubbler)',
    enName: 'Oil bubbler',
    category: 'glassware',
    width: 135,
    height: 195,
    supportsLiquid: true,
    supportsBubbles: true,
    defaultState: { itemId: 'oil-bubbler', liquidLevel: 40, liquidColor: '#fde047', liquidOpacity: 0.7, hasBubbles: true },
  },
  {
    id: 'pe-dropping-funnel',
    name: 'Phễu nhỏ giọt cân bằng áp suất',
    enName: 'Pressure-equalizing dropping funnel',
    category: 'glassware',
    width: 135,
    height: 230,
    supportsLiquid: true,
    supportsStopper: true,
    supportsValve: true,
    defaultState: { itemId: 'pe-dropping-funnel', liquidLevel: 60, liquidColor: '#38bdf8', liquidOpacity: 0.65, hasStopper: true, isValveOpen: false },
  },
  {
    id: 'weighing-bottle',
    name: 'Lọ cân nắp mài',
    enName: 'Ground-lid weighing bottle',
    category: 'glassware',
    width: 105,
    height: 120,
    supportsLiquid: true,
    supportsStopper: true,
    defaultState: { itemId: 'weighing-bottle', liquidLevel: 35, liquidColor: '#e2e8f0', liquidOpacity: 0.75, hasStopper: true },
  },
  {
    id: 'sample-vial',
    name: 'Lọ mẫu nắp vặn',
    enName: 'Glass sample vial (screw cap)',
    category: 'glassware',
    width: 82,
    height: 135,
    supportsLiquid: true,
    supportsStopper: true,
    defaultState: { itemId: 'sample-vial', liquidLevel: 55, liquidColor: '#f472b6', liquidOpacity: 0.65, hasStopper: true },
  },
  {
    id: 'pycnometer',
    name: 'Bình tỷ trọng (Pycnometer)',
    enName: 'Gay-Lussac pycnometer',
    category: 'glassware',
    width: 100,
    height: 160,
    supportsLiquid: true,
    supportsStopper: true,
    defaultState: { itemId: 'pycnometer', liquidLevel: 85, liquidColor: '#bae6fd', liquidOpacity: 0.65, hasStopper: true },
  },
  {
    id: 'quartz-work-tube',
    name: 'Ống phản ứng thạch anh',
    enName: 'Quartz work tube',
    category: 'glassware',
    width: 240,
    height: 56,
    supportsLiquid: false,
    defaultState: { itemId: 'quartz-work-tube', liquidLevel: 0, liquidColor: '#bae6fd' },
  },
  {
    id: 'pasteur-pipette',
    name: 'Pipet Pasteur nhỏ giọt',
    enName: 'Pasteur / Komagome pipette',
    category: 'glassware',
    width: 58,
    height: 215,
    supportsLiquid: true,
    defaultState: { itemId: 'pasteur-pipette', liquidLevel: 50, liquidColor: '#38bdf8', liquidOpacity: 0.7 },
  },

  // ==================== HEATING & HOLDING ====================
  {
    id: 'stirrer-hotplate',
    name: 'Bếp khuấy từ gia nhiệt',
    enName: 'Magnetic stirrer hotplate',
    category: 'heating',
    width: 175,
    height: 105,
    supportsLiquid: false,
    supportsFlame: true,
    defaultState: { itemId: 'stirrer-hotplate', liquidLevel: 0, liquidColor: '#bae6fd', hasFlame: true },
  },
  {
    id: 'stir-bar',
    name: 'Cá từ (Stir bar)',
    enName: 'Magnetic stir bar',
    category: 'heating',
    width: 90,
    height: 36,
    supportsLiquid: false,
    defaultState: { itemId: 'stir-bar', liquidLevel: 0, liquidColor: '#bae6fd' },
  },
  {
    id: 'heating-mantle',
    name: 'Bếp đun bình cầu',
    enName: 'Heating mantle',
    category: 'heating',
    width: 155,
    height: 115,
    supportsLiquid: false,
    supportsFlame: true,
    defaultState: { itemId: 'heating-mantle', liquidLevel: 0, liquidColor: '#bae6fd', hasFlame: true },
  },
  {
    id: 'oil-bath',
    name: 'Bể dầu gia nhiệt',
    enName: 'Oil / Water bath',
    category: 'heating',
    width: 180,
    height: 95,
    supportsLiquid: true,
    defaultState: { itemId: 'oil-bath', liquidLevel: 70, liquidColor: '#fde047', liquidOpacity: 0.7 },
  },
  {
    id: 'dewar-flask',
    name: 'Bình Dewar cách nhiệt',
    enName: 'Dewar flask',
    category: 'heating',
    width: 130,
    height: 170,
    supportsLiquid: true,
    defaultState: { itemId: 'dewar-flask', liquidLevel: 70, liquidColor: '#bae6fd', liquidOpacity: 0.6 },
  },
  {
    id: 'tube-furnace',
    name: 'Lò ống (Tube furnace)',
    enName: 'Split tube furnace',
    category: 'heating',
    width: 220,
    height: 125,
    supportsLiquid: false,
    supportsFlame: true,
    defaultState: { itemId: 'tube-furnace', liquidLevel: 0, liquidColor: '#bae6fd', hasFlame: true },
  },
  {
    id: 'joint-adapter',
    name: 'Khớp nối đổi cỡ & Kẹp mài',
    enName: 'Expansion/Reducing adapter & Joint clip',
    category: 'heating',
    width: 84,
    height: 115,
    supportsLiquid: false,
    defaultState: { itemId: 'joint-adapter', liquidLevel: 0, liquidColor: '#bae6fd' },
  },

  // ==================== GAS LINE (VAN, ĐIỀU KHIỂN, KHỚP NỐI KHÍ) ====================
  {
    id: 'mass-flow-controller',
    name: 'Bộ điều khiển lưu lượng (MFC)',
    enName: 'Mass flow controller',
    category: 'gasline',
    width: 160,
    height: 110,
    supportsLiquid: false,
    defaultState: { itemId: 'mass-flow-controller', liquidLevel: 0, liquidColor: '#bae6fd' },
  },
  {
    id: 'gas-check-valve',
    name: 'Van 1 chiều (Check valve)',
    enName: 'Gas check valve',
    category: 'gasline',
    width: 135,
    height: 68,
    supportsLiquid: false,
    defaultState: { itemId: 'gas-check-valve', liquidLevel: 0, liquidColor: '#bae6fd' },
  },
  {
    id: 'gas-needle-valve',
    name: 'Van kim tinh chỉnh',
    enName: 'Gas needle valve',
    category: 'gasline',
    width: 135,
    height: 100,
    supportsLiquid: false,
    supportsValve: true,
    defaultState: { itemId: 'gas-needle-valve', liquidLevel: 0, liquidColor: '#bae6fd', isValveOpen: true },
  },
  {
    id: 'gas-ball-valve',
    name: 'Van bi khí (Ball valve)',
    enName: 'Gas ball valve',
    category: 'gasline',
    width: 135,
    height: 92,
    supportsLiquid: false,
    supportsValve: true,
    defaultState: { itemId: 'gas-ball-valve', liquidLevel: 0, liquidColor: '#bae6fd', isValveOpen: true },
  },
  {
    id: 'safety-relief-valve',
    name: 'Van xả an toàn',
    enName: 'Spring safety relief valve',
    category: 'gasline',
    width: 120,
    height: 120,
    supportsLiquid: false,
    defaultState: { itemId: 'safety-relief-valve', liquidLevel: 0, liquidColor: '#bae6fd' },
  },
  {
    id: 'back-pressure-reg',
    name: 'Van điều áp ngược',
    enName: 'Back-pressure regulator',
    category: 'gasline',
    width: 130,
    height: 115,
    supportsLiquid: false,
    defaultState: { itemId: 'back-pressure-reg', liquidLevel: 0, liquidColor: '#bae6fd' },
  },
  {
    id: 'pressure-transducer',
    name: 'Cảm biến áp suất',
    enName: 'Pressure transducer',
    category: 'gasline',
    width: 120,
    height: 120,
    supportsLiquid: false,
    defaultState: { itemId: 'pressure-transducer', liquidLevel: 0, liquidColor: '#bae6fd' },
  },
  {
    id: 'union-cross',
    name: 'Khớp nối chữ thập 4 ngả',
    enName: 'Compression union cross',
    category: 'gasline',
    width: 130,
    height: 130,
    supportsLiquid: false,
    defaultState: { itemId: 'union-cross', liquidLevel: 0, liquidColor: '#bae6fd' },
  },
  {
    id: 'compression-reducer',
    name: 'Khớp nối giảm đường kính',
    enName: 'Compression reducer',
    category: 'gasline',
    width: 145,
    height: 62,
    supportsLiquid: false,
    defaultState: { itemId: 'compression-reducer', liquidLevel: 0, liquidColor: '#bae6fd' },
  },
  {
    id: 'gas-inlet-adapter',
    name: 'Đầu nối khí khớp mài',
    enName: 'Gas inlet adapter',
    category: 'gasline',
    width: 115,
    height: 115,
    supportsLiquid: false,
    defaultState: { itemId: 'gas-inlet-adapter', liquidLevel: 0, liquidColor: '#bae6fd' },
  },
  {
    id: 'rubber-septum',
    name: 'Màng cao su đâm kim (Septum)',
    enName: 'Rubber septum',
    category: 'gasline',
    width: 82,
    height: 76,
    supportsLiquid: false,
    defaultState: { itemId: 'rubber-septum', liquidLevel: 0, liquidColor: '#bae6fd' },
  },
  {
    id: 'sample-cylinder-2end',
    name: 'Bình lấy mẫu khí 2 đầu van',
    enName: 'Double-ended sample cylinder',
    category: 'gasline',
    width: 105,
    height: 225,
    supportsLiquid: false,
    supportsValve: true,
    defaultState: { itemId: 'sample-cylinder-2end', liquidLevel: 0, liquidColor: '#bae6fd', isValveOpen: false },
  },
]

function tube(d: string, stroke: string, innerBg: string): string {
  return (
    `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="7.2" stroke-linecap="round" stroke-linejoin="round"/>` +
    `<path d="${d}" fill="none" stroke="${innerBg}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>`
  )
}

function valveDot(cx: number, cy: number, open: boolean, stroke: string): string {
  const line = open
    ? `<line x1="${cx - 12}" y1="${cy}" x2="${cx + 12}" y2="${cy}" stroke="#16a34a" stroke-width="3" stroke-linecap="round"/>`
    : `<line x1="${cx}" y1="${cy - 12}" x2="${cx}" y2="${cy + 12}" stroke="#dc2626" stroke-width="3" stroke-linecap="round"/>`
  return `<circle cx="${cx}" cy="${cy}" r="9" fill="#e2e8f0" stroke="${stroke}" stroke-width="1.9"/>${line}`
}

export function renderReShikiFullBody(
  id: string,
  state: LabwareState,
  h: ExtraRenderHelpers,
): string | null {
  const { clipId, stroke, glassFill, innerBg, renderClippedLiquid, renderStopper } = h

  switch (id) {
    case 'vigreux-column': {
      const indents = [60, 84, 108, 132, 156, 180]
        .map(
          (y) =>
            `<path d="M 24 ${y} L 35 ${y + 6} L 24 ${y + 10}" fill="none" stroke="${stroke}" stroke-width="1.5"/>` +
            `<path d="M 52 ${y + 6} L 41 ${y + 12} L 52 ${y + 16}" fill="none" stroke="${stroke}" stroke-width="1.5"/>`,
        )
        .join('')
      return `
        <path d="M 24 20 L 24 202 L 30 222 L 46 222 L 52 202 L 52 20 Z" fill="${glassFill}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>
        <path d="M 20 20 H 56" stroke="${stroke}" stroke-width="2.2" stroke-linecap="round"/>
        ${indents}`
    }

    case 'fractionating-column': {
      const beads = Array.from({ length: 18 }, (_, i) => {
        const cx = 31 + (i % 3) * 8
        const cy = 62 + Math.floor(i / 3) * 20
        return `<circle cx="${cx}" cy="${cy}" r="3.4" fill="#e2e8f0" stroke="${stroke}" stroke-width="1"/>`
      }).join('')
      return `
        <path d="M 24 20 L 24 200 L 30 222 L 48 222 L 54 200 L 54 20 Z" fill="${glassFill}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>
        <line x1="24" y1="184" x2="54" y2="184" stroke="${stroke}" stroke-width="1.6" stroke-dasharray="3 2"/>
        ${beads}`
    }

    case 'dimroth-condenser': {
      const p = 'M 26 24 L 26 196 L 34 222 L 62 222 L 70 196 L 70 24 Z'
      const coil = [46, 66, 86, 106, 126, 146, 166]
        .map((y) => `<ellipse cx="48" cy="${y}" rx="15" ry="6" fill="none" stroke="${stroke}" stroke-width="1.7"/>`)
        .join('')
      return `
        <path d="${p}" fill="${glassFill}"/>
        ${renderClippedLiquid(clipId, { clipPath: `<path d="${p}"/>`, liqTop: 34, liqBot: 196, cx: 48, rx: 24 }, state, stroke)}
        <path d="${p}" fill="none" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>
        ${coil}
        ${tube('M 70 42 L 90 42', stroke, innerBg)}
        ${tube('M 70 180 L 90 180', stroke, innerBg)}`
    }

    case 'claisen-adapter':
      return `
        ${tube('M 48 20 L 48 160', stroke, innerBg)}
        ${tube('M 48 112 Q 48 80 78 68 L 104 68 L 104 20', stroke, innerBg)}
        ${tube('M 104 68 L 136 92', stroke, innerBg)}`

    case 'distillation-head':
      return `
        ${tube('M 42 20 L 42 142', stroke, innerBg)}
        ${tube('M 42 66 L 140 116', stroke, innerBg)}`

    case 'cow-receiver':
      return `
        ${tube('M 20 26 L 75 68', stroke, innerBg)}
        ${tube('M 75 68 L 36 134', stroke, innerBg)}
        ${tube('M 75 68 L 75 138', stroke, innerBg)}
        ${tube('M 75 68 L 114 134', stroke, innerBg)}
        <circle cx="75" cy="68" r="18" fill="${glassFill}" stroke="${stroke}" stroke-width="2.2"/>`

    case 'vacuum-adapter':
      return `
        ${tube('M 26 22 L 74 72 L 74 134', stroke, innerBg)}
        ${tube('M 74 72 L 134 72', stroke, innerBg)}`

    case 'thermometer': {
      const lvl = Math.max(5, Math.min(100, Number(state.liquidLevel) || 55))
      const yTop = Math.round(188 - (lvl / 100) * 150)
      const ticks = Array.from({ length: 12 }, (_, i) => {
        const y = 38 + i * 12
        return `<line x1="30" y1="${y}" x2="${i % 2 === 0 ? 40 : 36}" y2="${y}" stroke="${stroke}" stroke-width="1.2"/>`
      }).join('')
      return `
        <rect x="20" y="16" width="14" height="184" rx="7" fill="${glassFill}" stroke="${stroke}" stroke-width="2"/>
        <circle cx="27" cy="206" r="11" fill="${state.liquidColor || '#ef4444'}" stroke="${stroke}" stroke-width="2"/>
        <line x1="27" y1="196" x2="27" y2="${yTop}" stroke="${state.liquidColor || '#ef4444'}" stroke-width="4" stroke-linecap="round"/>
        ${ticks}`
    }

    case 'thermometer-adapter':
      return `
        <rect x="24" y="14" width="24" height="16" rx="3" fill="#475569" stroke="${stroke}" stroke-width="2"/>
        <path d="M 20 30 L 52 30 L 46 98 L 26 98 Z" fill="${glassFill}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>`

    case 'chrom-column': {
      const p = 'M 26 20 L 26 178 L 36 196 L 46 196 L 56 178 L 56 20 Z'
      return `
        <path d="${p}" fill="${glassFill}"/>
        ${renderClippedLiquid(clipId, { clipPath: `<path d="${p}"/>`, liqTop: 32, liqBot: 178, cx: 41, rx: 16 }, state, stroke)}
        <path d="M 22 18 L 26 20 L 26 178 L 36 196 L 36 238 L 41 244 L 46 238 L 46 196 L 56 178 L 56 20 L 60 18" fill="none" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>
        <line x1="26" y1="172" x2="56" y2="172" stroke="${stroke}" stroke-width="2" stroke-dasharray="3 2"/>
        ${valveDot(41, 208, Boolean(state.isValveOpen), stroke)}`
    }

    case 'pear-flask': {
      const p = 'M 48 30 L 48 68 C 20 88 22 134 60 170 C 98 134 100 88 72 68 L 72 30 Z'
      return `
        <path d="${p}" fill="${glassFill}"/>
        ${renderClippedLiquid(clipId, { clipPath: `<path d="${p}"/>`, liqTop: 74, liqBot: 170, cx: 60, rx: 40 }, state, stroke)}
        ${state.hasStopper ? renderStopper(60, 12, 28, 22, 20, stroke) : ''}
        <path d="${p}" fill="none" stroke="${stroke}" stroke-width="2.3" stroke-linejoin="round"/>`
    }

    case 'schlenk-flask': {
      const p = 'M 54 34 L 54 80 A 46 46 0 1 0 82 80 L 82 34 Z'
      return `
        <path d="${p}" fill="${glassFill}"/>
        ${renderClippedLiquid(clipId, { clipPath: `<path d="${p}"/>`, liqTop: 84, liqBot: 172, cx: 68, rx: 47 }, state, stroke)}
        ${state.hasStopper ? renderStopper(68, 14, 30, 22, 22, stroke) : ''}
        <path d="M 50 32 L 54 35 L 54 80 A 46 46 0 1 0 82 80 L 82 35 L 86 32" fill="none" stroke="${stroke}" stroke-width="2.3" stroke-linejoin="round"/>
        ${tube('M 82 54 L 152 54', stroke, innerBg)}
        ${valveDot(116, 54, state.isValveOpen !== false, stroke)}`
    }

    case 'schlenk-tube': {
      const p = 'M 26 32 L 26 172 A 16 16 0 0 0 58 172 L 58 32 Z'
      return `
        <path d="${p}" fill="${glassFill}"/>
        ${renderClippedLiquid(clipId, { clipPath: `<path d="${p}"/>`, liqTop: 42, liqBot: 188, cx: 42, rx: 17 }, state, stroke)}
        ${state.hasStopper ? renderStopper(42, 12, 34, 26, 22, stroke) : ''}
        <path d="${p}" fill="none" stroke="${stroke}" stroke-width="2.3" stroke-linejoin="round"/>
        ${tube('M 58 56 L 116 56', stroke, innerBg)}
        ${valveDot(86, 56, state.isValveOpen !== false, stroke)}`
    }

    case 'cold-trap': {
      const p = 'M 42 52 L 42 182 A 30 30 0 0 0 102 182 L 102 52 Z'
      return `
        <path d="${p}" fill="${glassFill}"/>
        ${renderClippedLiquid(clipId, { clipPath: `<path d="${p}"/>`, liqTop: 64, liqBot: 212, cx: 72, rx: 31 }, state, stroke)}
        <path d="${p}" fill="none" stroke="${stroke}" stroke-width="2.3" stroke-linejoin="round"/>
        ${tube('M 14 26 L 72 26 L 72 178', stroke, innerBg)}
        ${tube('M 102 74 L 134 74', stroke, innerBg)}`
    }

    case 'oil-bubbler': {
      const p = 'M 40 56 L 40 166 A 26 26 0 0 0 92 166 L 92 56 Z'
      return `
        <path d="${p}" fill="${glassFill}"/>
        ${renderClippedLiquid(clipId, { clipPath: `<path d="${p}"/>`, liqTop: 68, liqBot: 192, cx: 66, rx: 27 }, state, stroke)}
        <path d="${p}" fill="none" stroke="${stroke}" stroke-width="2.3" stroke-linejoin="round"/>
        ${tube('M 12 28 L 66 28 L 66 168', stroke, innerBg)}
        ${tube('M 92 78 L 126 78', stroke, innerBg)}`
    }

    case 'pe-dropping-funnel': {
      const p = 'M 54 34 L 54 52 C 34 60 34 114 58 140 L 72 140 C 96 114 96 60 76 52 L 76 34 Z'
      return `
        <path d="${p}" fill="${glassFill}"/>
        ${renderClippedLiquid(clipId, { clipPath: `<path d="${p}"/>`, liqTop: 56, liqBot: 140, cx: 65, rx: 32 }, state, stroke)}
        ${state.hasStopper ? renderStopper(65, 14, 24, 18, 22, stroke) : ''}
        ${tube('M 76 44 L 116 44 L 116 174 L 72 174', stroke, innerBg)}
        <path d="M 50 32 L 54 34 L 54 52 C 34 60 34 114 58 140 L 58 212 L 72 202 L 72 140 C 96 114 96 60 76 52 L 76 34 L 80 32" fill="none" stroke="${stroke}" stroke-width="2.3" stroke-linejoin="round"/>
        ${valveDot(65, 162, Boolean(state.isValveOpen), stroke)}`
    }

    case 'weighing-bottle': {
      const p = 'M 22 36 L 22 104 Q 22 110 30 110 L 75 110 Q 83 110 83 104 L 83 36 Z'
      return `
        <path d="${p}" fill="${glassFill}"/>
        ${renderClippedLiquid(clipId, { clipPath: `<path d="${p}"/>`, liqTop: 44, liqBot: 110, cx: 52.5, rx: 32 }, state, stroke)}
        ${state.hasStopper ? `<rect x="18" y="22" width="69" height="14" rx="4" fill="#cbd5e1" stroke="${stroke}" stroke-width="2"/><circle cx="52.5" cy="14" r="7" fill="#cbd5e1" stroke="${stroke}" stroke-width="1.8"/>` : ''}
        <path d="${p}" fill="none" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>`
    }

    case 'sample-vial': {
      const p = 'M 20 40 L 20 118 Q 20 124 27 124 L 55 124 Q 62 124 62 118 L 62 40 Z'
      return `
        <path d="${p}" fill="${glassFill}"/>
        ${renderClippedLiquid(clipId, { clipPath: `<path d="${p}"/>`, liqTop: 46, liqBot: 124, cx: 41, rx: 22 }, state, stroke)}
        ${state.hasStopper ? `<rect x="22" y="16" width="38" height="20" rx="3" fill="#334155" stroke="${stroke}" stroke-width="1.8"/>` : ''}
        <path d="${p}" fill="none" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>`
    }

    case 'pycnometer': {
      const p = 'M 42 36 L 42 64 C 18 76 16 116 24 142 Q 26 148 34 148 L 66 148 Q 74 148 76 142 C 84 116 82 76 58 64 L 58 36 Z'
      return `
        <path d="${p}" fill="${glassFill}"/>
        ${renderClippedLiquid(clipId, { clipPath: `<path d="${p}"/>`, liqTop: 42, liqBot: 148, cx: 50, rx: 32 }, state, stroke)}
        ${state.hasStopper ? `<rect x="44" y="14" width="12" height="24" rx="2" fill="#cbd5e1" stroke="${stroke}" stroke-width="1.8"/><line x1="50" y1="14" x2="50" y2="38" stroke="${stroke}" stroke-width="1"/>` : ''}
        <path d="${p}" fill="none" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>`
    }

    case 'quartz-work-tube':
      return `
        <rect x="14" y="16" width="212" height="24" rx="2" fill="${glassFill}" stroke="${stroke}" stroke-width="2.3"/>
        <line x1="22" y1="22" x2="218" y2="22" stroke="${stroke}" stroke-width="0.9" stroke-opacity="0.35"/>`

    case 'pasteur-pipette': {
      const p = 'M 24 58 L 24 134 L 28 202 L 30 202 L 34 134 L 34 58 Z'
      return `
        <path d="${p}" fill="${glassFill}"/>
        ${renderClippedLiquid(clipId, { clipPath: `<path d="${p}"/>`, liqTop: 64, liqBot: 202, cx: 29, rx: 8 }, state, stroke)}
        <path d="${p}" fill="none" stroke="${stroke}" stroke-width="2" stroke-linejoin="round"/>
        <path d="M 18 58 C 16 26 22 14 29 14 C 36 14 42 26 40 58 Z" fill="#f97316" fill-opacity="0.85" stroke="${stroke}" stroke-width="2"/>`
    }

    // ==================== HEATING & HOLDING ====================
    case 'stirrer-hotplate':
      return `
        <rect x="18" y="16" width="139" height="14" rx="3" fill="${state.hasFlame ? '#f97316' : '#cbd5e1'}" stroke="${stroke}" stroke-width="2.2"/>
        <path d="M 14 30 L 161 30 L 154 92 L 21 92 Z" fill="#e2e8f0" stroke="${stroke}" stroke-width="2.3" stroke-linejoin="round"/>
        <circle cx="52" cy="64" r="11" fill="#ffffff" stroke="${stroke}" stroke-width="2"/>
        <circle cx="122" cy="64" r="11" fill="#ffffff" stroke="${stroke}" stroke-width="2"/>
        <line x1="52" y1="64" x2="58" y2="57" stroke="${stroke}" stroke-width="2"/>
        <line x1="122" y1="64" x2="128" y2="57" stroke="#dc2626" stroke-width="2"/>`

    case 'stir-bar':
      return `<rect x="12" y="10" width="66" height="16" rx="8" fill="#ffffff" stroke="${stroke}" stroke-width="2.2"/><line x1="45" y1="10" x2="45" y2="26" stroke="${stroke}" stroke-width="1.4"/>`

    case 'heating-mantle':
      return `
        <path d="M 18 28 C 18 96 42 104 77.5 104 C 113 104 137 96 137 28 Z" fill="#cbd5e1" stroke="${stroke}" stroke-width="2.3"/>
        <path d="M 32 28 C 32 76 50 84 77.5 84 C 105 84 123 76 123 28 Z" fill="${state.hasFlame ? '#fed7aa' : '#f1f5f9'}" stroke="${stroke}" stroke-width="1.8"/>
        <circle cx="77.5" cy="94" r="5" fill="${state.hasFlame ? '#ef4444' : '#64748b'}"/>`

    case 'oil-bath': {
      const p = 'M 18 20 L 22 76 Q 24 84 34 84 L 146 84 Q 156 84 158 76 L 162 20 Z'
      return `
        <path d="${p}" fill="${glassFill}"/>
        ${renderClippedLiquid(clipId, { clipPath: `<path d="${p}"/>`, liqTop: 26, liqBot: 84, cx: 90, rx: 74 }, state, stroke)}
        <path d="${p}" fill="none" stroke="${stroke}" stroke-width="2.4" stroke-linejoin="round"/>`
    }

    case 'dewar-flask': {
      const p = 'M 30 22 L 30 144 Q 30 152 40 152 L 90 152 Q 100 152 100 144 L 100 22 Z'
      return `
        <rect x="18" y="18" width="94" height="142" rx="10" fill="#cbd5e1" stroke="${stroke}" stroke-width="2.3"/>
        <path d="${p}" fill="${glassFill}"/>
        ${renderClippedLiquid(clipId, { clipPath: `<path d="${p}"/>`, liqTop: 28, liqBot: 152, cx: 65, rx: 36 }, state, stroke)}
        <path d="${p}" fill="none" stroke="${stroke}" stroke-width="2" stroke-linejoin="round"/>`
    }

    case 'tube-furnace':
      return `
        <rect x="28" y="18" width="164" height="88" rx="8" fill="#cbd5e1" stroke="${stroke}" stroke-width="2.4"/>
        <rect x="10" y="52" width="200" height="20" fill="${glassFill}" stroke="${stroke}" stroke-width="2"/>
        <rect x="44" y="30" width="132" height="16" rx="3" fill="${state.hasFlame ? '#fb923c' : '#94a3b8'}" stroke="${stroke}" stroke-width="1.5"/>
        <rect x="44" y="78" width="132" height="16" rx="3" fill="${state.hasFlame ? '#fb923c' : '#94a3b8'}" stroke="${stroke}" stroke-width="1.5"/>`

    case 'joint-adapter':
      return `
        <path d="M 22 16 L 62 16 L 54 56 L 50 98 L 34 98 L 30 56 Z" fill="${glassFill}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>
        <rect x="20" y="48" width="44" height="12" rx="4" fill="#ef4444" fill-opacity="0.85" stroke="${stroke}" stroke-width="1.8"/>`

    // ==================== GAS LINE ====================
    case 'mass-flow-controller':
      return `
        ${tube('M 10 86 L 150 86', stroke, innerBg)}
        <rect x="36" y="18" width="88" height="62" rx="6" fill="#e2e8f0" stroke="${stroke}" stroke-width="2.3"/>
        <rect x="46" y="28" width="68" height="22" rx="3" fill="#0f172a"/>
        <text x="80" y="43" text-anchor="middle" font-family="monospace" font-size="11" fill="#4ade80">MFC</text>
        <text x="80" y="70" text-anchor="middle" font-family="Times New Roman, serif" font-size="10" fill="${stroke}">sccm</text>`

    case 'gas-check-valve':
      return `
        ${tube('M 10 34 L 125 34', stroke, innerBg)}
        <rect x="42" y="18" width="51" height="32" rx="4" fill="#e2e8f0" stroke="${stroke}" stroke-width="2.1"/>
        <polygon points="56,24 56,44 76,34" fill="${stroke}"/>
        <line x1="78" y1="24" x2="78" y2="44" stroke="${stroke}" stroke-width="2.4"/>`

    case 'gas-needle-valve':
      return `
        ${tube('M 10 68 L 125 68', stroke, innerBg)}
        <polygon points="46,54 46,82 67.5,68" fill="#cbd5e1" stroke="${stroke}" stroke-width="2"/>
        <polygon points="89,54 89,82 67.5,68" fill="#cbd5e1" stroke="${stroke}" stroke-width="2"/>
        <line x1="67.5" y1="68" x2="67.5" y2="28" stroke="${stroke}" stroke-width="3"/>
        <rect x="48" y="16" width="39" height="12" rx="4" fill="${state.isValveOpen !== false ? '#16a34a' : '#dc2626'}" stroke="${stroke}" stroke-width="1.8"/>`

    case 'gas-ball-valve':
      return `
        ${tube('M 10 56 L 125 56', stroke, innerBg)}
        <circle cx="67.5" cy="56" r="14" fill="#cbd5e1" stroke="${stroke}" stroke-width="2.2"/>
        ${valveDot(67.5, 56, state.isValveOpen !== false, stroke)}
        <line x1="67.5" y1="42" x2="67.5" y2="20" stroke="${stroke}" stroke-width="3"/>
        <line x1="67.5" y1="20" x2="${state.isValveOpen !== false ? 96 : 67.5}" y2="${state.isValveOpen !== false ? 20 : 8}" stroke="${state.isValveOpen !== false ? '#16a34a' : '#dc2626'}" stroke-width="4" stroke-linecap="round"/>`

    case 'safety-relief-valve':
      return `
        ${tube('M 14 88 L 106 88', stroke, innerBg)}
        ${tube('M 60 88 L 60 22', stroke, innerBg)}
        <path d="M 48 56 L 72 48 L 48 40 L 72 32" fill="none" stroke="#dc2626" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
        <polygon points="48,22 72,22 60,10" fill="#dc2626" stroke="${stroke}" stroke-width="1.6"/>`

    case 'back-pressure-reg':
      return `
        ${tube('M 12 78 L 118 78', stroke, innerBg)}
        <path d="M 38 78 C 38 40 92 40 92 78 Z" fill="#cbd5e1" stroke="${stroke}" stroke-width="2.2"/>
        <rect x="52" y="20" width="26" height="22" rx="3" fill="#475569" stroke="${stroke}" stroke-width="2"/>
        <text x="65" y="68" text-anchor="middle" font-family="Times New Roman, serif" font-size="11" font-weight="bold" fill="${stroke}">BPR</text>`

    case 'pressure-transducer':
      return `
        ${tube('M 12 94 L 108 94', stroke, innerBg)}
        <rect x="42" y="34" width="36" height="46" rx="4" fill="#e2e8f0" stroke="${stroke}" stroke-width="2.2"/>
        <line x1="60" y1="94" x2="60" y2="80" stroke="${stroke}" stroke-width="4"/>
        <text x="60" y="62" text-anchor="middle" font-family="Times New Roman, serif" font-size="14" font-weight="bold" fill="${stroke}">PT</text>
        <path d="M 60 34 L 60 16 L 88 16" fill="none" stroke="${stroke}" stroke-width="1.8" stroke-dasharray="3 2"/>`

    case 'union-cross':
      return (
        tube('M 14 65 L 116 65', stroke, innerBg) +
        tube('M 65 14 L 65 116', stroke, innerBg) +
        `<rect x="53" y="53" width="24" height="24" rx="3" fill="#cbd5e1" stroke="${stroke}" stroke-width="2"/>`
      )

    case 'compression-reducer':
      return `
        <rect x="12" y="18" width="52" height="26" fill="${glassFill}" stroke="${stroke}" stroke-width="2.2"/>
        <polygon points="64,18 92,24 92,38 64,44" fill="#cbd5e1" stroke="${stroke}" stroke-width="2.2"/>
        <rect x="92" y="24" width="42" height="14" fill="${glassFill}" stroke="${stroke}" stroke-width="2.2"/>`

    case 'gas-inlet-adapter':
      return `
        <path d="M 38 62 L 68 62 L 62 104 L 44 104 Z" fill="${glassFill}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>
        ${tube('M 53 62 L 53 32 Q 53 22 64 22 L 104 22', stroke, innerBg)}`

    case 'rubber-septum':
      return `
        <path d="M 16 24 Q 41 12 66 24 L 66 36 L 56 36 L 52 64 L 30 64 L 26 36 L 16 36 Z" fill="#b45309" fill-opacity="0.85" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>
        <line x1="26" y1="36" x2="56" y2="36" stroke="${stroke}" stroke-width="1.6"/>`

    case 'sample-cylinder-2end':
      return `
        ${tube('M 52.5 10 L 52.5 48', stroke, innerBg)}
        ${tube('M 52.5 178 L 52.5 216', stroke, innerBg)}
        <rect x="24" y="48" width="57" height="130" rx="22" fill="#cbd5e1" stroke="${stroke}" stroke-width="2.4"/>
        ${valveDot(52.5, 28, Boolean(state.isValveOpen), stroke)}
        ${valveDot(52.5, 198, Boolean(state.isValveOpen), stroke)}`

    default:
      return null
  }
}

/**
 * Bộ mở rộng Dụng cụ thí nghiệm kiểu ReShiki:
 * - Nhóm Glassware (Thủy tinh): 20 dụng cụ chuyên dụng (bình cầu 2/3 cổ, bình Wurtz, Büchner, Drechsel, Kipp,
 *   ống sinh hàn Liebig/Allihn, phễu Büchner/nhỏ giọt/Thistle, chậu nước, đĩa petri, ống chữ U, bình hút ẩm...).
 * - Nhóm Gas line (Đường dẫn khí & Hệ thống khí): 16 dụng cụ (ống thẳng, U ngược, chữ T/Y, vuốt nhọn, ống mềm,
 *   khóa 1 chiều/3 ngả, đồng hồ áp suất, bình khí nén, ống hút ẩm, xy-lanh thu khí, bóng thu khí, nút 1/2 lỗ).
 */
import type { LabwareDef, LabwareState } from './labwareEngine'

export const EXTRA_LABWARE_DEFS: LabwareDef[] = [
  // ==================== GLASSWARE (THỦY TINH) ====================
  {
    id: 'flat-flask',
    name: 'Bình cầu đáy bằng',
    enName: 'Flat-bottom flask',
    category: 'glassware',
    width: 140,
    height: 180,
    supportsLiquid: true,
    supportsBubbles: true,
    supportsStopper: true,
    defaultState: { itemId: 'flat-flask', liquidLevel: 48, liquidColor: '#38bdf8', liquidOpacity: 0.65 },
  },
  {
    id: 'two-neck-flask',
    name: 'Bình cầu 2 cổ',
    enName: 'Two-neck round-bottom flask',
    category: 'glassware',
    width: 155,
    height: 185,
    supportsLiquid: true,
    supportsBubbles: true,
    supportsStopper: true,
    defaultState: { itemId: 'two-neck-flask', liquidLevel: 45, liquidColor: '#f59e0b', liquidOpacity: 0.65 },
  },
  {
    id: 'three-neck-flask',
    name: 'Bình cầu 3 cổ',
    enName: 'Three-neck round-bottom flask',
    category: 'glassware',
    width: 170,
    height: 185,
    supportsLiquid: true,
    supportsBubbles: true,
    supportsStopper: true,
    defaultState: { itemId: 'three-neck-flask', liquidLevel: 45, liquidColor: '#a855f7', liquidOpacity: 0.65 },
  },
  {
    id: 'distillation-flask',
    name: 'Bình cầu có nhánh (Wurtz)',
    enName: 'Distillation / Wurtz flask',
    category: 'glassware',
    width: 175,
    height: 190,
    supportsLiquid: true,
    supportsBubbles: true,
    supportsStopper: true,
    defaultState: { itemId: 'distillation-flask', liquidLevel: 45, liquidColor: '#38bdf8', liquidOpacity: 0.65, hasStopper: true },
  },
  {
    id: 'filter-flask',
    name: 'Bình tam giác có nhánh hút',
    enName: 'Filter / Buchner flask',
    category: 'glassware',
    width: 165,
    height: 175,
    supportsLiquid: true,
    supportsBubbles: true,
    supportsStopper: true,
    defaultState: { itemId: 'filter-flask', liquidLevel: 40, liquidColor: '#bae6fd', liquidOpacity: 0.7 },
  },
  {
    id: 'gas-wash-bottle',
    name: 'Bình rửa khí (Drechsel)',
    enName: 'Gas washing bottle',
    category: 'glassware',
    width: 155,
    height: 205,
    supportsLiquid: true,
    supportsBubbles: true,
    defaultState: { itemId: 'gas-wash-bottle', liquidLevel: 55, liquidColor: '#38bdf8', liquidOpacity: 0.6, hasBubbles: true },
  },
  {
    id: 'kipp-apparatus',
    name: 'Bình Kipp điều chế khí',
    enName: "Kipp's apparatus",
    category: 'glassware',
    width: 160,
    height: 245,
    supportsLiquid: true,
    supportsBubbles: true,
    supportsValve: true,
    defaultState: { itemId: 'kipp-apparatus', liquidLevel: 50, liquidColor: '#bae6fd', liquidOpacity: 0.65, isValveOpen: true },
  },
  {
    id: 'gas-jar',
    name: 'Bình thu khí có nắp mài',
    enName: 'Gas jar',
    category: 'glassware',
    width: 115,
    height: 185,
    supportsLiquid: true,
    supportsStopper: true,
    defaultState: { itemId: 'gas-jar', liquidLevel: 35, liquidColor: '#fde047', liquidOpacity: 0.55, hasStopper: true },
  },
  {
    id: 'liebig-condenser',
    name: 'Ống sinh hàn thẳng (Liebig)',
    enName: 'Liebig condenser',
    category: 'glassware',
    width: 240,
    height: 88,
    supportsLiquid: true,
    defaultState: { itemId: 'liebig-condenser', liquidLevel: 80, liquidColor: '#bae6fd', liquidOpacity: 0.5 },
  },
  {
    id: 'allihn-condenser',
    name: 'Ống sinh hàn bầu (Allihn)',
    enName: 'Allihn / Graham condenser',
    category: 'glassware',
    width: 240,
    height: 92,
    supportsLiquid: true,
    defaultState: { itemId: 'allihn-condenser', liquidLevel: 80, liquidColor: '#bae6fd', liquidOpacity: 0.5 },
  },
  {
    id: 'buchner-funnel',
    name: 'Phễu lọc Büchner',
    enName: 'Buchner funnel',
    category: 'glassware',
    width: 120,
    height: 165,
    supportsLiquid: false,
    defaultState: { itemId: 'buchner-funnel', liquidLevel: 0, liquidColor: '#bae6fd' },
  },
  {
    id: 'dropping-funnel',
    name: 'Phễu nhỏ giọt có khóa',
    enName: 'Dropping / Addition funnel',
    category: 'glassware',
    width: 110,
    height: 225,
    supportsLiquid: true,
    supportsStopper: true,
    supportsValve: true,
    defaultState: { itemId: 'dropping-funnel', liquidLevel: 60, liquidColor: '#f59e0b', liquidOpacity: 0.65, hasStopper: true, isValveOpen: false },
  },
  {
    id: 'thistle-funnel',
    name: 'Phễu cuống dài (Thistle)',
    enName: 'Thistle funnel',
    category: 'glassware',
    width: 80,
    height: 220,
    supportsLiquid: false,
    defaultState: { itemId: 'thistle-funnel', liquidLevel: 0, liquidColor: '#bae6fd' },
  },
  {
    id: 'petri-dish',
    name: 'Đĩa petri',
    enName: 'Petri dish',
    category: 'glassware',
    width: 150,
    height: 70,
    supportsLiquid: true,
    defaultState: { itemId: 'petri-dish', liquidLevel: 55, liquidColor: '#4ade80', liquidOpacity: 0.6 },
  },
  {
    id: 'pneumatic-trough',
    name: 'Chậu thủy tinh / Chậu nước',
    enName: 'Pneumatic trough',
    category: 'glassware',
    width: 210,
    height: 110,
    supportsLiquid: true,
    supportsBubbles: true,
    defaultState: { itemId: 'pneumatic-trough', liquidLevel: 65, liquidColor: '#bae6fd', liquidOpacity: 0.65 },
  },
  {
    id: 'watch-glass',
    name: 'Mặt kính đồng hồ',
    enName: 'Watch glass',
    category: 'glassware',
    width: 145,
    height: 60,
    supportsLiquid: false,
    defaultState: { itemId: 'watch-glass', liquidLevel: 0, liquidColor: '#bae6fd' },
  },
  {
    id: 'side-arm-tube',
    name: 'Ống nghiệm có nhánh',
    enName: 'Side-arm test tube',
    category: 'glassware',
    width: 120,
    height: 195,
    supportsLiquid: true,
    supportsBubbles: true,
    supportsStopper: true,
    defaultState: { itemId: 'side-arm-tube', liquidLevel: 45, liquidColor: '#4ade80', liquidOpacity: 0.65, hasStopper: true },
  },
  {
    id: 'mortar-pestle',
    name: 'Cối chày sứ',
    enName: 'Mortar & pestle',
    category: 'glassware',
    width: 145,
    height: 120,
    supportsLiquid: false,
    defaultState: { itemId: 'mortar-pestle', liquidLevel: 0, liquidColor: '#bae6fd' },
  },
  {
    id: 'u-tube',
    name: 'Ống chữ U',
    enName: 'U-tube',
    category: 'glassware',
    width: 135,
    height: 185,
    supportsLiquid: true,
    supportsBubbles: true,
    defaultState: { itemId: 'u-tube', liquidLevel: 55, liquidColor: '#38bdf8', liquidOpacity: 0.65 },
  },
  {
    id: 'desiccator',
    name: 'Bình hút ẩm',
    enName: 'Desiccator',
    category: 'glassware',
    width: 155,
    height: 175,
    supportsLiquid: false,
    supportsStopper: true,
    defaultState: { itemId: 'desiccator', liquidLevel: 0, liquidColor: '#bae6fd', hasStopper: true },
  },

  // ==================== GAS LINE (ĐƯỜNG DẪN KHÍ & PHỤ KIỆN) ====================
  {
    id: 'straight-tube',
    name: 'Ống dẫn khí thẳng',
    enName: 'Straight gas tube',
    category: 'gasline',
    width: 190,
    height: 44,
    supportsLiquid: false,
    defaultState: { itemId: 'straight-tube', liquidLevel: 0, liquidColor: '#bae6fd' },
  },
  {
    id: 'u-bend-tube',
    name: 'Ống cong chữ U ngược',
    enName: 'U-bend / Bridge tube',
    category: 'gasline',
    width: 165,
    height: 135,
    supportsLiquid: false,
    defaultState: { itemId: 'u-bend-tube', liquidLevel: 0, liquidColor: '#bae6fd' },
  },
  {
    id: 't-connector',
    name: 'Ống chia nhánh chữ T',
    enName: 'T-connector',
    category: 'gasline',
    width: 140,
    height: 110,
    supportsLiquid: false,
    defaultState: { itemId: 't-connector', liquidLevel: 0, liquidColor: '#bae6fd' },
  },
  {
    id: 'y-connector',
    name: 'Ống chia nhánh chữ Y',
    enName: 'Y-connector',
    category: 'gasline',
    width: 130,
    height: 135,
    supportsLiquid: false,
    defaultState: { itemId: 'y-connector', liquidLevel: 0, liquidColor: '#bae6fd' },
  },
  {
    id: 'jet-nozzle',
    name: 'Ống dẫn khí vuốt nhọn',
    enName: 'Jet / Nozzle tip',
    category: 'gasline',
    width: 165,
    height: 54,
    supportsLiquid: false,
    defaultState: { itemId: 'jet-nozzle', liquidLevel: 0, liquidColor: '#bae6fd' },
  },
  {
    id: 'flex-tubing',
    name: 'Dây dẫn cao su mềm',
    enName: 'Flexible rubber tubing',
    category: 'gasline',
    width: 200,
    height: 100,
    supportsLiquid: false,
    defaultState: { itemId: 'flex-tubing', liquidLevel: 0, liquidColor: '#bae6fd' },
  },
  {
    id: 'stopcock-1way',
    name: 'Khóa thủy tinh 1 chiều',
    enName: '1-way stopcock',
    category: 'gasline',
    width: 140,
    height: 84,
    supportsLiquid: false,
    supportsValve: true,
    defaultState: { itemId: 'stopcock-1way', liquidLevel: 0, liquidColor: '#bae6fd', isValveOpen: true },
  },
  {
    id: 'stopcock-3way',
    name: 'Khóa 3 ngả',
    enName: '3-way stopcock',
    category: 'gasline',
    width: 145,
    height: 120,
    supportsLiquid: false,
    supportsValve: true,
    defaultState: { itemId: 'stopcock-3way', liquidLevel: 0, liquidColor: '#bae6fd', isValveOpen: true },
  },
  {
    id: 'pressure-gauge',
    name: 'Van giảm áp / Đồng hồ áp suất',
    enName: 'Pressure regulator & gauge',
    category: 'gasline',
    width: 130,
    height: 135,
    supportsLiquid: false,
    defaultState: { itemId: 'pressure-gauge', liquidLevel: 0, liquidColor: '#bae6fd' },
  },
  {
    id: 'gas-cylinder',
    name: 'Bình khí nén',
    enName: 'Gas cylinder',
    category: 'gasline',
    width: 105,
    height: 235,
    supportsLiquid: false,
    defaultState: { itemId: 'gas-cylinder', liquidLevel: 0, liquidColor: '#bae6fd' },
  },
  {
    id: 'drying-tube-straight',
    name: 'Ống hút ẩm thẳng',
    enName: 'Straight drying tube',
    category: 'gasline',
    width: 205,
    height: 76,
    supportsLiquid: false,
    defaultState: { itemId: 'drying-tube-straight', liquidLevel: 0, liquidColor: '#bae6fd' },
  },
  {
    id: 'drying-tube-u',
    name: 'Ống hút ẩm chữ U',
    enName: 'U-shaped drying tube',
    category: 'gasline',
    width: 145,
    height: 175,
    supportsLiquid: false,
    defaultState: { itemId: 'drying-tube-u', liquidLevel: 0, liquidColor: '#bae6fd' },
  },
  {
    id: 'gas-syringe',
    name: 'Xy-lanh thu khí',
    enName: 'Gas syringe',
    category: 'gasline',
    width: 245,
    height: 82,
    supportsLiquid: true,
    sliderLabel: 'Pít-tông',
    defaultState: { itemId: 'gas-syringe', liquidLevel: 45, liquidColor: '#bae6fd', liquidOpacity: 0.45 },
  },
  {
    id: 'gas-balloon',
    name: 'Quả bóng thu khí',
    enName: 'Gas balloon',
    category: 'gasline',
    width: 120,
    height: 165,
    supportsLiquid: true,
    sliderLabel: 'Độ căng',
    defaultState: { itemId: 'gas-balloon', liquidLevel: 70, liquidColor: '#f472b6', liquidOpacity: 0.72 },
  },
  {
    id: 'stopper-1hole',
    name: 'Nút cao su 1 lỗ',
    enName: '1-hole rubber stopper',
    category: 'gasline',
    width: 90,
    height: 74,
    supportsLiquid: false,
    defaultState: { itemId: 'stopper-1hole', liquidLevel: 0, liquidColor: '#bae6fd' },
  },
  {
    id: 'stopper-2hole',
    name: 'Nút cao su 2 lỗ',
    enName: '2-hole rubber stopper',
    category: 'gasline',
    width: 96,
    height: 74,
    supportsLiquid: false,
    defaultState: { itemId: 'stopper-2hole', liquidLevel: 0, liquidColor: '#bae6fd' },
  },
]

export interface ExtraRenderHelpers {
  clipId: string
  stroke: string
  glassFill: string
  innerBg: string
  renderClippedLiquid: (
    clipId: string,
    geom: { clipPath: string; liqTop: number; liqBot: number; cx: number; rx: number },
    state: LabwareState,
    stroke: string,
  ) => string
  renderStopper: (cx: number, yTop: number, wTop: number, wBot: number, h: number, stroke: string) => string
}

function renderTubePath(d: string, stroke: string, innerBg: string): string {
  return (
    `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="7.5" stroke-linecap="round" stroke-linejoin="round"/>` +
    `<path d="${d}" fill="none" stroke="${innerBg}" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>`
  )
}

function renderValvePlug(cx: number, cy: number, open: boolean, stroke: string): string {
  const handle = open
    ? `<line x1="${cx - 14}" y1="${cy}" x2="${cx + 14}" y2="${cy}" stroke="#16a34a" stroke-width="3.2" stroke-linecap="round"/>`
    : `<line x1="${cx}" y1="${cy - 14}" x2="${cx}" y2="${cy + 14}" stroke="#dc2626" stroke-width="3.2" stroke-linecap="round"/>`
  return `<circle cx="${cx}" cy="${cy}" r="10" fill="#e2e8f0" stroke="${stroke}" stroke-width="2"/>${handle}`
}

export function renderExtraLabwareBody(
  id: string,
  state: LabwareState,
  h: ExtraRenderHelpers,
): string | null {
  const { clipId, stroke, glassFill, innerBg, renderClippedLiquid, renderStopper } = h

  switch (id) {
    case 'flat-flask': {
      const p = 'M 56 32 L 56 76 C 24 88 18 128 36 160 L 104 160 C 122 128 116 88 84 76 L 84 32 Z'
      return `
        <path d="${p}" fill="${glassFill}"/>
        ${renderClippedLiquid(clipId, { clipPath: `<path d="${p}"/>`, liqTop: 78, liqBot: 160, cx: 70, rx: 48 }, state, stroke)}
        ${state.hasStopper ? renderStopper(70, 12, 32, 24, 22, stroke) : ''}
        <path d="M 51 30 L 56 33 L 56 76 C 24 88 18 128 36 160 L 104 160 C 122 128 116 88 84 76 L 84 33 L 89 30" fill="none" stroke="${stroke}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M 56 32 H 84" stroke="${stroke}" stroke-width="1.8"/>`
    }

    case 'two-neck-flask': {
      const p = 'M 64 32 L 64 78 A 48 48 0 1 0 92 78 L 92 32 Z'
      return `
        <path d="${p}" fill="${glassFill}"/>
        ${renderClippedLiquid(clipId, { clipPath: `<path d="${p}"/>`, liqTop: 80, liqBot: 170, cx: 78, rx: 49 }, state, stroke)}
        ${state.hasStopper ? renderStopper(78, 12, 30, 22, 22, stroke) : ''}
        <path d="M 60 30 L 64 33 L 64 78 A 48 48 0 1 0 92 78 L 92 33 L 96 30" fill="none" stroke="${stroke}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M 106 86 L 126 52 L 140 60 L 120 96" fill="${glassFill}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>
        <line x1="124" y1="50" x2="142" y2="61" stroke="${stroke}" stroke-width="2.2" stroke-linecap="round"/>`
    }

    case 'three-neck-flask': {
      const p = 'M 71 32 L 71 78 A 48 48 0 1 0 99 78 L 99 32 Z'
      return `
        <path d="${p}" fill="${glassFill}"/>
        ${renderClippedLiquid(clipId, { clipPath: `<path d="${p}"/>`, liqTop: 80, liqBot: 170, cx: 85, rx: 49 }, state, stroke)}
        ${state.hasStopper ? renderStopper(85, 12, 30, 22, 22, stroke) : ''}
        <path d="M 67 30 L 71 33 L 71 78 A 48 48 0 1 0 99 78 L 99 33 L 103 30" fill="none" stroke="${stroke}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M 56 88 L 36 54 L 22 62 L 42 98" fill="${glassFill}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>
        <path d="M 114 88 L 134 54 L 148 62 L 128 98" fill="${glassFill}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>`
    }

    case 'distillation-flask': {
      const p = 'M 54 32 L 54 84 A 46 46 0 1 0 82 84 L 82 32 Z'
      return `
        <path d="${p}" fill="${glassFill}"/>
        ${renderClippedLiquid(clipId, { clipPath: `<path d="${p}"/>`, liqTop: 86, liqBot: 172, cx: 68, rx: 47 }, state, stroke)}
        ${state.hasStopper ? renderStopper(68, 12, 30, 22, 22, stroke) : ''}
        <path d="M 49 30 L 54 33 L 54 84 A 46 46 0 1 0 82 84 L 82 33 L 87 30" fill="none" stroke="${stroke}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
        ${renderTubePath('M 82 54 L 158 92', stroke, innerBg)}`
    }

    case 'filter-flask': {
      const p = 'M 55 34 L 55 68 L 22 146 Q 18 158 32 158 L 108 158 Q 122 158 118 146 L 85 68 L 85 34 Z'
      return `
        <path d="${p}" fill="${glassFill}"/>
        ${renderClippedLiquid(clipId, { clipPath: `<path d="${p}"/>`, liqTop: 72, liqBot: 158, cx: 70, rx: 50 }, state, stroke)}
        ${state.hasStopper ? renderStopper(70, 14, 34, 26, 22, stroke) : ''}
        <path d="M 50 32 L 55 35 L 55 68 L 22 146 Q 18 158 32 158 L 108 158 Q 122 158 118 146 L 85 68 L 85 35 L 90 32" fill="none" stroke="${stroke}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
        ${renderTubePath('M 85 52 L 146 52', stroke, innerBg)}`
    }

    case 'gas-wash-bottle': {
      const p = 'M 54 64 L 36 82 L 36 184 Q 36 192 46 192 L 110 192 Q 120 192 120 184 L 120 82 L 102 64 Z'
      return `
        <path d="${p}" fill="${glassFill}"/>
        ${renderClippedLiquid(clipId, { clipPath: `<path d="${p}"/>`, liqTop: 84, liqBot: 192, cx: 78, rx: 43 }, state, stroke)}
        ${renderStopper(78, 46, 48, 40, 20, stroke)}
        ${renderTubePath('M 14 26 L 68 26 L 68 176', stroke, innerBg)}
        ${renderTubePath('M 88 94 L 88 26 L 142 26', stroke, innerBg)}
        <path d="${p}" fill="none" stroke="${stroke}" stroke-width="2.3" stroke-linejoin="round"/>`
    }

    case 'kipp-apparatus': {
      const p = 'M 54 140 A 38 38 0 1 0 106 140 C 122 122 122 92 100 84 L 100 72 A 28 28 0 1 0 60 72 L 60 84 C 38 92 38 122 54 140 Z'
      return `
        <path d="${p}" fill="${glassFill}"/>
        ${renderClippedLiquid(clipId, { clipPath: `<path d="${p}"/>`, liqTop: 95, liqBot: 215, cx: 80, rx: 42 }, state, stroke)}
        <path d="M 66 26 A 26 26 0 1 0 94 26" fill="none" stroke="${stroke}" stroke-width="2.2"/>
        <line x1="80" y1="68" x2="80" y2="196" stroke="${stroke}" stroke-width="5"/>
        <line x1="80" y1="68" x2="80" y2="196" stroke="${innerBg}" stroke-width="2"/>
        <path d="${p}" fill="none" stroke="${stroke}" stroke-width="2.3" stroke-linejoin="round"/>
        <rect x="46" y="218" width="68" height="10" rx="3" fill="#94a3b8" stroke="${stroke}" stroke-width="2"/>
        ${renderTubePath('M 112 108 L 146 108', stroke, innerBg)}
        ${renderValvePlug(130, 108, state.isValveOpen !== false, stroke)}`
    }

    case 'gas-jar': {
      const p = 'M 28 32 L 28 164 Q 28 170 36 170 L 79 170 Q 87 170 87 164 L 87 32 Z'
      return `
        <path d="${p}" fill="${glassFill}"/>
        ${renderClippedLiquid(clipId, { clipPath: `<path d="${p}"/>`, liqTop: 38, liqBot: 170, cx: 57.5, rx: 31 }, state, stroke)}
        ${state.hasStopper ? `<rect x="20" y="22" width="75" height="8" rx="2" fill="#cbd5e1" stroke="${stroke}" stroke-width="2"/>` : ''}
        <path d="${p}" fill="none" stroke="${stroke}" stroke-width="2.3" stroke-linejoin="round"/>
        <rect x="18" y="170" width="79" height="8" rx="2" fill="#94a3b8" stroke="${stroke}" stroke-width="2"/>`
    }

    case 'liebig-condenser': {
      const jacket = 'M 52 24 L 188 24 L 188 64 L 52 64 Z'
      return `
        <path d="${jacket}" fill="${glassFill}"/>
        ${renderClippedLiquid(clipId, { clipPath: `<path d="${jacket}"/>`, liqTop: 24, liqBot: 64, cx: 120, rx: 70 }, state, stroke)}
        <rect x="52" y="24" width="136" height="40" rx="6" fill="none" stroke="${stroke}" stroke-width="2.2"/>
        <line x1="12" y1="44" x2="228" y2="44" stroke="${stroke}" stroke-width="7.5" stroke-linecap="round"/>
        <line x1="12" y1="44" x2="228" y2="44" stroke="${innerBg}" stroke-width="3.6" stroke-linecap="round"/>
        ${renderTubePath('M 68 64 L 68 82', stroke, innerBg)}
        ${renderTubePath('M 172 24 L 172 6', stroke, innerBg)}`
    }

    case 'allihn-condenser': {
      const jacket = 'M 48 22 L 192 22 L 192 70 L 48 70 Z'
      const bulbs = [76, 106, 136, 166]
        .map((cx) => `<circle cx="${cx}" cy="46" r="11" fill="${innerBg}" stroke="${stroke}" stroke-width="2"/>`)
        .join('')
      return `
        <path d="${jacket}" fill="${glassFill}"/>
        ${renderClippedLiquid(clipId, { clipPath: `<path d="${jacket}"/>`, liqTop: 22, liqBot: 70, cx: 120, rx: 74 }, state, stroke)}
        <rect x="48" y="22" width="144" height="48" rx="8" fill="none" stroke="${stroke}" stroke-width="2.2"/>
        <line x1="10" y1="46" x2="230" y2="46" stroke="${stroke}" stroke-width="6.5" stroke-linecap="round"/>
        <line x1="10" y1="46" x2="230" y2="46" stroke="${innerBg}" stroke-width="3" stroke-linecap="round"/>
        ${bulbs}
        ${renderTubePath('M 64 70 L 64 86', stroke, innerBg)}
        ${renderTubePath('M 176 22 L 176 6', stroke, innerBg)}`
    }

    case 'buchner-funnel': {
      return `
        <path d="M 22 24 L 22 68 L 52 96 L 52 150 L 68 140 L 68 96 L 98 68 L 98 24 Z" fill="#f8fafc" stroke="${stroke}" stroke-width="2.3" stroke-linejoin="round"/>
        <line x1="22" y1="64" x2="98" y2="64" stroke="${stroke}" stroke-width="2" stroke-dasharray="4 3"/>
        <ellipse cx="60" cy="24" rx="38" ry="5" fill="#ffffff" stroke="${stroke}" stroke-width="1.8"/>`
    }

    case 'dropping-funnel': {
      const p = 'M 44 36 L 44 54 C 24 62 24 114 48 140 L 62 140 C 86 114 86 62 66 54 L 66 36 Z'
      return `
        <path d="${p}" fill="${glassFill}"/>
        ${renderClippedLiquid(clipId, { clipPath: `<path d="${p}"/>`, liqTop: 56, liqBot: 140, cx: 55, rx: 32 }, state, stroke)}
        ${state.hasStopper ? renderStopper(55, 14, 24, 18, 22, stroke) : ''}
        <path d="M 40 34 L 44 36 L 44 54 C 24 62 24 114 48 140 L 48 208 L 62 198 L 62 140 C 86 114 86 62 66 54 L 66 36 L 70 34" fill="none" stroke="${stroke}" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>
        ${renderValvePlug(55, 162, Boolean(state.isValveOpen), stroke)}`
    }

    case 'thistle-funnel': {
      return `
        <path d="M 16 20 C 16 52 28 62 36 68 L 36 206 L 44 206 L 44 68 C 52 62 64 52 64 20 Z" fill="${glassFill}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>
        <ellipse cx="40" cy="20" rx="24" ry="4.5" fill="none" stroke="${stroke}" stroke-width="1.6"/>`
    }

    case 'petri-dish': {
      const p = 'M 18 28 L 18 50 Q 18 56 26 56 L 124 56 Q 132 56 132 50 L 132 28 Z'
      return `
        <path d="${p}" fill="${glassFill}"/>
        ${renderClippedLiquid(clipId, { clipPath: `<path d="${p}"/>`, liqTop: 32, liqBot: 56, cx: 75, rx: 58 }, state, stroke)}
        <path d="${p}" fill="none" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>
        <ellipse cx="75" cy="26" rx="59" ry="7" fill="none" stroke="${stroke}" stroke-width="1.8" stroke-opacity="0.65"/>`
    }

    case 'pneumatic-trough': {
      const p = 'M 16 22 L 22 92 Q 24 98 32 98 L 178 98 Q 186 98 188 92 L 194 22 Z'
      return `
        <path d="${p}" fill="${glassFill}"/>
        ${renderClippedLiquid(clipId, { clipPath: `<path d="${p}"/>`, liqTop: 28, liqBot: 98, cx: 105, rx: 88 }, state, stroke)}
        <path d="M 12 20 L 16 22 L 22 92 Q 24 98 32 98 L 178 98 Q 186 98 188 92 L 194 22 L 198 20" fill="none" stroke="${stroke}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`
    }

    case 'watch-glass': {
      return `
        <path d="M 12 20 Q 72.5 52 133 20 Q 72.5 34 12 20 Z" fill="${glassFill}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>
        <path d="M 12 20 Q 72.5 52 133 20" fill="none" stroke="${stroke}" stroke-width="2.4" stroke-linecap="round"/>`
    }

    case 'side-arm-tube': {
      const p = 'M 26 26 L 26 162 A 14 14 0 0 0 54 162 L 54 26 Z'
      return `
        <path d="${p}" fill="${glassFill}"/>
        ${renderClippedLiquid(clipId, { clipPath: `<path d="${p}"/>`, liqTop: 34, liqBot: 176, cx: 40, rx: 15 }, state, stroke)}
        ${state.hasStopper ? renderStopper(40, 10, 32, 24, 18, stroke) : ''}
        <path d="M 22 24 L 26 26 L 26 162 A 14 14 0 0 0 54 162 L 54 26 L 58 24" fill="none" stroke="${stroke}" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>
        ${renderTubePath('M 54 54 L 106 54', stroke, innerBg)}`
    }

    case 'mortar-pestle': {
      return `
        <path d="M 88 18 L 122 48 C 126 52 120 60 112 58 L 76 32 Z" fill="#e2e8f0" stroke="${stroke}" stroke-width="2.1" stroke-linejoin="round"/>
        <path d="M 22 50 C 22 92 42 104 72 104 C 102 104 122 92 122 50 Z" fill="#f8fafc" stroke="${stroke}" stroke-width="2.4" stroke-linejoin="round"/>
        <ellipse cx="72" cy="50" rx="50" ry="7" fill="#ffffff" stroke="${stroke}" stroke-width="2"/>`
    }

    case 'u-tube': {
      const p = 'M 24 22 L 24 128 A 43.5 43.5 0 0 0 111 128 L 111 22 L 91 22 L 91 128 A 23.5 23.5 0 0 1 44 128 L 44 22 Z'
      return `
        <path d="${p}" fill="${glassFill}"/>
        ${renderClippedLiquid(clipId, { clipPath: `<path d="${p}"/>`, liqTop: 30, liqBot: 172, cx: 67.5, rx: 46 }, state, stroke)}
        <path d="${p}" fill="none" stroke="${stroke}" stroke-width="2.3" stroke-linejoin="round"/>`
    }

    case 'desiccator': {
      return `
        <path d="M 32 72 L 32 146 Q 32 162 52 162 L 103 162 Q 123 162 123 146 L 123 72 Z" fill="${glassFill}" stroke="${stroke}" stroke-width="2.3" stroke-linejoin="round"/>
        <line x1="34" y1="120" x2="121" y2="120" stroke="${stroke}" stroke-width="2" stroke-dasharray="6 3"/>
        <path d="M 24 72 L 131 72" stroke="${stroke}" stroke-width="3.2" stroke-linecap="round"/>
        ${state.hasStopper ? `<path d="M 32 72 C 32 42 54 34 77.5 34 C 101 34 123 42 123 72 Z" fill="${glassFill}" stroke="${stroke}" stroke-width="2.3"/><circle cx="77.5" cy="24" r="9" fill="#cbd5e1" stroke="${stroke}" stroke-width="2"/>` : ''}`
    }

    // ==================== GAS LINE ====================
    case 'straight-tube':
      return renderTubePath('M 14 22 L 176 22', stroke, innerBg)

    case 'u-bend-tube':
      return renderTubePath('M 22 118 L 22 36 Q 22 20 38 20 L 127 20 Q 143 20 143 36 L 143 118', stroke, innerBg)

    case 't-connector':
      return (
        renderTubePath('M 14 26 L 126 26', stroke, innerBg) +
        renderTubePath('M 70 26 L 70 96', stroke, innerBg)
      )

    case 'y-connector':
      return (
        renderTubePath('M 65 122 L 65 66 L 24 20', stroke, innerBg) +
        renderTubePath('M 65 66 L 106 20', stroke, innerBg)
      )

    case 'jet-nozzle':
      return `
        <path d="M 14 18 L 108 18 L 152 25 L 152 29 L 108 36 L 14 36 Z" fill="${glassFill}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>`

    case 'flex-tubing':
      return `
        <path d="M 14 78 C 56 78 58 20 100 20 C 142 20 144 78 186 78" fill="none" stroke="#475569" stroke-width="9" stroke-linecap="round"/>
        <path d="M 14 78 C 56 78 58 20 100 20 C 142 20 144 78 186 78" fill="none" stroke="#94a3b8" stroke-width="3" stroke-linecap="round" stroke-dasharray="10 6"/>`

    case 'stopcock-1way':
      return (
        renderTubePath('M 14 42 L 126 42', stroke, innerBg) +
        renderValvePlug(70, 42, state.isValveOpen !== false, stroke)
      )

    case 'stopcock-3way':
      return (
        renderTubePath('M 14 44 L 131 44', stroke, innerBg) +
        renderTubePath('M 72.5 44 L 72.5 106', stroke, innerBg) +
        renderValvePlug(72.5, 44, state.isValveOpen !== false, stroke)
      )

    case 'pressure-gauge':
      return `
        ${renderTubePath('M 14 106 L 116 106', stroke, innerBg)}
        <line x1="65" y1="106" x2="65" y2="74" stroke="${stroke}" stroke-width="5"/>
        <circle cx="65" cy="46" r="30" fill="#ffffff" stroke="${stroke}" stroke-width="2.4"/>
        <circle cx="65" cy="46" r="24" fill="none" stroke="${stroke}" stroke-width="1" stroke-dasharray="3 4"/>
        <line x1="65" y1="46" x2="82" y2="33" stroke="#dc2626" stroke-width="2.2" stroke-linecap="round"/>
        <circle cx="65" cy="46" r="3.2" fill="${stroke}"/>
        <text x="65" y="64" text-anchor="middle" font-family="Times New Roman, serif" font-size="10" fill="${stroke}">bar</text>`

    case 'gas-cylinder':
      return `
        <rect x="42" y="16" width="21" height="10" rx="2" fill="#475569" stroke="${stroke}" stroke-width="2"/>
        <rect x="47" y="26" width="11" height="18" fill="#94a3b8" stroke="${stroke}" stroke-width="2"/>
        <path d="M 22 72 C 22 50 34 44 52.5 44 C 71 44 83 50 83 72 L 83 216 Q 83 224 75 224 L 30 224 Q 22 224 22 216 Z" fill="#cbd5e1" stroke="${stroke}" stroke-width="2.4"/>
        <line x1="22" y1="86" x2="83" y2="86" stroke="${stroke}" stroke-width="1.6"/>
        <text x="52.5" y="148" text-anchor="middle" font-family="Times New Roman, serif" font-size="14" font-weight="bold" fill="${stroke}">GAS</text>`

    case 'drying-tube-straight': {
      const dots = [68, 84, 100, 116, 132, 76, 92, 108, 124]
        .map((x, idx) => `<circle cx="${x}" cy="${idx < 5 ? 32 : 44}" r="3.2" fill="#e2e8f0" stroke="${stroke}" stroke-width="1"/>`)
        .join('')
      return `
        ${renderTubePath('M 10 38 L 48 38', stroke, innerBg)}
        ${renderTubePath('M 156 38 L 195 38', stroke, innerBg)}
        <rect x="46" y="18" width="112" height="40" rx="14" fill="${glassFill}" stroke="${stroke}" stroke-width="2.3"/>
        ${dots}`
    }

    case 'drying-tube-u': {
      const p = 'M 26 22 L 26 118 A 46.5 46.5 0 0 0 119 118 L 119 22 L 99 22 L 99 118 A 26.5 26.5 0 0 1 46 118 L 46 22 Z'
      const gran = [
        [36, 95], [36, 112], [44, 132], [60, 148], [78, 150], [96, 140], [108, 122], [109, 100],
      ]
        .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3.4" fill="#e2e8f0" stroke="${stroke}" stroke-width="1"/>`)
        .join('')
      return `
        <path d="${p}" fill="${glassFill}" stroke="${stroke}" stroke-width="2.3" stroke-linejoin="round"/>
        ${gran}`
    }

    case 'gas-syringe': {
      const lvl = Math.max(0, Math.min(100, Number(state.liquidLevel) || 0))
      const pistonX = 48 + Math.round((lvl / 100) * 114)
      const ticks = Array.from({ length: 10 }, (_, i) => {
        const tx = 54 + i * 12
        return `<line x1="${tx}" y1="24" x2="${tx}" y2="${i % 2 === 0 ? 34 : 30}" stroke="${stroke}" stroke-width="1.2"/>`
      }).join('')
      return `
        ${renderTubePath('M 10 41 L 42 41', stroke, innerBg)}
        <rect x="42" y="22" width="132" height="38" rx="3" fill="${glassFill}" stroke="${stroke}" stroke-width="2.2"/>
        <rect x="44" y="24" width="${Math.max(0, pistonX - 44)}" height="34" fill="${state.liquidColor || '#bae6fd'}" fill-opacity="${state.liquidOpacity ?? 0.45}"/>
        <rect x="${pistonX}" y="24" width="10" height="34" rx="1" fill="#475569" stroke="${stroke}" stroke-width="1.6"/>
        <line x1="${pistonX + 10}" y1="41" x2="${pistonX + 58}" y2="41" stroke="${stroke}" stroke-width="4.5" stroke-linecap="round"/>
        <line x1="${pistonX + 58}" y1="26" x2="${pistonX + 58}" y2="56" stroke="${stroke}" stroke-width="4.5" stroke-linecap="round"/>
        ${ticks}`
    }

    case 'gas-balloon': {
      const lvl = Math.max(20, Math.min(100, Number(state.liquidLevel) || 70))
      const rx = 20 + (lvl / 100) * 26
      const ry = 24 + (lvl / 100) * 32
      const cy = 114 - ry
      return `
        <ellipse cx="60" cy="${cy.toFixed(1)}" rx="${rx.toFixed(1)}" ry="${ry.toFixed(1)}" fill="${state.liquidColor || '#f472b6'}" fill-opacity="${state.liquidOpacity ?? 0.72}" stroke="${stroke}" stroke-width="2.2"/>
        <path d="M 52 114 L 68 114 L 64 128 L 56 128 Z" fill="${state.liquidColor || '#f472b6'}" stroke="${stroke}" stroke-width="2"/>
        ${renderTubePath('M 60 128 L 60 154', stroke, innerBg)}`
    }

    case 'stopper-1hole':
      return `
        ${renderStopper(45, 16, 64, 46, 42, stroke)}
        <rect x="41" y="16" width="8" height="42" fill="${innerBg}" stroke="${stroke}" stroke-width="1.6"/>`

    case 'stopper-2hole':
      return `
        ${renderStopper(48, 16, 70, 50, 42, stroke)}
        <rect x="36" y="16" width="7" height="42" fill="${innerBg}" stroke="${stroke}" stroke-width="1.5"/>
        <rect x="53" y="16" width="7" height="42" fill="${innerBg}" stroke="${stroke}" stroke-width="1.5"/>`

    default:
      return null
  }
}

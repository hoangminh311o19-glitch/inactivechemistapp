import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Circle,
  Copy,
  Diamond,
  Eraser,
  Expand,
  FileCode2,
  FileImage,
  FlaskConical,
  FlipHorizontal2,
  FlipVertical2,
  Hash,
  HelpCircle,
  History,
  Minus,
  Move,
  PenLine,
  Redo2,
  RotateCw,
  Scissors,
  Search,
  Sparkles,
  Square,
  Trash2,
  Type,
  Undo2,
  X,
} from 'lucide-react'
import { activateBoardTool, getViewport, inkColor, insertImageAt, insertText, type BoardToolType, type BoardViewport } from '../canvas/boardApi'
import {
  COMPOUND_CATEGORIES,
  COMPOUND_COUNT,
  findCompoundsByFormula,
  searchCompounds,
  type CompoundCategory,
  type CompoundEntry,
} from '../../data/commonCompounds'
import { useAppStore, type SavedOrganicItem } from '../../store/useAppStore'
import { toUnicodeFormula } from './chemText'
import { graphToSmiles, parseSmilesToGraph } from './smilesParser'
import {
  canExpandAbbreviation,
  cleanupGraph,
  computeCompoundNumbers,
  computeMolProperties,
  computeStereoLabels,
  expandAbbreviation,
  expandAllAbbreviations,
  graphToMolfile,
  sliceBondFragments,
  type MsFragmentBadge,
} from './organicReShiki'
import { copyGraphForWord, pasteGraphFromSystemClipboard } from './wordClipboard'
import {
  ACS_BOLD_WIDTH,
  ACS_FONT_FAMILY,
  ACS_FONT_SIZE,
  ACS_LINE_WIDTH,
  addChainPoints,
  addChairRing,
  addHaworthRing,
  addOrUpdateBond,
  addRing,
  analyzeFormula,
  applyReShikiAtomHotkey,
  attachRingToAtom,
  BOND_LEN,
  buildFormulaTspans,
  computeArcPath,
  computeBondGeometry,
  computeCurvedArrowGeometry,
  computeWavyLinePath,
  computeZigzagChain,
  deleteAtom,
  deleteAtoms,
  deleteBond,
  dist,
  duplicateAtoms,
  elementInkColor,
  EMPTY_GRAPH,
  exportOrganicSvg,
  findNearestAtom,
  findNearestBond,
  findValenceErrors,
  fuseRingOnBond,
  getConnectedComponent,
  hitTestOrgShape,
  layoutAtomLabel,
  layoutAtomLocant,
  layoutAtomMarks,
  mergeAtomPair,
  nextBondAngle,
  normalizeHeteroLabel,
  snapAnglePoint,
  straightenTripleBond,
  tokenizeFormulaRuns,
  transformAtoms,
  type BondType,
  type OrgAtom,
  type OrgBracket,
  type OrgCurvedArrow,
  type OrgGraph,
  type OrgReactionArrow,
  type OrgRenderOptions,
  type OrgShape,
  type OrgShapeKind,
  type OrgShapeStyle,
} from './organicGraph'

type Tool =
  | { kind: 'bond'; type: BondType }
  | { kind: 'chain' }
  | { kind: 'ring'; sides: number; aromatic?: boolean; chair?: boolean; haworth?: 5 | 6 }
  | { kind: 'atom'; label: string }
  | { kind: 'charge'; delta: 1 | -1 }
  | { kind: 'electrons' }
  | { kind: 'locant' }
  | { kind: 'bracket'; bracketKind: 'polymer' | 'ts' }
  | { kind: 'plus' }
  | { kind: 'reaction'; arrowKind: 'forward' | 'equilibrium' | 'resonance' }
  | { kind: 'curved'; electrons: 2 | 1 }
  | { kind: 'shape'; shapeKind: OrgShapeKind; shapeStyle: OrgShapeStyle }
  | { kind: 'scissors' }
  | { kind: 'move' }
  | { kind: 'erase' }

const BOND_TOOLS: { type: BondType; label: string; glyph: string; key: string }[] = [
  { type: 'single', label: 'Liên kết đơn (1)', glyph: '—', key: '1' },
  { type: 'double', label: 'Liên kết đôi (2)', glyph: '=', key: '2' },
  { type: 'triple', label: 'Liên kết ba (3)', glyph: '≡', key: '3' },
  { type: 'wedge', label: 'Nêm đặc (W)', glyph: '▶', key: 'W' },
  { type: 'dash', label: 'Nêm đứt (D)', glyph: '┆', key: 'D' },
  { type: 'hbond', label: 'Liên kết Hydrogen (nét chấm)', glyph: '⋯', key: '' },
  { type: 'partial', label: 'Liên kết bán phần / TS (nét đứt)', glyph: '---', key: '' },
]

const RING_TOOLS: {
  sides: number
  aromatic?: boolean
  chair?: boolean
  haworth?: 5 | 6
  label: string
  glyph: string
  key: string
}[] = [
  { sides: 6, aromatic: true, label: 'Vòng Benzene (R / 7 · click liên kết để ghép chung cạnh)', glyph: '⌬', key: 'R' },
  { sides: 6, label: 'Cyclohexane (6 · click liên kết để ghép chung cạnh)', glyph: '⬡', key: '6' },
  { sides: 6, chair: true, label: 'Vòng ghế Cyclohexane', glyph: 'Ghế', key: '' },
  { sides: 6, haworth: 6, label: 'Vòng Haworth 6 cạnh (Glucozơ)', glyph: 'H6', key: '' },
  { sides: 5, haworth: 5, label: 'Vòng Haworth 5 cạnh (Fructozơ)', glyph: 'H5', key: '' },
  { sides: 5, label: 'Cyclopentane (5 · click liên kết để ghép chung cạnh)', glyph: '⬠', key: '5' },
  { sides: 4, label: 'Cyclobutane (4)', glyph: '▢', key: '4' },
  { sides: 3, label: 'Cyclopropane', glyph: '△', key: '' },
]

const ATOM_LABELS: { label: string; text: string; key?: string }[] = [
  { label: '', text: 'C', key: 'C' },
  { label: 'OH', text: 'OH', key: 'O' },
  { label: 'O', text: 'O', key: 'O' },
  { label: 'NH₂', text: 'NH₂', key: 'N' },
  { label: 'N', text: 'N', key: 'N' },
  { label: 'H', text: 'H', key: 'H' },
  { label: 'CH₃', text: 'CH₃', key: 'M' },
  { label: 'COOH', text: 'COOH', key: 'A' },
  { label: 'CHO', text: 'CHO' },
  { label: 'Cl', text: 'Cl', key: 'L' },
  { label: 'Br', text: 'Br', key: 'B' },
  { label: 'F', text: 'F', key: 'F' },
  { label: 'I', text: 'I', key: 'I' },
  { label: 'S', text: 'S', key: 'S' },
  { label: 'P', text: 'P', key: 'P' },
  { label: 'NO₂', text: 'NO₂' },
]

const BOND_HOTKEY_ON_BOND: Record<string, BondType> = {
  '1': 'single',
  '2': 'double',
  '3': 'triple',
  w: 'wedge',
  W: 'dash',
  h: 'dash',
  d: 'partial',
  b: 'bold',
}

const BOND_TOOL_HOTKEY: Record<string, BondType> = {
  '1': 'single',
  '2': 'double',
  '3': 'triple',
  w: 'wedge',
  W: 'dash',
  d: 'dash',
}

const ATOM_TOOL_HOTKEY: Record<string, string> = {
  c: '',
  h: 'H',
  f: 'F',
  l: 'Cl',
  C: 'Cl',
  b: 'Br',
  B: 'B',
  i: 'I',
  s: 'S',
  S: 'Si',
  p: 'P',
  A: 'COOH',
  m: 'CH₃',
  N: 'NO₂',
  O: 'OCH₃',
  y: 'CHO',
  F: 'CF₃',
  E: 'COOCH₃',
}

const EMPTY_SAVED: SavedOrganicItem[] = []

/** 32 phần tử hình vẽ chuẩn ChemDraw (4 hàng × 8 cột): Hình tròn/Elip/Bo góc/Chữ nhật (5 kiểu), 4 đường thẳng/sóng/đậm, 8 cung tròn 270°/180°/120°/90°. */
const CHEMDRAW_SHAPE_ITEMS: { kind: OrgShapeKind; style: OrgShapeStyle; label: string }[] = [
  // Hàng 1: Hình tròn (5 kiểu) + Đường thẳng liền + Cung 270° (liền / đứt)
  { kind: 'circle', style: 'hollow', label: 'Hình tròn (nét liền)' },
  { kind: 'circle', style: 'dashed', label: 'Hình tròn (nét đứt)' },
  { kind: 'circle', style: 'shaded', label: 'Hình cầu 3D (đổ bóng khối)' },
  { kind: 'circle', style: 'filled', label: 'Hình tròn tô đặc' },
  { kind: 'circle', style: 'shadow', label: 'Hình tròn có bóng đổ' },
  { kind: 'line', style: 'hollow', label: 'Đoạn thẳng nét liền (giữ Shift bắt góc)' },
  { kind: 'arc-270', style: 'hollow', label: 'Cung tròn 270° nét liền' },
  { kind: 'arc-270', style: 'dashed', label: 'Cung tròn 270° nét đứt' },
  // Hàng 2: Elip (5 kiểu) + Đường thẳng đứt + Cung 180° (liền / đứt)
  { kind: 'oval', style: 'hollow', label: 'Hình elip (nét liền)' },
  { kind: 'oval', style: 'dashed', label: 'Hình elip (nét đứt)' },
  { kind: 'oval', style: 'shaded', label: 'Hình elip 3D (đổ bóng khối)' },
  { kind: 'oval', style: 'filled', label: 'Hình elip tô đặc' },
  { kind: 'oval', style: 'shadow', label: 'Hình elip có bóng đổ' },
  { kind: 'dashed-line', style: 'dashed', label: 'Đoạn thẳng nét đứt (giữ Shift bắt góc)' },
  { kind: 'arc-180', style: 'hollow', label: 'Cung tròn 180° nét liền' },
  { kind: 'arc-180', style: 'dashed', label: 'Cung tròn 180° nét đứt' },
  // Hàng 3: Chữ nhật bo góc (5 kiểu) + Đường lượn sóng + Cung 120° (liền / đứt)
  { kind: 'rounded-rect', style: 'hollow', label: 'Chữ nhật bo góc (nét liền)' },
  { kind: 'rounded-rect', style: 'dashed', label: 'Chữ nhật bo góc (nét đứt)' },
  { kind: 'rounded-rect', style: 'shaded', label: 'Chữ nhật bo góc 3D' },
  { kind: 'rounded-rect', style: 'filled', label: 'Chữ nhật bo góc tô đặc' },
  { kind: 'rounded-rect', style: 'shadow', label: 'Chữ nhật bo góc có bóng đổ' },
  { kind: 'wavy-line', style: 'hollow', label: 'Đường lượn sóng (Wavy line)' },
  { kind: 'arc-120', style: 'hollow', label: 'Cung tròn 120° nét liền' },
  { kind: 'arc-120', style: 'dashed', label: 'Cung tròn 120° nét đứt' },
  // Hàng 4: Hình chữ nhật (5 kiểu) + Đường thẳng đậm + Cung 90° (liền / đứt)
  { kind: 'rect', style: 'hollow', label: 'Hình chữ nhật (nét liền)' },
  { kind: 'rect', style: 'dashed', label: 'Hình chữ nhật (nét đứt)' },
  { kind: 'rect', style: 'shaded', label: 'Hình chữ nhật 3D' },
  { kind: 'rect', style: 'filled', label: 'Hình chữ nhật tô đặc' },
  { kind: 'rect', style: 'shadow', label: 'Hình chữ nhật có bóng đổ' },
  { kind: 'bold-line', style: 'filled', label: 'Đoạn thẳng nét đậm' },
  { kind: 'arc-90', style: 'hollow', label: 'Cung tròn 90° nét liền' },
  { kind: 'arc-90', style: 'dashed', label: 'Cung tròn 90° nét đứt' },
]

/** Icon thu nhỏ 28×24px mô phỏng chính xác 32 nút Drawing Elements của ChemDraw. */
function ShapePaletteIcon({ kind, style, dark }: { kind: OrgShapeKind; style: OrgShapeStyle; dark?: boolean }) {
  const stroke = dark ? '#e2e8f0' : '#111827'
  const bg = dark ? '#1e293b' : '#f8fafc'
  const shadow = dark ? 'rgba(255,255,255,0.28)' : 'rgba(0,0,0,0.28)'
  const gid = `ic-${kind}-${style}-${dark ? 'd' : 'l'}`
  const dash = style === 'dashed' ? '2.2 1.8' : undefined
  const fill =
    style === 'filled' ? stroke : style === 'shaded' ? `url(#${gid})` : style === 'shadow' ? bg : 'none'

  if (kind === 'line') {
    return (
      <svg width="26" height="22" viewBox="0 0 26 22" className="block">
        <line x1="5" y1="4" x2="21" y2="18" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    )
  }
  if (kind === 'dashed-line') {
    return (
      <svg width="26" height="22" viewBox="0 0 26 22" className="block">
        <line x1="5" y1="4" x2="21" y2="18" stroke={stroke} strokeWidth="1.6" strokeDasharray="3.5 2.5" strokeLinecap="round" />
      </svg>
    )
  }
  if (kind === 'bold-line') {
    return (
      <svg width="26" height="22" viewBox="0 0 26 22" className="block">
        <line x1="5" y1="4" x2="21" y2="18" stroke={stroke} strokeWidth="3.8" strokeLinecap="butt" />
      </svg>
    )
  }
  if (kind === 'wavy-line') {
    return (
      <svg width="26" height="22" viewBox="0 0 26 22" className="block">
        <path d={computeWavyLinePath(5, 4, 21, 18, 2.5, 4.2)} fill="none" stroke={stroke} strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    )
  }
  if (kind === 'arc-270' || kind === 'arc-180' || kind === 'arc-120' || kind === 'arc-90') {
    const deg = (kind === 'arc-270' ? 270 : kind === 'arc-180' ? 180 : kind === 'arc-120' ? 120 : 90) as
      | 270
      | 180
      | 120
      | 90
    const arc = computeArcPath(5, 11, 21, 11, deg)
    return (
      <svg width="26" height="22" viewBox="0 0 26 22" className="block">
        <path d={arc.d} fill="none" stroke={stroke} strokeWidth="1.5" strokeDasharray={dash} strokeLinecap="round" />
        <text x="13" y="20.5" textAnchor="middle" fontSize="7.5" fontWeight="700" fill={stroke} fontFamily="sans-serif">
          {deg}
        </text>
      </svg>
    )
  }

  return (
    <svg width="26" height="22" viewBox="0 0 26 22" className="block">
      {style === 'shaded' && (
        <defs>
          <radialGradient id={gid} cx="35%" cy="30%" r="70%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="50%" stopColor={dark ? '#94a3b8' : '#555555'} />
            <stop offset="100%" stopColor={stroke} />
          </radialGradient>
        </defs>
      )}
      {kind === 'circle' && (
        <>
          {style === 'shadow' && <circle cx="14.8" cy="12.5" r="7.5" fill={shadow} />}
          <circle cx="12.8" cy="10.8" r="7.5" fill={fill} stroke={stroke} strokeWidth="1.4" strokeDasharray={dash} />
        </>
      )}
      {kind === 'oval' && (
        <>
          {style === 'shadow' && <ellipse cx="14.5" cy="12.8" rx="8.5" ry="4.6" fill={shadow} />}
          <ellipse cx="12.8" cy="11" rx="8.5" ry="4.6" fill={fill} stroke={stroke} strokeWidth="1.4" strokeDasharray={dash} />
        </>
      )}
      {kind === 'rounded-rect' && (
        <>
          {style === 'shadow' && <rect x="6.5" y="6.8" width="15" height="10.5" rx="3.2" fill={shadow} />}
          <rect x="4.8" y="5" width="15" height="10.5" rx="3.2" fill={fill} stroke={stroke} strokeWidth="1.4" strokeDasharray={dash} />
        </>
      )}
      {kind === 'rect' && (
        <>
          {style === 'shadow' && <rect x="6.5" y="6.8" width="15" height="10.5" fill={shadow} />}
          <rect x="4.8" y="5" width="15" height="10.5" fill={fill} stroke={stroke} strokeWidth="1.4" strokeDasharray={dash} />
        </>
      )}
    </svg>
  )
}

const SHAPE_LINE_PRESETS = [
  '#111827',
  '#ffffff',
  '#dc2626',
  '#ea580c',
  '#ca8a04',
  '#16a34a',
  '#0891b2',
  '#2563eb',
  '#7c3aed',
  '#db2777',
  '#92400e',
  '#64748b',
]

const SHAPE_FILL_PRESETS = [
  '#ffffff',
  '#111827',
  '#fecaca',
  '#fed7aa',
  '#fef08a',
  '#bbf7d0',
  '#a5f3fc',
  '#bfdbfe',
  '#ddd6fe',
  '#fbcfe8',
  '#dc2626',
  '#2563eb',
]

/** Render 1 phần tử hình vẽ ChemDraw lên SVG canvas hữu cơ (hỗ trợ màu nét & màu nền fill riêng). */
function RenderOrgShape({
  s,
  stroke,
  isDark,
  isDraft,
  isSelected,
}: {
  s: OrgShape
  stroke: string
  isDark: boolean
  isDraft?: boolean
  isSelected?: boolean
}) {
  const gradId = `canvas-sh-${s.id}`
  const lineCol = s.strokeColor || stroke
  const customFill = s.fillColor && s.fillColor !== 'transparent' ? s.fillColor : null
  const shadowFill = isDark ? 'rgba(255,255,255,0.28)' : 'rgba(0,0,0,0.28)'
  const bgFill = isDark ? '#1e293b' : '#ffffff'
  const op = isDraft ? 0.78 : 1

  const renderSelectionBox = () => {
    if (!isSelected) return null
    const lx = Math.min(s.x1, s.x2) - 5
    const ty = Math.min(s.y1, s.y2) - 5
    const w = Math.max(16, Math.abs(s.x2 - s.x1) + 10)
    const h = Math.max(16, Math.abs(s.y2 - s.y1) + 10)
    return (
      <rect
        x={lx}
        y={ty}
        width={w}
        height={h}
        fill="none"
        stroke="#0284c7"
        strokeWidth={1.2}
        strokeDasharray="4 3"
        pointerEvents="none"
      />
    )
  }

  if (s.kind === 'line') {
    return (
      <g opacity={op}>
        {renderSelectionBox()}
        <line x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} stroke={lineCol} strokeWidth={ACS_LINE_WIDTH} />
      </g>
    )
  }
  if (s.kind === 'dashed-line') {
    return (
      <g opacity={op}>
        {renderSelectionBox()}
        <line x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} stroke={lineCol} strokeWidth={ACS_LINE_WIDTH} strokeDasharray="6 4" />
      </g>
    )
  }
  if (s.kind === 'bold-line') {
    return (
      <g opacity={op}>
        {renderSelectionBox()}
        <line x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} stroke={lineCol} strokeWidth={ACS_BOLD_WIDTH} strokeLinecap="butt" />
      </g>
    )
  }
  if (s.kind === 'wavy-line') {
    return (
      <g opacity={op}>
        {renderSelectionBox()}
        <path d={computeWavyLinePath(s.x1, s.y1, s.x2, s.y2)} fill="none" stroke={lineCol} strokeWidth={ACS_LINE_WIDTH} />
      </g>
    )
  }
  if (s.kind === 'arc-270' || s.kind === 'arc-180' || s.kind === 'arc-120' || s.kind === 'arc-90') {
    const deg = (s.kind === 'arc-270' ? 270 : s.kind === 'arc-180' ? 180 : s.kind === 'arc-120' ? 120 : 90) as
      | 270
      | 180
      | 120
      | 90
    const arc = computeArcPath(s.x1, s.y1, s.x2, s.y2, deg)
    return (
      <g opacity={op}>
        {renderSelectionBox()}
        <path
          d={arc.d}
          fill="none"
          stroke={lineCol}
          strokeWidth={ACS_LINE_WIDTH}
          strokeDasharray={s.style === 'dashed' ? '3.5 3' : undefined}
        />
      </g>
    )
  }

  const shadeBase = customFill || lineCol
  const fill =
    s.style === 'filled'
      ? customFill || lineCol
      : s.style === 'shaded'
        ? `url(#${gradId})`
        : s.style === 'shadow'
          ? customFill || bgFill
          : customFill || 'none'
  const dash = s.style === 'dashed' ? '4 3.5' : undefined

  if (s.kind === 'circle') {
    const cx = (s.x1 + s.x2) / 2
    const cy = (s.y1 + s.y2) / 2
    const r = Math.max(8, Math.max(Math.abs(s.x2 - s.x1), Math.abs(s.y2 - s.y1)) / 2)
    return (
      <g opacity={op}>
        {s.style === 'shaded' && (
          <defs>
            <radialGradient id={gradId} cx="35%" cy="30%" r="70%">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="52%" stopColor={shadeBase} stopOpacity={0.82} />
              <stop offset="100%" stopColor={shadeBase} />
            </radialGradient>
          </defs>
        )}
        {s.style === 'shadow' && <circle cx={cx + 4} cy={cy + 4} r={r} fill={shadowFill} stroke="none" />}
        <circle cx={cx} cy={cy} r={r} fill={fill} stroke={lineCol} strokeWidth={ACS_LINE_WIDTH} strokeDasharray={dash} />
        {isSelected && (
          <circle cx={cx} cy={cy} r={r + 4} fill="none" stroke="#0284c7" strokeWidth={1.2} strokeDasharray="4 3" pointerEvents="none" />
        )}
      </g>
    )
  }

  const lx = Math.min(s.x1, s.x2)
  const ty = Math.min(s.y1, s.y2)
  const w = Math.max(12, Math.abs(s.x2 - s.x1))
  const h = Math.max(12, Math.abs(s.y2 - s.y1))

  if (s.kind === 'oval') {
    const cx = lx + w / 2
    const cy = ty + h / 2
    return (
      <g opacity={op}>
        {s.style === 'shaded' && (
          <defs>
            <radialGradient id={gradId} cx="35%" cy="30%" r="70%">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="52%" stopColor={shadeBase} stopOpacity={0.82} />
              <stop offset="100%" stopColor={shadeBase} />
            </radialGradient>
          </defs>
        )}
        {s.style === 'shadow' && <ellipse cx={cx + 4} cy={cy + 4} rx={w / 2} ry={h / 2} fill={shadowFill} stroke="none" />}
        <ellipse cx={cx} cy={cy} rx={w / 2} ry={h / 2} fill={fill} stroke={lineCol} strokeWidth={ACS_LINE_WIDTH} strokeDasharray={dash} />
        {renderSelectionBox()}
      </g>
    )
  }

  const rx = s.kind === 'rounded-rect' ? Math.min(12, Math.min(w, h) * 0.28) : 0
  return (
    <g opacity={op}>
      {s.style === 'shaded' && (
        <defs>
          <radialGradient id={gradId} cx="35%" cy="30%" r="70%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="52%" stopColor={shadeBase} stopOpacity={0.82} />
            <stop offset="100%" stopColor={shadeBase} />
          </radialGradient>
        </defs>
      )}
      {s.style === 'shadow' && <rect x={lx + 4} y={ty + 4} width={w} height={h} rx={rx} fill={shadowFill} stroke="none" />}
      <rect x={lx} y={ty} width={w} height={h} rx={rx} fill={fill} stroke={lineCol} strokeWidth={ACS_LINE_WIDTH} strokeDasharray={dash} />
      {renderSelectionBox()}
    </g>
  )
}

/** Render công thức hóa học chuẩn Word bằng thẻ `<sub>`/`<sup>` (font Times New Roman, 0.72em). */
function FormulaText({ text, className = '' }: { text: string; className?: string }) {
  const runs = tokenizeFormulaRuns(text)
  return (
    <span className={className} style={{ fontFamily: ACS_FONT_FAMILY }}>
      {runs.map((r, i) =>
        r.kind === 'sub' ? (
          <sub key={i} style={{ fontSize: '0.72em', lineHeight: 0, verticalAlign: '-0.22em' }}>
            {r.text}
          </sub>
        ) : r.kind === 'sup' ? (
          <sup key={i} style={{ fontSize: '0.72em', lineHeight: 0, verticalAlign: '0.36em' }}>
            {r.text}
          </sup>
        ) : (
          <span key={i}>{r.text}</span>
        ),
      )}
    </span>
  )
}

/**
 * Lớp vẽ cấu tạo hữu cơ trong suốt phủ trực tiếp 100% mặt bảng Excalidraw.
 * Đồng bộ hoàn toàn tọa độ (scrollX, scrollY, zoom) với Excalidraw để chèn ảnh SVG
 * vào đúng vị trí thực vừa vẽ mà không bị nhảy về giữa màn hình.
 */
export default function OrganicCanvasOverlay() {
  const mode = useAppStore((s) => s.mode)
  const background = useAppStore((s) => s.background)
  const currentPageId = useAppStore((s) => s.currentPageId)
  const pages = useAppStore((s) => s.pages)
  const saveOrganicGraph = useAppStore((s) => s.saveOrganicGraph)
  const closeWidget = useAppStore((s) => s.closeWidget)
  const isDark = background === 'chalkboard'

  const savedList = useMemo(
    () => pages.find((p) => p.id === currentPageId)?.organicGraphs ?? EMPTY_SAVED,
    [pages, currentPageId],
  )

  // Đồng bộ viewport hiện tại của Excalidraw
  const [vp, setVp] = useState<BoardViewport>(() => getViewport())
  useEffect(() => {
    const sync = () => setVp(getViewport())
    sync()
    window.addEventListener('resize', sync)
    return () => window.removeEventListener('resize', sync)
  }, [])

  const vbX = -vp.scrollX
  const vbY = -vp.scrollY
  const vbW = vp.width / vp.zoom
  const vbH = vp.height / vp.zoom
  const centerX = vbX + vbW / 2
  const centerY = vbY + vbH / 2

  const [graph, setGraph] = useState<OrgGraph>(EMPTY_GRAPH)
  const [history, setHistory] = useState<OrgGraph[]>([])
  const [future, setFuture] = useState<OrgGraph[]>([])
  const [tool, setTool] = useState<Tool>({ kind: 'bond', type: 'single' })
  const [customGroup, setCustomGroup] = useState('')
  const [hoverAtomId, setHoverAtomId] = useState<string | null>(null)
  const [hoverBondId, setHoverBondId] = useState<string | null>(null)
  const [cursorScene, setCursorScene] = useState<{ x: number; y: number } | null>(null)
  const [mergeTargetId, setMergeTargetId] = useState<string | null>(null)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set())
  const [marquee, setMarquee] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null)
  const [showShortcuts, setShowShortcuts] = useState(false)
  const prevToolRef = useRef<Tool>({ kind: 'bond', type: 'single' })

  // Bán kính bắt chuột theo pixel màn hình (~14px cho đỉnh, ~12px cho cạnh) bất kể mức zoom Excalidraw
  const atomHitR = Math.max(12, 14 / vp.zoom)
  const bondHitR = Math.max(10, 12 / vp.zoom)

  // Tìm kiếm hợp chất / SMILES
  const [searchQuery, setSearchQuery] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [loadedCompound, setLoadedCompound] = useState<CompoundEntry | null>(null)
  const [formulaInserted, setFormulaInserted] = useState(false)
  const [smilesCopied, setSmilesCopied] = useState(false)

  // Tùy chọn hiển thị
  const [colorByElement, setColorByElement] = useState(false)
  const [circledCharge, setCircledCharge] = useState(false)
  const [showTerminalMethyl, setShowTerminalMethyl] = useState(false)
  const [showStereo, setShowStereo] = useState(true)
  const [showCompoundNums, setShowCompoundNums] = useState(false)
  const [molCopied, setMolCopied] = useState(false)
  const [wordCopied, setWordCopied] = useState(false)
  const [clipboardNotice, setClipboardNotice] = useState<string | null>(null)

  // Sửa nhãn nguyên tử trực tiếp trên canvas (Inline Atom Editor)
  const [inlineEdit, setInlineEdit] = useState<{ atomId: string; x: number; y: number; value: string } | null>(null)
  // Menu chuột phải (Context Menu)
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; atomId: string | null; bondId: string | null } | null>(null)
  // Đường gióng thông minh (Smart Alignment Guides) khi kéo đỉnh/phân tử
  const [guides, setGuides] = useState<{ x?: number; y?: number }>({})
  // Kéo cắt mảnh phổ khối MS Scissors (tạm thời, không sửa graph)
  const [dragScissor, setDragScissor] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null)
  const [msResult, setMsResult] = useState<{
    x1: number
    y1: number
    x2: number
    y2: number
    fragments: MsFragmentBadge[]
  } | null>(null)

  // Tham số ngoặc polyme & mũi tên phản ứng
  const [polymerSub, setPolymerSub] = useState('n')
  const [arrowAbove, setArrowAbove] = useState('t°, xt')
  const [arrowBelow, setArrowBelow] = useState('')

  const clipboardIds = useRef<Set<string>>(new Set())
  const [dragBond, setDragBond] = useState<{
    fromAtom: OrgAtom | null
    startX: number
    startY: number
    toX: number
    toY: number
    snapAtomId: string | null
  } | null>(null)
  const [dragChain, setDragChain] = useState<{
    startAtomId: string | null
    startX: number
    startY: number
    points: { x: number; y: number }[]
  } | null>(null)
  const [dragBracket, setDragBracket] = useState<OrgBracket | null>(null)
  const [dragReaction, setDragReaction] = useState<OrgReactionArrow | null>(null)
  const [dragCurved, setDragCurved] = useState<OrgCurvedArrow | null>(null)
  const [dragShape, setDragShape] = useState<OrgShape | null>(null)
  const [showShapePalette, setShowShapePalette] = useState(false)
  const [lastShape, setLastShape] = useState<{ kind: OrgShapeKind; style: OrgShapeStyle }>({
    kind: 'circle',
    style: 'hollow',
  })
  const [shapeStrokeColor, setShapeStrokeColor] = useState<string>('')
  const [shapeFillColor, setShapeFillColor] = useState<string>('transparent')
  const [selectedShapeId, setSelectedShapeId] = useState<string | null>(null)
  const dragMove = useRef<{ ids: Set<string>; lastX: number; lastY: number } | null>(null)
  const dragMoveShape = useRef<{ id: string; lastX: number; lastY: number } | null>(null)
  const dragChargeRef = useRef<{ atomId: string } | null>(null)
  const [draggingChargeId, setDraggingChargeId] = useState<string | null>(null)
  const svgRef = useRef<SVGSVGElement>(null)

  const hasContent =
    graph.atoms.length > 0 ||
    (graph.brackets?.length ?? 0) > 0 ||
    (graph.reactionArrows?.length ?? 0) > 0 ||
    (graph.plusSigns?.length ?? 0) > 0 ||
    (graph.curvedArrows?.length ?? 0) > 0 ||
    (graph.shapes?.length ?? 0) > 0

  const commit = useCallback((next: OrgGraph, compound: CompoundEntry | null = null) => {
    setGraph((prev) => {
      setHistory((h) => [...h.slice(-29), prev])
      return next
    })
    setFuture([])
    setLoadedCompound(compound)
  }, [])

  const undo = useCallback(() => {
    setHistory((h) => {
      if (h.length === 0) return h
      const last = h[h.length - 1]
      setGraph((cur) => {
        setFuture((f) => [...f.slice(-29), cur])
        return last
      })
      setLoadedCompound(null)
      return h.slice(0, -1)
    })
  }, [])

  const redo = useCallback(() => {
    setFuture((f) => {
      if (f.length === 0) return f
      const next = f[f.length - 1]
      setGraph((cur) => {
        setHistory((h) => [...h.slice(-29), cur])
        return next
      })
      setLoadedCompound(null)
      return f.slice(0, -1)
    })
  }, [])

  const stereoLabels = useMemo(() => (showStereo ? computeStereoLabels(graph) : []), [graph, showStereo])
  const compoundNums = useMemo(() => (showCompoundNums ? computeCompoundNumbers(graph) : []), [graph, showCompoundNums])
  const molProps = useMemo(() => computeMolProperties(graph), [graph])

  const renderOpts = useMemo<OrgRenderOptions>(
    () => ({
      colorByElement,
      circledCharge,
      showTerminalMethyl,
      isDark,
      exportScale: 1,
      extraLabels: [
        ...stereoLabels.map((s) => ({ x: s.x, y: s.y, text: s.text, italic: true, fontSize: 13 })),
        ...compoundNums.map((n) => ({ x: n.x, y: n.y, text: String(n.num), bold: true, fontSize: 15 })),
      ],
    }),
    [colorByElement, circledCharge, showTerminalMethyl, isDark, stereoLabels, compoundNums],
  )

  const formulaInfo = useMemo(() => analyzeFormula(graph), [graph])
  const valenceErrors = useMemo(() => findValenceErrors(graph), [graph])
  const [searchCategory, setSearchCategory] = useState<CompoundCategory>('all')
  const searchResults = useMemo(() => searchCompounds(searchQuery, searchCategory), [searchQuery, searchCategory])
  const parsedSmiles = useMemo(() => {
    const q = searchQuery.trim()
    if (q.length < 2 || /\s/.test(q)) return null
    const g = parseSmilesToGraph(q, centerX, centerY)
    if (!g) return null
    const info = analyzeFormula(g)
    return info ? { graph: g, info, raw: q } : null
  }, [searchQuery, centerX, centerY])

  const matchedByFormula = useMemo(
    () => (formulaInfo ? findCompoundsByFormula(formulaInfo.formula) : []),
    [formulaInfo],
  )

  const activeCompound =
    loadedCompound && formulaInfo && loadedCompound.formula === formulaInfo.formula
      ? loadedCompound
      : matchedByFormula.length === 1
        ? matchedByFormula[0]
        : null

  const loadCompound = (c: CompoundEntry) => {
    commit(c.buildGraph(centerX, centerY), c)
    setSearchQuery('')
    setSearchOpen(false)
  }

  const handleInsertFormulaText = () => {
    if (!formulaInfo) return
    const text = `${formulaInfo.formulaUnicode} (M = ${formulaInfo.mw.toFixed(2)} g/mol)`
    if (insertText(text)) {
      setFormulaInserted(true)
      setTimeout(() => setFormulaInserted(false), 1500)
    }
  }

  const handleCopySmiles = async () => {
    const sm = graphToSmiles(graph)
    if (!sm) return
    await navigator.clipboard.writeText(sm)
    setSmilesCopied(true)
    setTimeout(() => setSmilesCopied(false), 1500)
  }

  const handleCopyMolfile = async () => {
    if (graph.atoms.length === 0) return
    await navigator.clipboard.writeText(graphToMolfile(graph, activeCompound?.commonName ?? 'ChemTeacher'))
    setMolCopied(true)
    setTimeout(() => setMolCopied(false), 1500)
  }

  const showNotice = useCallback((msg: string) => {
    setClipboardNotice(msg)
    setTimeout(() => setClipboardNotice((cur) => (cur === msg ? null : cur)), 2400)
  }, [])

  const handleCopyForWord = useCallback(async () => {
    if (!hasContent) return
    const ok = await copyGraphForWord(graph, renderOpts)
    if (ok) {
      setWordCopied(true)
      setTimeout(() => setWordCopied(false), 1600)
      showNotice('Đã copy ảnh chuẩn Word (dán vào Word, copy ngược lại vẫn sửa được)')
    }
  }, [hasContent, graph, renderOpts, showNotice])

  const handlePasteFromClipboard = useCallback(async () => {
    const res = await pasteGraphFromSystemClipboard(centerX, centerY)
    if (!res) return
    const p = res.graph
    const merged: OrgGraph = {
      atoms: [...graph.atoms, ...p.atoms],
      bonds: [...graph.bonds, ...p.bonds],
      brackets: [...(graph.brackets ?? []), ...(p.brackets ?? [])],
      reactionArrows: [...(graph.reactionArrows ?? []), ...(p.reactionArrows ?? [])],
      plusSigns: [...(graph.plusSigns ?? []), ...(p.plusSigns ?? [])],
      curvedArrows: [...(graph.curvedArrows ?? []), ...(p.curvedArrows ?? [])],
    }
    commit(merged)
    setSelectedIds(new Set(p.atoms.map((a) => a.id)))
    if (res.source === 'word-png') showNotice('Đã khôi phục hình vẽ có thể chỉnh sửa từ Word!')
    else if (res.source === 'molfile') showNotice('Đã dán cấu trúc từ Molfile V2000')
    else showNotice('Đã dán cấu trúc từ SMILES')
  }, [centerX, centerY, commit, graph, showNotice])

  // Khi chuyển sang cửa sổ khác (vd Word) rồi quay lại, xóa bộ đệm copy nội bộ để Ctrl+V đọc trực tiếp từ Word
  useEffect(() => {
    const onBlur = () => {
      clipboardIds.current = new Set()
    }
    window.addEventListener('blur', onBlur)
    return () => window.removeEventListener('blur', onBlur)
  }, [])

  const commitInlineEdit = useCallback(() => {
    if (!inlineEdit) return
    const raw = inlineEdit.value.trim()
    const formatted = raw === 'C' ? '' : toUnicodeFormula(raw)
    commit({
      ...graph,
      atoms: graph.atoms.map((a) => (a.id === inlineEdit.atomId ? { ...a, label: formatted } : a)),
    })
    setInlineEdit(null)
  }, [commit, graph, inlineEdit])

  const applyCharge = useCallback(
    (atomId: string, delta: 1 | -1) => {
      const updated: OrgGraph = {
        ...graph,
        atoms: graph.atoms.map((a) => {
          if (a.id !== atomId) return a
          const next = Math.max(-2, Math.min(2, (a.charge ?? 0) + delta))
          return { ...a, charge: next === 0 ? undefined : next }
        }),
      }
      commit(normalizeHeteroLabel(updated, [atomId]))
    },
    [commit, graph],
  )

  const cycleElectrons = useCallback(
    (atomId: string) => {
      const updated: OrgGraph = {
        ...graph,
        atoms: graph.atoms.map((a) => {
          if (a.id !== atomId) return a
          if (!a.radical && !(a.lonePairs ?? 0)) return { ...a, radical: true, lonePairs: undefined }
          if (a.radical) return { ...a, radical: undefined, lonePairs: 1 }
          if (a.lonePairs === 1) return { ...a, lonePairs: 2 }
          return { ...a, radical: undefined, lonePairs: undefined }
        }),
      }
      commit(normalizeHeteroLabel(updated, [atomId]))
    },
    [commit, graph],
  )

  /** Chốt toàn bộ nội dung vừa vẽ xuống đúng tọa độ thực trên bảng Excalidraw và lưu OrgGraph vào store. */
  const handleCommitToBoard = useCallback(() => {
    if (!hasContent) {
      closeWidget()
      return
    }
    const exported = exportOrganicSvg(graph, inkColor(), renderOpts)
    if (exported) {
      const fileId = insertImageAt(exported.dataURL, 'image/svg+xml', exported.x, exported.y, exported.width, exported.height)
      if (fileId) {
        saveOrganicGraph(currentPageId, {
          id: crypto.randomUUID(),
          fileId,
          graph,
          createdAt: Date.now(),
        })
      }
    }
    closeWidget()
  }, [hasContent, graph, renderOpts, currentPageId, saveOrganicGraph, closeWidget])

  // Phím tắt chuẩn ChemDraw / ReShiki (capture phase)
  useEffect(() => {
    const isTypingTarget = (el: EventTarget | null) => {
      if (!(el instanceof HTMLElement)) return false
      return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable
    }

    const onKey = (e: KeyboardEvent) => {
      const typing = isTypingTarget(e.target)

      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        if (typing) {
          ;(e.target as HTMLElement).blur()
          setSearchOpen(false)
          return
        }
        if (inlineEdit) {
          setInlineEdit(null)
          return
        }
        if (ctxMenu) {
          setCtxMenu(null)
          return
        }
        if (msResult) {
          setMsResult(null)
          return
        }
        if (showShortcuts) {
          setShowShortcuts(false)
          return
        }
        if (searchOpen) {
          setSearchOpen(false)
          return
        }
        // Chốt xuống bảng nếu đã vẽ, rồi trả quyền điều khiển về Excalidraw
        handleCommitToBoard()
        return
      }

      if (typing) return

      if (
        (e.ctrlKey || e.metaKey) &&
        !e.altKey &&
        ((e.shiftKey && e.key.toLowerCase() === 'z') || (!e.shiftKey && e.key.toLowerCase() === 'y'))
      ) {
        e.preventDefault()
        redo()
        return
      }

      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        undo()
        return
      }

      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault()
        handleCommitToBoard()
        return
      }

      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'a') {
        e.preventDefault()
        setSelectedIds(new Set(graph.atoms.map((a) => a.id)))
        setTool({ kind: 'move' })
        return
      }

      if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && e.key.toLowerCase() === 'c') {
        e.preventDefault()
        void handleCopyForWord()
        return
      }

      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'c') {
        e.preventDefault()
        clipboardIds.current =
          selectedIds.size > 0 ? new Set(selectedIds) : new Set(graph.atoms.map((a) => a.id))
        // Đồng thời ghi PNG sửa được lên Windows Clipboard để bấm Ctrl+V thẳng vào Word
        void handleCopyForWord()
        return
      }

      if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        commit(cleanupGraph(graph, selectedIds))
        return
      }

      if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && e.key.toLowerCase() === 'v') {
        e.preventDefault()
        void handlePasteFromClipboard()
        return
      }

      if (
        (e.ctrlKey || e.metaKey) &&
        !e.shiftKey &&
        !e.altKey &&
        (e.key.toLowerCase() === 'v' || e.key.toLowerCase() === 'd')
      ) {
        e.preventDefault()
        if (e.key.toLowerCase() === 'v' && clipboardIds.current.size === 0 && selectedIds.size === 0) {
          void handlePasteFromClipboard()
          return
        }
        const src = e.key.toLowerCase() === 'v' && clipboardIds.current.size > 0 ? clipboardIds.current : selectedIds
        const { graph: nextG, newIds } = duplicateAtoms(graph, src, 54, 34)
        if (newIds.size > 0) {
          commit(nextG)
          setSelectedIds(newIds)
          setTool({ kind: 'move' })
        }
        return
      }

      if (e.ctrlKey || e.metaKey || e.altKey) return

      // Enter khi đang hover 1 đỉnh -> mở ô nhập nhãn nguyên tử/nhóm chức trực tiếp trên bảng
      if (e.key === 'Enter' && hoverAtomId) {
        const target = graph.atoms.find((a) => a.id === hoverAtomId)
        if (target) {
          e.preventDefault()
          setInlineEdit({ atomId: target.id, x: target.x, y: target.y, value: target.label })
        }
        return
      }

      // Phím mũi tên dịch chuyển vi chỉnh vùng đang chọn (4px, giữ Shift = 16px)
      if (
        selectedIds.size > 0 &&
        (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown')
      ) {
        e.preventDefault()
        const step = e.shiftKey ? 16 : 4
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0
        commit({
          ...graph,
          atoms: graph.atoms.map((a) => (selectedIds.has(a.id) ? { ...a, x: a.x + dx, y: a.y + dy } : a)),
        })
        return
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedIds.size > 0) {
          e.preventDefault()
          commit(deleteAtoms(graph, selectedIds))
          setSelectedIds(new Set())
        } else if (hoverAtomId) {
          e.preventDefault()
          commit(deleteAtom(graph, hoverAtomId))
          setHoverAtomId(null)
        } else if (hoverBondId) {
          e.preventDefault()
          commit(deleteBond(graph, hoverBondId))
          setHoverBondId(null)
        }
        return
      }

      if (e.key === '+' || e.key === '=') {
        e.preventDefault()
        if (hoverAtomId) applyCharge(hoverAtomId, 1)
        else setTool({ kind: 'charge', delta: 1 })
        return
      }
      if (e.key === '-') {
        e.preventDefault()
        if (hoverAtomId) applyCharge(hoverAtomId, -1)
        else setTool({ kind: 'charge', delta: -1 })
        return
      }
      if (e.key === '.') {
        e.preventDefault()
        if (hoverAtomId) cycleElectrons(hoverAtomId)
        else setTool({ kind: 'electrons' })
        return
      }
      if (e.key === '?') {
        e.preventDefault()
        setShowShortcuts((v) => !v)
        return
      }

      // Space -> Chuyển sang công cụ Di chuyển/Chọn và TỰ ĐỘNG chọn toàn bộ phân tử vừa vẽ (bấm lại để bỏ chọn & về bút)
      if (e.key === ' ') {
        e.preventDefault()
        if (tool.kind === 'move' && selectedIds.size > 0) {
          setSelectedIds(new Set())
          setTool(prevToolRef.current)
        } else {
          if (tool.kind !== 'move') prevToolRef.current = tool
          setTool({ kind: 'move' })
          if (graph.atoms.length > 0) {
            setSelectedIds(new Set(graph.atoms.map((a) => a.id)))
          }
        }
        return
      }

      // Ngữ cảnh 1: đang hover lên một NGUYÊN TỬ -> áp dụng toàn bộ phím tắt nhạy hoa/thường chuẩn ReShiki (giữ nguyên tool chuột)
      if (hoverAtomId) {
        const nextGraph = applyReShikiAtomHotkey(graph, hoverAtomId, e.key)
        if (nextGraph) {
          e.preventDefault()
          commit(nextGraph)
          return
        }
      }

      // Ngữ cảnh 2: đang hover lên một LIÊN KẾT -> đổi bậc / ghép vòng chung cạnh chuẩn ReShiki (giữ nguyên tool chuột)
      if (hoverBondId) {
        if (e.key in BOND_HOTKEY_ON_BOND) {
          e.preventDefault()
          const nextType = BOND_HOTKEY_ON_BOND[e.key]
          let nextGraph: OrgGraph = {
            ...graph,
            bonds: graph.bonds.map((b) => (b.id === hoverBondId ? { ...b, type: nextType } : b)),
          }
          if (nextType === 'triple') nextGraph = straightenTripleBond(nextGraph, hoverBondId)
          commit(nextGraph)
          return
        }
        if (e.key === 'a') {
          e.preventDefault()
          commit(fuseRingOnBond(graph, hoverBondId, 6, true))
          return
        }
        if (e.key === '4' || e.key === '5' || e.key === '6') {
          e.preventDefault()
          commit(fuseRingOnBond(graph, hoverBondId, Number(e.key), false))
          return
        }
      }

      // Ngữ cảnh 3: KHÔNG hover đỉnh/cạnh -> chuyển công cụ hoặc áp dụng nhãn lên nhóm đỉnh đang chọn
      if (e.key === 'e') {
        e.preventDefault()
        setTool({ kind: 'erase' })
        return
      }
      if (e.key === 'v') {
        e.preventDefault()
        setTool({ kind: 'move' })
        return
      }
      if (e.key === 'k') {
        e.preventDefault()
        setTool({ kind: 'chain' })
        return
      }
      if (e.key === '4' || e.key === '5' || e.key === '6') {
        e.preventDefault()
        setTool({ kind: 'ring', sides: Number(e.key) })
        return
      }
      if (e.key === 'r' || e.key === '7' || e.key === 'a') {
        e.preventDefault()
        setTool({ kind: 'ring', sides: 6, aromatic: true })
        return
      }
      if (e.key in BOND_TOOL_HOTKEY) {
        e.preventDefault()
        setTool({ kind: 'bond', type: BOND_TOOL_HOTKEY[e.key] })
        return
      }
      if (e.key === 'o' || e.key === 'n' || e.key in ATOM_TOOL_HOTKEY) {
        e.preventDefault()
        const resolveCycle = (cur: string | null) => {
          if (e.key === 'o') return cur === 'OH' || cur === 'HO' ? 'O' : 'OH'
          if (e.key === 'n') return cur === 'NH₂' || cur === 'H₂N' ? 'N' : 'NH₂'
          return ATOM_TOOL_HOTKEY[e.key]
        }
        if (tool.kind === 'move' && selectedIds.size > 0) {
          const firstSel = graph.atoms.find((a) => selectedIds.has(a.id))
          const nextLabel = resolveCycle(firstSel?.label ?? null)
          commit({
            ...graph,
            atoms: graph.atoms.map((a) => (selectedIds.has(a.id) ? { ...a, label: nextLabel } : a)),
          })
        } else {
          const curToolLabel = tool.kind === 'atom' ? tool.label : null
          setTool({ kind: 'atom', label: resolveCycle(curToolLabel) })
        }
      }
    }

    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [
    undo,
    redo,
    handleCommitToBoard,
    commit,
    applyCharge,
    cycleElectrons,
    graph,
    hoverAtomId,
    hoverBondId,
    selectedIds,
    tool,
    showShortcuts,
    searchOpen,
    inlineEdit,
    ctxMenu,
    msResult,
    handleCopyForWord,
    handlePasteFromClipboard,
  ])

  /** Chuyển tọa độ chuột trên màn hình sang tọa độ scene Excalidraw hiện tại. */
  const svgPoint = (e: { clientX: number; clientY: number }) => {
    const rect = svgRef.current!.getBoundingClientRect()
    return {
      x: (e.clientX - rect.left) / vp.zoom - vp.scrollX,
      y: (e.clientY - rect.top) / vp.zoom - vp.scrollY,
    }
  }

  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return
    if (ctxMenu) setCtxMenu(null)
    if (inlineEdit) commitInlineEdit()
    const { x, y } = svgPoint(e)
    const hitAtom = findNearestAtom(graph, x, y, atomHitR)
    const hitBond = hitAtom ? null : findNearestBond(graph, x, y, bondHitR)

    if (tool.kind === 'scissors') {
      setMsResult(null)
      setDragScissor({ x1: x, y1: y, x2: x, y2: y })
      e.currentTarget.setPointerCapture(e.pointerId)
      return
    }

    // Double-click vào 1 đỉnh (khi không ở Move/Erase) -> sửa nhãn nguyên tử trực tiếp trên canvas
    if (e.detail >= 2 && hitAtom && tool.kind !== 'move' && tool.kind !== 'erase') {
      setInlineEdit({ atomId: hitAtom.id, x: hitAtom.x, y: hitAtom.y, value: hitAtom.label })
      return
    }

    if (tool.kind === 'erase') {
      if (hitAtom) {
        commit(deleteAtom(graph, hitAtom.id))
        return
      }
      if (hitBond) {
        commit(deleteBond(graph, hitBond.id))
        return
      }
      const hitPlus = (graph.plusSigns ?? []).find((p) => dist(p.x, p.y, x, y) < 18)
      if (hitPlus) {
        commit({ ...graph, plusSigns: (graph.plusSigns ?? []).filter((p) => p.id !== hitPlus.id) })
        return
      }
      const hitArrow = (graph.reactionArrows ?? []).find(
        (r) => dist((r.x1 + r.x2) / 2, (r.y1 + r.y2) / 2, x, y) < 35,
      )
      if (hitArrow) {
        commit({ ...graph, reactionArrows: (graph.reactionArrows ?? []).filter((r) => r.id !== hitArrow.id) })
        return
      }
      const hitCurved = (graph.curvedArrows ?? []).find(
        (c) =>
          dist((c.x1 + c.x2) / 2, (c.y1 + c.y2) / 2, x, y) < 28 ||
          dist(c.x1, c.y1, x, y) < 16 ||
          dist(c.x2, c.y2, x, y) < 16,
      )
      if (hitCurved) {
        commit({ ...graph, curvedArrows: (graph.curvedArrows ?? []).filter((c) => c.id !== hitCurved.id) })
        return
      }
      const hitBr = (graph.brackets ?? []).find(
        (br) =>
          (Math.abs(x - br.x1) < 14 || Math.abs(x - br.x2) < 14) &&
          y >= Math.min(br.y1, br.y2) - 10 &&
          y <= Math.max(br.y1, br.y2) + 10,
      )
      if (hitBr) {
        commit({ ...graph, brackets: (graph.brackets ?? []).filter((br) => br.id !== hitBr.id) })
        return
      }
      const hitShape = [...(graph.shapes ?? [])].reverse().find((sh) => hitTestOrgShape(sh, x, y, 10))
      if (hitShape) {
        if (selectedShapeId === hitShape.id) setSelectedShapeId(null)
        commit({ ...graph, shapes: (graph.shapes ?? []).filter((sh) => sh.id !== hitShape.id) })
      }
      return
    }

    if (tool.kind === 'locant') {
      if (hitAtom) {
        const nextNum = hitAtom.locant ? undefined : Math.max(0, ...graph.atoms.map((a) => a.locant ?? 0)) + 1
        commit({
          ...graph,
          atoms: graph.atoms.map((a) => (a.id === hitAtom.id ? { ...a, locant: nextNum } : a)),
        })
      }
      return
    }

    if (tool.kind === 'plus') {
      commit({
        ...graph,
        plusSigns: [
          ...(graph.plusSigns ?? []),
          { id: Math.random().toString(36).slice(2, 9), x: Math.round(x), y: Math.round(y) },
        ],
      })
      return
    }

    if (tool.kind === 'bracket') {
      setDragBracket({
        id: Math.random().toString(36).slice(2, 9),
        x1: Math.round(x),
        y1: Math.round(y),
        x2: Math.round(x),
        y2: Math.round(y),
        kind: tool.bracketKind,
        subscript: tool.bracketKind === 'polymer' ? polymerSub.trim() || 'n' : '‡',
      })
      e.currentTarget.setPointerCapture(e.pointerId)
      return
    }

    if (tool.kind === 'reaction') {
      setDragReaction({
        id: Math.random().toString(36).slice(2, 9),
        x1: Math.round(x),
        y1: Math.round(y),
        x2: Math.round(x),
        y2: Math.round(y),
        kind: tool.arrowKind,
        above: toUnicodeFormula(arrowAbove.trim()),
        below: toUnicodeFormula(arrowBelow.trim()),
      })
      e.currentTarget.setPointerCapture(e.pointerId)
      return
    }

    if (tool.kind === 'curved') {
      const sx = hitAtom ? hitAtom.x : Math.round(x)
      const sy = hitAtom ? hitAtom.y : Math.round(y)
      setDragCurved({
        id: Math.random().toString(36).slice(2, 9),
        x1: sx,
        y1: sy,
        x2: sx,
        y2: sy,
        electrons: tool.electrons,
        flip: e.shiftKey,
      })
      e.currentTarget.setPointerCapture(e.pointerId)
      return
    }

    if (tool.kind === 'shape') {
      if (showShapePalette) setShowShapePalette(false)
      setSelectedShapeId(null)
      setDragShape({
        id: Math.random().toString(36).slice(2, 9),
        kind: tool.shapeKind,
        style: tool.shapeStyle,
        x1: Math.round(x),
        y1: Math.round(y),
        x2: Math.round(x),
        y2: Math.round(y),
        strokeColor: shapeStrokeColor || undefined,
        fillColor: shapeFillColor !== 'transparent' ? shapeFillColor : undefined,
      })
      e.currentTarget.setPointerCapture(e.pointerId)
      return
    }

    if (tool.kind === 'move') {
      // Double-click vào 1 đỉnh hoặc 1 cạnh -> chọn toàn bộ phân tử liên thông (connected component)
      if (e.detail >= 2 && (hitAtom || hitBond)) {
        const seedId = hitAtom ? hitAtom.id : hitBond!.from
        const comp = getConnectedComponent(graph, seedId)
        setSelectedIds((prev) => (e.shiftKey ? new Set([...prev, ...comp]) : comp))
        return
      }
      if (hitAtom) {
        if (e.shiftKey) {
          setSelectedIds((prev) => {
            const next = new Set(prev)
            if (next.has(hitAtom.id)) next.delete(hitAtom.id)
            else next.add(hitAtom.id)
            return next
          })
          return
        }
        setHistory((h) => [...h.slice(-29), graph])
        setFuture([])
        const moveSet = selectedIds.has(hitAtom.id) ? selectedIds : new Set([hitAtom.id])
        if (!selectedIds.has(hitAtom.id)) setSelectedIds(moveSet)
        dragMove.current = { ids: moveSet, lastX: x, lastY: y }
        e.currentTarget.setPointerCapture(e.pointerId)
      } else if (hitBond) {
        if (e.shiftKey) {
          setSelectedIds((prev) => {
            const next = new Set(prev)
            const bothIn = next.has(hitBond.from) && next.has(hitBond.to)
            if (bothIn) {
              next.delete(hitBond.from)
              next.delete(hitBond.to)
            } else {
              next.add(hitBond.from)
              next.add(hitBond.to)
            }
            return next
          })
          return
        }
        setHistory((h) => [...h.slice(-29), graph])
        setFuture([])
        const moveSet =
          selectedIds.has(hitBond.from) && selectedIds.has(hitBond.to)
            ? selectedIds
            : new Set([hitBond.from, hitBond.to])
        setSelectedIds(moveSet)
        dragMove.current = { ids: moveSet, lastX: x, lastY: y }
        e.currentTarget.setPointerCapture(e.pointerId)
      } else {
        const hitShape = [...(graph.shapes ?? [])].reverse().find((sh) => hitTestOrgShape(sh, x, y, 10))
        if (hitShape) {
          setSelectedIds(new Set())
          setSelectedShapeId(hitShape.id)
          setShapeStrokeColor(hitShape.strokeColor ?? '')
          setShapeFillColor(hitShape.fillColor ?? 'transparent')
          setHistory((h) => [...h.slice(-29), graph])
          setFuture([])
          dragMoveShape.current = { id: hitShape.id, lastX: x, lastY: y }
          e.currentTarget.setPointerCapture(e.pointerId)
          return
        }
        setSelectedShapeId(null)
        if (!e.shiftKey) setSelectedIds(new Set())
        setMarquee({ x1: x, y1: y, x2: x, y2: y })
        e.currentTarget.setPointerCapture(e.pointerId)
      }
      return
    }

    if (tool.kind === 'charge') {
      if (hitAtom) applyCharge(hitAtom.id, tool.delta)
      return
    }

    if (tool.kind === 'electrons') {
      if (hitAtom) cycleElectrons(hitAtom.id)
      return
    }

    if (tool.kind === 'atom') {
      if (hitAtom) {
        commit({
          ...graph,
          atoms: graph.atoms.map((a) => (a.id === hitAtom.id ? { ...a, label: tool.label } : a)),
        })
      } else {
        commit({
          ...graph,
          atoms: [
            ...graph.atoms,
            { id: Math.random().toString(36).slice(2, 9), x: Math.round(x), y: Math.round(y), label: tool.label },
          ],
        })
      }
      return
    }

    if (tool.kind === 'chain') {
      const sx = hitAtom ? hitAtom.x : Math.round(x)
      const sy = hitAtom ? hitAtom.y : Math.round(y)
      setDragChain({
        startAtomId: hitAtom?.id ?? null,
        startX: sx,
        startY: sy,
        points: [{ x: sx, y: sy }],
      })
      e.currentTarget.setPointerCapture(e.pointerId)
      return
    }

    if (tool.kind === 'ring') {
      if (tool.chair) {
        commit(addChairRing(graph, x, y))
      } else if (tool.haworth) {
        commit(addHaworthRing(graph, tool.haworth, x, y))
      } else if (hitBond) {
        commit(fuseRingOnBond(graph, hitBond.id, tool.sides, tool.aromatic))
      } else if (hitAtom) {
        commit(attachRingToAtom(graph, hitAtom.id, tool.sides, tool.aromatic))
      } else {
        commit(addRing(graph, tool.sides, x, y, tool.aromatic))
      }
      return
    }

    // tool.kind === 'bond'
    if (hitBond) {
      const order: BondType[] = ['single', 'double', 'triple']
      const nextType =
        hitBond.type === tool.type && order.includes(tool.type)
          ? order[(order.indexOf(hitBond.type) + 1) % order.length]
          : tool.type
      let nextGraph: OrgGraph = {
        ...graph,
        bonds: graph.bonds.map((b) => (b.id === hitBond.id ? { ...b, type: nextType } : b)),
      }
      if (nextType === 'triple') nextGraph = straightenTripleBond(nextGraph, hitBond.id)
      commit(nextGraph)
      return
    }

    if (hitAtom) {
      setDragBond({
        fromAtom: hitAtom,
        startX: hitAtom.x,
        startY: hitAtom.y,
        toX: hitAtom.x,
        toY: hitAtom.y,
        snapAtomId: null,
      })
      e.currentTarget.setPointerCapture(e.pointerId)
    } else {
      // Bắt đầu kéo từ chỗ trống: nếu thả nhanh (<10px) tạo 1 liên kết -30°, nếu kéo dài tạo liên kết theo hướng chuột
      const sx = Math.round(x)
      const sy = Math.round(y)
      setDragBond({ fromAtom: null, startX: sx, startY: sy, toX: sx, toY: sy, snapAtomId: null })
      e.currentTarget.setPointerCapture(e.pointerId)
    }
  }

  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const { x, y } = svgPoint(e)
    setCursorScene({ x, y })

    if (dragChargeRef.current) {
      const targetId = dragChargeRef.current.atomId
      setGraph((g) => ({
        ...g,
        atoms: g.atoms.map((a) => {
          if (a.id !== targetId) return a
          let dx = x - a.x
          let dy = y - a.y
          const d = Math.hypot(dx, dy)
          if (d > 56) {
            dx = (dx / d) * 56
            dy = (dy / d) * 56
          }
          return { ...a, chargeOffset: { dx: Math.round(dx), dy: Math.round(dy) } }
        }),
      }))
      return
    }

    if (dragScissor) {
      setDragScissor({ ...dragScissor, x2: x, y2: y })
      return
    }

    if (dragMoveShape.current) {
      const dx = x - dragMoveShape.current.lastX
      const dy = y - dragMoveShape.current.lastY
      dragMoveShape.current.lastX = x
      dragMoveShape.current.lastY = y
      const sid = dragMoveShape.current.id
      setGraph((g) => ({
        ...g,
        shapes: (g.shapes ?? []).map((sh) =>
          sh.id === sid
            ? { ...sh, x1: Math.round(sh.x1 + dx), y1: Math.round(sh.y1 + dy), x2: Math.round(sh.x2 + dx), y2: Math.round(sh.y2 + dy) }
            : sh,
        ),
      }))
      return
    }

    if (dragMoveShape.current) {
      dragMoveShape.current = null
      return
    }
    if (dragMove.current) {
      let dx = x - dragMove.current.lastX
      let dy = y - dragMove.current.lastY
      dragMove.current.lastX = x
      dragMove.current.lastY = y
      const ids = dragMove.current.ids

      // Đường gióng thông minh (Smart Alignment Guides) căn thẳng hàng ngang/dọc với các đỉnh cố định
      const movedAtoms = graph.atoms.filter((a) => ids.has(a.id))
      const staticAtoms = graph.atoms.filter((a) => !ids.has(a.id))
      let gx: number | undefined
      let gy: number | undefined
      if (!e.altKey && movedAtoms.length > 0 && staticAtoms.length > 0) {
        const refX = movedAtoms.reduce((s, a) => s + a.x, 0) / movedAtoms.length + dx
        const refY = movedAtoms.reduce((s, a) => s + a.y, 0) / movedAtoms.length + dy
        for (const sa of staticAtoms) {
          if (gx === undefined && Math.abs(sa.x - refX) < 5) {
            dx += sa.x - refX
            gx = sa.x
          }
          if (gy === undefined && Math.abs(sa.y - refY) < 5) {
            dy += sa.y - refY
            gy = sa.y
          }
        }
      }
      setGuides({ x: gx, y: gy })

      let nextMovedAtom: OrgAtom | null = null
      setGraph((g) => {
        const nextAtoms = g.atoms.map((a) => {
          if (!ids.has(a.id)) return a
          const updated = { ...a, x: Math.round(a.x + dx), y: Math.round(a.y + dy) }
          if (ids.size === 1) nextMovedAtom = updated
          return updated
        })
        return { ...g, atoms: nextAtoms }
      })
      // Nếu đang kéo 1 đỉnh duy nhất gần 1 đỉnh khác -> hiện vòng snap xanh báo hiệu sẽ gộp (merge) khi thả
      if (ids.size === 1) {
        const draggedId = [...ids][0]
        const target = graph.atoms.find(
          (a) => a.id !== draggedId && dist(a.x, a.y, nextMovedAtom ? (nextMovedAtom as OrgAtom).x : x, nextMovedAtom ? (nextMovedAtom as OrgAtom).y : y) < atomHitR,
        )
        setMergeTargetId(target?.id ?? null)
      } else {
        setMergeTargetId(null)
      }
      return
    }
    if (marquee) {
      setMarquee({ ...marquee, x2: x, y2: y })
      return
    }
    if (dragBracket) {
      setDragBracket({ ...dragBracket, x2: Math.round(x), y2: Math.round(y) })
      return
    }
    if (dragReaction) {
      const ny = Math.abs(y - dragReaction.y1) < 18 ? dragReaction.y1 : Math.round(y)
      setDragReaction({ ...dragReaction, x2: Math.round(x), y2: ny })
      return
    }
    if (dragCurved) {
      setDragCurved({ ...dragCurved, x2: Math.round(x), y2: Math.round(y), flip: e.shiftKey })
      return
    }
    if (dragShape) {
      let nx = Math.round(x)
      let ny = Math.round(y)
      const isLineLike =
        dragShape.kind === 'line' ||
        dragShape.kind === 'dashed-line' ||
        dragShape.kind === 'wavy-line' ||
        dragShape.kind === 'bold-line'
      if (isLineLike && e.shiftKey) {
        const dx = nx - dragShape.x1
        const dy = ny - dragShape.y1
        const len = Math.hypot(dx, dy)
        const ang = Math.round(Math.atan2(dy, dx) / (Math.PI / 12)) * (Math.PI / 12)
        nx = Math.round(dragShape.x1 + Math.cos(ang) * len)
        ny = Math.round(dragShape.y1 + Math.sin(ang) * len)
      }
      setDragShape({ ...dragShape, x2: nx, y2: ny })
      return
    }
    if (dragChain) {
      const pts = computeZigzagChain(dragChain.startX, dragChain.startY, x, y, e.shiftKey)
      setDragChain({ ...dragChain, points: pts })
      return
    }
    if (dragBond) {
      const hit = findNearestAtom(graph, x, y, atomHitR)
      if (hit && hit.id !== dragBond.fromAtom?.id) {
        setDragBond({ ...dragBond, toX: hit.x, toY: hit.y, snapAtomId: hit.id })
        setMergeTargetId(hit.id)
      } else if (Math.hypot(x - dragBond.startX, y - dragBond.startY) < 10) {
        setDragBond({ ...dragBond, toX: dragBond.startX, toY: dragBond.startY, snapAtomId: null })
        setMergeTargetId(null)
      } else {
        const p = snapAnglePoint(dragBond.startX, dragBond.startY, x, y, e.shiftKey)
        const snapEnd = findNearestAtom(graph, p.x, p.y, 12)
        if (snapEnd && snapEnd.id !== dragBond.fromAtom?.id) {
          setDragBond({ ...dragBond, toX: snapEnd.x, toY: snapEnd.y, snapAtomId: snapEnd.id })
          setMergeTargetId(snapEnd.id)
        } else {
          setDragBond({ ...dragBond, toX: p.x, toY: p.y, snapAtomId: null })
          setMergeTargetId(null)
        }
      }
      return
    }
    const nearAtom = findNearestAtom(graph, x, y, atomHitR)
    setHoverAtomId(nearAtom?.id ?? null)
    const nearBond = nearAtom ? null : findNearestBond(graph, x, y, bondHitR)
    setHoverBondId(nearBond?.id ?? null)
  }

  const onPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (dragChargeRef.current) {
      dragChargeRef.current = null
      setDraggingChargeId(null)
      return
    }
    if (dragScissor) {
      const sc = dragScissor
      setDragScissor(null)
      const res = sliceBondFragments(graph, sc.x1, sc.y1, sc.x2, sc.y2)
      if (res && res.fragments.length > 0) {
        setMsResult({ x1: sc.x1, y1: sc.y1, x2: sc.x2, y2: sc.y2, fragments: res.fragments })
      } else {
        setMsResult(null)
      }
      return
    }
    if (dragMoveShape.current) {
      dragMoveShape.current = null
      return
    }
    if (dragMove.current) {
      const movedIds = dragMove.current.ids
      dragMove.current = null
      setGuides({})
      if (movedIds.size === 1 && mergeTargetId) {
        const draggedId = [...movedIds][0]
        setGraph((g) => mergeAtomPair(g, draggedId, mergeTargetId))
        setSelectedIds(new Set([mergeTargetId]))
      }
      setMergeTargetId(null)
      return
    }
    if (marquee) {
      const minX = Math.min(marquee.x1, marquee.x2)
      const maxX = Math.max(marquee.x1, marquee.x2)
      const minY = Math.min(marquee.y1, marquee.y2)
      const maxY = Math.max(marquee.y1, marquee.y2)
      setMarquee(null)
      if (maxX - minX > 4 || maxY - minY > 4) {
        setSelectedIds(
          new Set(
            graph.atoms
              .filter((a) => a.x >= minX && a.x <= maxX && a.y >= minY && a.y <= maxY)
              .map((a) => a.id),
          ),
        )
      }
      return
    }
    if (dragBracket) {
      const br = dragBracket
      setDragBracket(null)
      if (Math.abs(br.x2 - br.x1) > 12 && Math.abs(br.y2 - br.y1) > 12) {
        commit({ ...graph, brackets: [...(graph.brackets ?? []), br] })
      }
      return
    }
    if (dragReaction) {
      const ra = dragReaction
      setDragReaction(null)
      if (dist(ra.x1, ra.y1, ra.x2, ra.y2) > 16) {
        commit({ ...graph, reactionArrows: [...(graph.reactionArrows ?? []), ra] })
      }
      return
    }
    if (dragCurved) {
      const ca = dragCurved
      setDragCurved(null)
      if (dist(ca.x1, ca.y1, ca.x2, ca.y2) > 14) {
        commit({ ...graph, curvedArrows: [...(graph.curvedArrows ?? []), ca] })
      }
      return
    }
    if (dragShape) {
      let sh = dragShape
      setDragShape(null)
      // Nếu chỉ click nhanh (< 8px) -> đặt sẵn kích thước chuẩn gọn đẹp ngay tại tâm điểm click
      if (dist(sh.x1, sh.y1, sh.x2, sh.y2) < 8) {
        const cx = sh.x1
        const cy = sh.y1
        if (sh.kind === 'circle') {
          sh = { ...sh, x1: cx - 24, y1: cy - 24, x2: cx + 24, y2: cy + 24 }
        } else if (sh.kind === 'oval' || sh.kind === 'rounded-rect' || sh.kind === 'rect') {
          sh = { ...sh, x1: cx - 34, y1: cy - 20, x2: cx + 34, y2: cy + 20 }
        } else if (sh.kind === 'line' || sh.kind === 'dashed-line' || sh.kind === 'wavy-line' || sh.kind === 'bold-line') {
          sh = { ...sh, x1: cx - 28, y1: cy - 22, x2: cx + 28, y2: cy + 22 }
        } else {
          sh = { ...sh, x1: cx - 26, y1: cy, x2: cx + 26, y2: cy }
        }
      }
      commit({ ...graph, shapes: [...(graph.shapes ?? []), sh] })
      return
    }
    if (dragChain) {
      const { points, startAtomId } = dragChain
      setDragChain(null)
      if (points.length >= 2) commit(addChainPoints(graph, points, startAtomId))
      return
    }
    if (!dragBond || tool.kind !== 'bond') return
    const { x, y } = svgPoint(e)
    const { fromAtom, startX, startY, toX, toY, snapAtomId } = dragBond
    setDragBond(null)
    setMergeTargetId(null)

    const moved = Math.hypot(x - startX, y - startY)
    if (!fromAtom) {
      // Kéo hoặc click từ chỗ trống
      const a1: OrgAtom = { id: Math.random().toString(36).slice(2, 9), x: startX, y: startY, label: '' }
      if (moved < 10) {
        const a2: OrgAtom = {
          id: Math.random().toString(36).slice(2, 9),
          x: Math.round(startX + Math.cos(-Math.PI / 6) * BOND_LEN),
          y: Math.round(startY + Math.sin(-Math.PI / 6) * BOND_LEN),
          label: '',
        }
        commit({
          ...graph,
          atoms: [...graph.atoms, a1, a2],
          bonds: [...graph.bonds, { id: Math.random().toString(36).slice(2, 9), from: a1.id, to: a2.id, type: tool.type }],
        })
      } else if (snapAtomId) {
        commit(addOrUpdateBond({ ...graph, atoms: [...graph.atoms, a1] }, a1.id, snapAtomId, tool.type))
      } else {
        const a2: OrgAtom = { id: Math.random().toString(36).slice(2, 9), x: toX, y: toY, label: '' }
        commit({
          ...graph,
          atoms: [...graph.atoms, a1, a2],
          bonds: [...graph.bonds, { id: Math.random().toString(36).slice(2, 9), from: a1.id, to: a2.id, type: tool.type }],
        })
      }
      return
    }

    // Kéo hoặc click từ đỉnh có sẵn
    if (moved < 10) {
      const ang = nextBondAngle(graph, fromAtom)
      const nx = Math.round(fromAtom.x + Math.cos(ang) * BOND_LEN)
      const ny = Math.round(fromAtom.y + Math.sin(ang) * BOND_LEN)
      const hit = findNearestAtom(graph, nx, ny, 14)
      if (hit && hit.id !== fromAtom.id) {
        commit(addOrUpdateBond(graph, fromAtom.id, hit.id, tool.type))
      } else {
        const newAtom: OrgAtom = { id: Math.random().toString(36).slice(2, 9), x: nx, y: ny, label: '' }
        commit(addOrUpdateBond({ ...graph, atoms: [...graph.atoms, newAtom] }, fromAtom.id, newAtom.id, tool.type))
      }
      return
    }

    if (snapAtomId && snapAtomId !== fromAtom.id) {
      commit(addOrUpdateBond(graph, fromAtom.id, snapAtomId, tool.type))
    } else {
      const newAtom: OrgAtom = { id: Math.random().toString(36).slice(2, 9), x: toX, y: toY, label: '' }
      commit(addOrUpdateBond({ ...graph, atoms: [...graph.atoms, newAtom] }, fromAtom.id, newAtom.id, tool.type))
    }
  }

  const applyCustomAtom = () => {
    const formatted = toUnicodeFormula(customGroup.trim())
    if (!formatted) return
    setTool({ kind: 'atom', label: formatted })
  }

  const stroke = isDark ? '#f5f5f0' : '#1e1e1e'
  const atomMap = useMemo(() => new Map(graph.atoms.map((a) => [a.id, a])), [graph.atoms])
  const labelMap = useMemo(
    () => new Map(graph.atoms.map((a) => [a.id, layoutAtomLabel(graph, a, renderOpts)])),
    [graph, renderOpts],
  )
  const marksMap = useMemo(
    () => new Map(graph.atoms.map((a) => [a.id, layoutAtomMarks(graph, a, labelMap.get(a.id) ?? null, renderOpts)])),
    [graph, labelMap, renderOpts],
  )

  // Bóng mờ (ghost preview) vị trí vòng sẽ đặt trước khi click (ReShiki parity: preview === committed edit)
  const ringGhost = useMemo(() => {
    if (tool.kind !== 'ring' || !cursorScene) return null
    const { x, y } = cursorScene
    let preview: OrgGraph
    if (tool.chair) {
      preview = addChairRing(graph, x, y)
    } else if (tool.haworth) {
      preview = addHaworthRing(graph, tool.haworth, x, y)
    } else if (hoverBondId) {
      preview = fuseRingOnBond(graph, hoverBondId, tool.sides, tool.aromatic)
    } else if (hoverAtomId) {
      preview = attachRingToAtom(graph, hoverAtomId, tool.sides, tool.aromatic)
    } else {
      preview = addRing(graph, tool.sides, x, y, tool.aromatic)
    }
    const existingBondIds = new Set(graph.bonds.map((b) => b.id))
    const newBonds = preview.bonds.filter((b) => !existingBondIds.has(b.id))
    const pAtomMap = new Map(preview.atoms.map((a) => [a.id, a]))
    return { newBonds, pAtomMap, preview }
  }, [tool, cursorScene, graph, hoverBondId, hoverAtomId, atomMap])

  const svgCursor =
    tool.kind === 'move'
      ? dragMove.current
        ? 'cursor-grabbing'
        : hoverAtomId || hoverBondId
          ? 'cursor-grab'
          : 'cursor-default'
      : tool.kind === 'erase' || ((tool.kind === 'atom' || tool.kind === 'charge' || tool.kind === 'electrons' || tool.kind === 'locant') && hoverAtomId)
        ? 'cursor-pointer'
        : 'cursor-crosshair'

  const isSelected = (t: Tool) => JSON.stringify(t) === JSON.stringify(tool)
  const dockSurface = isDark
    ? 'border-slate-700/80 bg-slate-900/85 text-slate-100'
    : 'border-slate-200/90 bg-white/88 text-slate-700'
  const toolBtn = (active: boolean) =>
    `flex items-center justify-center rounded border px-1.5 py-1 text-[11px] font-medium transition ${
      active
        ? 'border-indigo-500 bg-indigo-600 text-white shadow-sm'
        : isDark
          ? 'border-slate-700/80 bg-slate-800/80 text-slate-200 hover:bg-slate-700'
          : 'border-slate-200/80 bg-white/85 text-slate-700 hover:bg-slate-100'
    }`
  const actionBtn = isDark
    ? 'rounded border border-slate-700/80 bg-slate-800/80 px-1.5 py-1 text-slate-200 hover:bg-slate-700 disabled:opacity-35'
    : 'rounded border border-slate-200/80 bg-white/85 px-1.5 py-1 text-slate-700 hover:bg-slate-100 disabled:opacity-35'
  const sepV = isDark ? 'h-4 w-px bg-slate-700' : 'h-4 w-px bg-slate-300'
  const sepH = isDark ? 'my-1 h-px w-full bg-slate-700/80' : 'my-1 h-px w-full bg-slate-200'

  return (
    <div className="pointer-events-none absolute inset-0 z-40 ring-2 ring-inset ring-indigo-500/40">
      {/* Lớp SVG trong suốt phủ 100% mặt bảng, đồng bộ tuyệt đối tọa độ pan/zoom Excalidraw */}
      <svg
        ref={svgRef}
        viewBox={`${vbX} ${vbY} ${vbW} ${vbH}`}
        className={`pointer-events-auto block h-full w-full select-none bg-transparent ${svgCursor}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onContextMenu={(e) => {
          e.preventDefault()
          const { x, y } = svgPoint(e)
          const ha = findNearestAtom(graph, x, y, atomHitR)
          const hb = ha ? null : findNearestBond(graph, x, y, bondHitR)
          setCtxMenu({ x: e.clientX, y: e.clientY, atomId: ha?.id ?? null, bondId: hb?.id ?? null })
        }}
        onPointerLeave={() => {
          setHoverAtomId(null)
          setHoverBondId(null)
          setCursorScene(null)
          setMergeTargetId(null)
        }}
      >
        {/* Hình vẽ ChemDraw (Hình tròn, Elip, Chữ nhật 3D/bóng đổ, Đường sóng/đậm, Cung tròn 90°–270°) */}
        {[...(graph.shapes ?? []), ...(dragShape ? [dragShape] : [])].map((sh) => (
          <RenderOrgShape
            key={sh.id}
            s={sh}
            stroke={stroke}
            isDark={isDark}
            isDraft={sh === dragShape}
            isSelected={sh.id === selectedShapeId}
          />
        ))}

        {/* Các liên kết (chuẩn ACS Document 1996) */}
        <g fill="none" stroke={stroke} strokeWidth={ACS_LINE_WIDTH} strokeLinecap="round" strokeLinejoin="round">
          {graph.bonds.map((b) => {
            const geom = computeBondGeometry(graph, b, labelMap, atomMap)
            if (!geom) return null
            const isHover = hoverBondId === b.id
            const a1 = atomMap.get(b.from)
            const a2 = atomMap.get(b.to)
            return (
              <g key={b.id}>
                {isHover && a1 && a2 && (
                  <line x1={a1.x} y1={a1.y} x2={a2.x} y2={a2.y} stroke="rgba(99,102,241,0.32)" strokeWidth={9} />
                )}
                {geom.lines.map((l, idx) => (
                  <line
                    key={idx}
                    x1={l.x1}
                    y1={l.y1}
                    x2={l.x2}
                    y2={l.y2}
                    strokeWidth={l.strokeWidth ?? ACS_LINE_WIDTH}
                    strokeDasharray={l.dashArray}
                  />
                ))}
                {geom.dots?.map((d, idx) => (
                  <circle key={idx} cx={d.x} cy={d.y} r={d.r} fill={stroke} stroke="none" />
                ))}
                {geom.polygon && <polygon fill={stroke} stroke="none" points={geom.polygon} />}
              </g>
            )
          })}

          {dragBond && (dragBond.toX !== dragBond.startX || dragBond.toY !== dragBond.startY) && (
            <line
              x1={dragBond.startX}
              y1={dragBond.startY}
              x2={dragBond.toX}
              y2={dragBond.toY}
              stroke="#6366f1"
              strokeWidth={ACS_LINE_WIDTH + 0.4}
              strokeDasharray="5 3"
              opacity={0.85}
            />
          )}

          {/* Bóng mờ (ghost preview) vị trí vòng trước khi click */}
          {ringGhost && (
            <g stroke="#6366f1" strokeWidth={ACS_LINE_WIDTH} strokeDasharray="4 3" opacity={0.6}>
              {ringGhost.newBonds.map((b) => {
                const a1 = ringGhost.pAtomMap.get(b.from)
                const a2 = ringGhost.pAtomMap.get(b.to)
                if (!a1 || !a2) return null
                return <line key={b.id} x1={a1.x} y1={a1.y} x2={a2.x} y2={a2.y} />
              })}
            </g>
          )}

          {dragChain && dragChain.points.length >= 2 && (
            <g>
              <polyline
                points={dragChain.points.map((p) => `${p.x},${p.y}`).join(' ')}
                strokeDasharray="5 3"
                opacity={0.85}
              />
              <text
                x={dragChain.points[dragChain.points.length - 1].x + 10}
                y={dragChain.points[dragChain.points.length - 1].y - 10}
                fill="#6366f1"
                stroke="none"
                fontFamily={ACS_FONT_FAMILY}
                fontSize={14}
                fontWeight="bold"
              >
                C{dragChain.points.length}
              </text>
            </g>
          )}
        </g>

        {marquee && (
          <rect
            x={Math.min(marquee.x1, marquee.x2)}
            y={Math.min(marquee.y1, marquee.y2)}
            width={Math.abs(marquee.x2 - marquee.x1)}
            height={Math.abs(marquee.y2 - marquee.y1)}
            fill="rgba(99,102,241,0.12)"
            stroke="#6366f1"
            strokeWidth="1.2"
            strokeDasharray="4 3"
          />
        )}

        {/* Dấu ngoặc Polyme [...]n & TS [...]‡ */}
        {[...(graph.brackets ?? []), ...(dragBracket ? [dragBracket] : [])].map((br) => {
          const lx = Math.min(br.x1, br.x2)
          const rx = Math.max(br.x1, br.x2)
          const ty = Math.min(br.y1, br.y2)
          const by = Math.max(br.y1, br.y2)
          const lip = 8
          return (
            <g key={br.id}>
              <path d={`M ${lx + lip} ${ty} H ${lx} V ${by} H ${lx + lip}`} stroke={stroke} strokeWidth={ACS_LINE_WIDTH} fill="none" />
              <path d={`M ${rx - lip} ${ty} H ${rx} V ${by} H ${rx - lip}`} stroke={stroke} strokeWidth={ACS_LINE_WIDTH} fill="none" />
              {br.kind === 'ts' ? (
                <text x={rx + 4} y={ty + 10} fontFamily={ACS_FONT_FAMILY} fontSize={18} fill={stroke}>
                  ‡
                </text>
              ) : (
                br.subscript && (
                  <text x={rx + 4} y={by + 5} fontFamily={ACS_FONT_FAMILY} fontSize={18} fontStyle="italic" fill={stroke}>
                    {br.subscript}
                  </text>
                )
              )}
            </g>
          )
        })}

        {/* Dấu + */}
        {(graph.plusSigns ?? []).map((p) => (
          <text
            key={p.id}
            x={p.x}
            y={p.y + 8}
            textAnchor="middle"
            dominantBaseline="alphabetic"
            fontFamily={ACS_FONT_FAMILY}
            fontSize={26}
            fill={stroke}
          >
            +
          </text>
        ))}

        {/* Mũi tên phản ứng */}
        {[...(graph.reactionArrows ?? []), ...(dragReaction ? [dragReaction] : [])].map((ra) => {
          const dx = ra.x2 - ra.x1
          const dy = ra.y2 - ra.y1
          const len = Math.hypot(dx, dy) || 1
          const ux = dx / len
          const uy = dy / len
          const nx = -uy
          const ny = ux
          const mx = (ra.x1 + ra.x2) / 2
          const my = (ra.y1 + ra.y2) / 2
          return (
            <g key={ra.id} stroke={stroke} strokeWidth={ACS_LINE_WIDTH} fill="none">
              {ra.kind === 'equilibrium' ? (
                <>
                  <line x1={ra.x1 + nx * 3.2} y1={ra.y1 + ny * 3.2} x2={ra.x2 + nx * 3.2} y2={ra.y2 + ny * 3.2} />
                  <path d={`M ${ra.x2 + nx * 3.2} ${ra.y2 + ny * 3.2} L ${ra.x2 + nx * 3.2 - ux * 9 + nx * 4} ${ra.y2 + ny * 3.2 - uy * 9 + ny * 4}`} />
                  <line x1={ra.x1 - nx * 3.2} y1={ra.y1 - ny * 3.2} x2={ra.x2 - nx * 3.2} y2={ra.y2 - ny * 3.2} />
                  <path d={`M ${ra.x1 - nx * 3.2} ${ra.y1 - ny * 3.2} L ${ra.x1 - nx * 3.2 + ux * 9 - nx * 4} ${ra.y1 - ny * 3.2 + uy * 9 - ny * 4}`} />
                </>
              ) : (
                <>
                  <line x1={ra.x1} y1={ra.y1} x2={ra.x2} y2={ra.y2} />
                  <polygon
                    fill={stroke}
                    stroke="none"
                    points={`${ra.x2},${ra.y2} ${ra.x2 - ux * 10 + nx * 4},${ra.y2 - uy * 10 + ny * 4} ${ra.x2 - ux * 10 - nx * 4},${ra.y2 - uy * 10 - ny * 4}`}
                  />
                  {ra.kind === 'resonance' && (
                    <polygon
                      fill={stroke}
                      stroke="none"
                      points={`${ra.x1},${ra.y1} ${ra.x1 + ux * 10 + nx * 4},${ra.y1 + uy * 10 + ny * 4} ${ra.x1 + ux * 10 - nx * 4},${ra.y1 + uy * 10 - ny * 4}`}
                    />
                  )}
                </>
              )}
              {ra.above && (
                <text x={mx} y={my - 10} textAnchor="middle" dominantBaseline="alphabetic" fontFamily={ACS_FONT_FAMILY} fontSize={16} fill={stroke} stroke="none">
                  {buildFormulaTspans(ra.above, 16).map((sp, idx) => (
                    <tspan key={idx} fontSize={sp.fontSize} dy={sp.dy}>
                      {sp.text}
                    </tspan>
                  ))}
                </text>
              )}
              {ra.below && (
                <text x={mx} y={my + 20} textAnchor="middle" dominantBaseline="alphabetic" fontFamily={ACS_FONT_FAMILY} fontSize={16} fill={stroke} stroke="none">
                  {buildFormulaTspans(ra.below, 16).map((sp, idx) => (
                    <tspan key={idx} fontSize={sp.fontSize} dy={sp.dy}>
                      {sp.text}
                    </tspan>
                  ))}
                </text>
              )}
            </g>
          )
        })}

        {/* Mũi tên cong cơ chế */}
        {[...(graph.curvedArrows ?? []), ...(dragCurved ? [dragCurved] : [])].map((ca) => {
          const g = computeCurvedArrowGeometry(ca)
          const isDraft = ca === dragCurved
          return (
            <g key={ca.id} opacity={isDraft ? 0.75 : 1}>
              <path d={g.path} stroke={stroke} strokeWidth={1.4} strokeDasharray={isDraft ? '4 3' : undefined} fill="none" />
              {ca.electrons === 1 ? (
                <path d={g.head} stroke={stroke} strokeWidth={1.4} fill="none" />
              ) : (
                <polygon fill={stroke} stroke="none" points={g.head} />
              )}
            </g>
          )
        })}

        {/* Nhãn nguyên tử, điện tích, electron, đánh số IUPAC, cảnh báo hóa trị & hover */}
        {graph.atoms.map((a) => {
          const lbl = labelMap.get(a.id)
          const mk = marksMap.get(a.id)
          const loc = layoutAtomLocant(graph, a)
          const valenceMsg = valenceErrors.get(a.id)
          const isSel = selectedIds.has(a.id)
          const atomColor = elementInkColor(lbl?.text ?? a.label, stroke, renderOpts)
          return (
            <g key={a.id}>
              {isSel && <circle cx={a.x} cy={a.y} r="12" fill="rgba(14,165,233,0.18)" stroke="#0284c7" strokeWidth="1.4" />}
              {valenceMsg && (
                <circle cx={a.x} cy={a.y} r="14" fill="rgba(239,68,68,0.22)" stroke="#ef4444" strokeWidth="1.5" strokeDasharray="3 2">
                  <title>{valenceMsg}</title>
                </circle>
              )}
              {hoverAtomId === a.id && (
                <circle cx={a.x} cy={a.y} r="10" fill="rgba(99,102,241,0.22)" stroke="#6366f1" strokeWidth="1.2" />
              )}
              {mergeTargetId === a.id && (
                <circle cx={a.x} cy={a.y} r="13" fill="rgba(16,185,129,0.25)" stroke="#10b981" strokeWidth="2" />
              )}
              {lbl && (
                <text
                  x={lbl.textX}
                  y={lbl.baselineY}
                  textAnchor={lbl.textAnchor}
                  dominantBaseline="alphabetic"
                  fontFamily={ACS_FONT_FAMILY}
                  fontSize={ACS_FONT_SIZE}
                  fill={atomColor}
                >
                  {buildFormulaTspans(lbl.text, ACS_FONT_SIZE).map((sp, idx) => (
                    <tspan key={idx} fontSize={sp.fontSize} dy={sp.dy}>
                      {sp.text}
                    </tspan>
                  ))}
                </text>
              )}
              {mk && (
                <>
                  {(mk.chargeCircle || mk.chargeText) && (
                    <g
                      className={draggingChargeId === a.id ? 'cursor-grabbing' : 'cursor-grab'}
                      onPointerDown={(ev) => {
                        if (ev.button !== 0) return
                        ev.stopPropagation()
                        setHistory((h) => [...h.slice(-29), graph])
                        setFuture([])
                        dragChargeRef.current = { atomId: a.id }
                        setDraggingChargeId(a.id)
                        svgRef.current?.setPointerCapture(ev.pointerId)
                      }}
                      onDoubleClick={(ev) => {
                        ev.stopPropagation()
                        commit({
                          ...graph,
                          atoms: graph.atoms.map((at) => (at.id === a.id ? { ...at, chargeOffset: undefined } : at)),
                        })
                      }}
                    >
                      <title>Kéo thả để đặt vị trí điện tích · Double-click để đặt lại mặc định</title>
                      <circle
                        cx={mk.chargeCircle ? mk.chargeCircle.cx : mk.chargeX + mk.chargeText.length * 4.5}
                        cy={mk.chargeCircle ? mk.chargeCircle.cy : mk.chargeY - 5}
                        r={11}
                        fill="transparent"
                      />
                      {mk.chargeCircle ? (
                        <>
                          <circle cx={mk.chargeCircle.cx} cy={mk.chargeCircle.cy} r={mk.chargeCircle.r} fill="none" stroke={atomColor} strokeWidth="1.1" />
                          <text x={mk.chargeCircle.cx} y={mk.chargeCircle.cy + 4.5} textAnchor="middle" dominantBaseline="alphabetic" fontFamily={ACS_FONT_FAMILY} fontSize={13} fontWeight="600" fill={atomColor}>
                            {mk.chargeText}
                          </text>
                        </>
                      ) : (
                        <text x={mk.chargeX} y={mk.chargeY} textAnchor="start" dominantBaseline="alphabetic" fontFamily={ACS_FONT_FAMILY} fontSize={16} fontWeight="600" fill={atomColor}>
                          {mk.chargeText}
                        </text>
                      )}
                    </g>
                  )}
                  {mk.dots.map((d, idx) => (
                    <circle key={idx} cx={d.x} cy={d.y} r={d.r} fill={atomColor} />
                  ))}
                </>
              )}
              {loc && (
                <text x={loc.x} y={loc.y} textAnchor="middle" dominantBaseline="alphabetic" fontFamily={ACS_FONT_FAMILY} fontSize={13} fill={stroke}>
                  {loc.text}
                </text>
              )}
            </g>
          )
        })}

        {/* Nhãn lập thể CIP (R)/(S) và (E)/(Z) (Times New Roman in nghiêng) */}
        {stereoLabels.map((st) => (
          <text
            key={st.id}
            x={st.x}
            y={st.y}
            textAnchor="middle"
            dominantBaseline="alphabetic"
            fontFamily={ACS_FONT_FAMILY}
            fontSize={13}
            fontStyle="italic"
            fill={isDark ? '#fde047' : '#7c3aed'}
          >
            {st.text}
          </text>
        ))}

        {/* Đánh số hợp chất tự động 1, 2, 3... dưới mỗi phân tử */}
        {compoundNums.map((cn) => (
          <text
            key={cn.num}
            x={cn.x}
            y={cn.y}
            textAnchor="middle"
            dominantBaseline="alphabetic"
            fontFamily={ACS_FONT_FAMILY}
            fontSize={15}
            fontWeight="700"
            fill={stroke}
          >
            {cn.num}
          </text>
        ))}

        {/* Đường gióng thông minh khi kéo đỉnh/phân tử */}
        {guides.x !== undefined && (
          <line x1={guides.x} y1={vbY} x2={guides.x} y2={vbY + vbH} stroke="#06b6d4" strokeWidth={0.9} strokeDasharray="4 4" />
        )}
        {guides.y !== undefined && (
          <line x1={vbX} y1={guides.y} x2={vbX + vbW} y2={guides.y} stroke="#06b6d4" strokeWidth={0.9} strokeDasharray="4 4" />
        )}

        {/* Đường kéo cắt phổ khối MS Scissors & thẻ kết quả m/z */}
        {dragScissor && (
          <line
            x1={dragScissor.x1}
            y1={dragScissor.y1}
            x2={dragScissor.x2}
            y2={dragScissor.y2}
            stroke="#e11d48"
            strokeWidth={1.6}
            strokeDasharray="5 3"
          />
        )}
        {msResult && (
          <g>
            <line
              x1={msResult.x1}
              y1={msResult.y1}
              x2={msResult.x2}
              y2={msResult.y2}
              stroke="#e11d48"
              strokeWidth={1.5}
              strokeDasharray="5 3"
            />
            {msResult.fragments.map((f) => (
              <g key={f.id}>
                <rect x={f.x - 52} y={f.y - 16} width={104} height={22} rx={5} fill="white" fillOpacity={0.94} stroke={f.color} strokeWidth={1.2} />
                <text
                  x={f.x}
                  y={f.y - 1}
                  textAnchor="middle"
                  dominantBaseline="alphabetic"
                  fontFamily={ACS_FONT_FAMILY}
                  fontSize={12}
                  fontWeight="600"
                  fill={f.color}
                >
                  {buildFormulaTspans(`${f.formulaUnicode} · ${f.exactMass.toFixed(2)}`, 12).map((sp, idx) => (
                    <tspan key={idx} fontSize={sp.fontSize} dy={sp.dy}>
                      {sp.text}
                    </tspan>
                  ))}
                </text>
              </g>
            ))}
          </g>
        )}
      </svg>

      {/* Ô sửa nhãn nguyên tử trực tiếp trên mặt bảng (Inline Atom Text Editor) */}
      {inlineEdit && (
        <input
          autoFocus
          value={inlineEdit.value}
          onChange={(e) => setInlineEdit({ ...inlineEdit, value: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              commitInlineEdit()
            } else if (e.key === 'Escape') {
              e.preventDefault()
              setInlineEdit(null)
            }
          }}
          onBlur={commitInlineEdit}
          placeholder="OH, COOH, Ts..."
          style={{
            left: `${(inlineEdit.x + vp.scrollX) * vp.zoom}px`,
            top: `${(inlineEdit.y + vp.scrollY) * vp.zoom}px`,
            fontFamily: ACS_FONT_FAMILY,
          }}
          className="pointer-events-auto absolute z-50 w-24 -translate-x-1/2 -translate-y-1/2 rounded border-2 border-indigo-500 bg-white px-1.5 py-0.5 text-center text-sm font-medium text-slate-900 shadow-lg outline-none"
        />
      )}

      {/* Menu chuột phải chuẩn ReShiki */}
      {ctxMenu && (
        <div
          style={{ left: ctxMenu.x, top: ctxMenu.y }}
          className="pointer-events-auto fixed z-[60] w-52 rounded-lg border border-slate-200 bg-white py-1 text-xs text-slate-700 shadow-2xl"
        >
          {ctxMenu.atomId && (
            <>
              <button
                onClick={() => {
                  const a = graph.atoms.find((at) => at.id === ctxMenu.atomId)
                  if (a) setInlineEdit({ atomId: a.id, x: a.x, y: a.y, value: a.label })
                  setCtxMenu(null)
                }}
                className="flex w-full items-center justify-between px-3 py-1.5 text-left hover:bg-indigo-50"
              >
                <span>Đổi nhãn nguyên tử...</span>
                <span className="text-[10px] text-slate-400">Enter</span>
              </button>
              {(() => {
                const a = graph.atoms.find((at) => at.id === ctxMenu.atomId)
                return a && canExpandAbbreviation(a.label) ? (
                  <button
                    onClick={() => {
                      const next = expandAbbreviation(graph, a.id)
                      if (next) commit(next)
                      setCtxMenu(null)
                    }}
                    className="flex w-full items-center justify-between px-3 py-1.5 text-left text-indigo-700 hover:bg-indigo-50"
                  >
                    <span>Bung nhóm {a.label}</span>
                  </button>
                ) : null
              })()}
              <button
                onClick={() => {
                  commit(deleteAtom(graph, ctxMenu.atomId!))
                  setCtxMenu(null)
                }}
                className="flex w-full items-center justify-between px-3 py-1.5 text-left text-red-600 hover:bg-red-50"
              >
                <span>Xóa nguyên tử</span>
                <span className="text-[10px] text-red-400">Del</span>
              </button>
              <div className="my-1 border-t border-slate-100" />
            </>
          )}
          {ctxMenu.bondId && (
            <>
              <button
                onClick={() => {
                  commit(deleteBond(graph, ctxMenu.bondId!))
                  setCtxMenu(null)
                }}
                className="flex w-full items-center justify-between px-3 py-1.5 text-left text-red-600 hover:bg-red-50"
              >
                <span>Xóa liên kết</span>
                <span className="text-[10px] text-red-400">Del</span>
              </button>
              <div className="my-1 border-t border-slate-100" />
            </>
          )}
          <button
            onClick={() => {
              commit(cleanupGraph(graph, selectedIds))
              setCtxMenu(null)
            }}
            className="flex w-full items-center justify-between px-3 py-1.5 text-left hover:bg-indigo-50"
          >
            <span>Làm đẹp cấu trúc 2D</span>
            <span className="text-[10px] text-slate-400">Ctrl+Shift+K</span>
          </button>
          <button
            onClick={() => {
              commit(expandAllAbbreviations(graph))
              setCtxMenu(null)
            }}
            className="flex w-full items-center justify-between px-3 py-1.5 text-left hover:bg-indigo-50"
          >
            <span>Bung tất cả nhóm viết tắt</span>
          </button>
          <button
            onClick={() => {
              commit(transformAtoms(graph, selectedIds, 'flipH'))
              setCtxMenu(null)
            }}
            className="flex w-full items-center justify-between px-3 py-1.5 text-left hover:bg-indigo-50"
          >
            <span>Lật ngang</span>
          </button>
          <button
            onClick={() => {
              commit(transformAtoms(graph, selectedIds, 'rotate30'))
              setCtxMenu(null)
            }}
            className="flex w-full items-center justify-between px-3 py-1.5 text-left hover:bg-indigo-50"
          >
            <span>Xoay 30°</span>
          </button>
          <div className="my-1 border-t border-slate-100" />
          <button
            onClick={() => {
              void handleCopyForWord()
              setCtxMenu(null)
            }}
            className="flex w-full items-center justify-between px-3 py-1.5 text-left font-medium text-indigo-700 hover:bg-indigo-50"
          >
            <span>Copy ảnh cho Word (sửa được)</span>
            <span className="text-[10px] text-indigo-400">Ctrl+C</span>
          </button>
          <button
            onClick={() => {
              void handleCopySmiles()
              setCtxMenu(null)
            }}
            className="flex w-full items-center justify-between px-3 py-1.5 text-left hover:bg-indigo-50"
          >
            <span>Copy SMILES</span>
          </button>
          <button
            onClick={() => {
              void handleCopyMolfile()
              setCtxMenu(null)
            }}
            className="flex w-full items-center justify-between px-3 py-1.5 text-left hover:bg-indigo-50"
          >
            <span>Copy Molfile (V2000)</span>
          </button>
          <button
            onClick={() => {
              void handlePasteFromClipboard()
              setCtxMenu(null)
            }}
            className="flex w-full items-center justify-between px-3 py-1.5 text-left hover:bg-indigo-50"
          >
            <span>Dán từ Word / SMILES / Molfile</span>
            <span className="text-[10px] text-slate-400">Ctrl+Shift+V</span>
          </button>
        </div>
      )}

      {/* 1. Thanh thao tác mỏng phía trên (Top Action Bar kiểu ReShiki) */}
      <div className={`pointer-events-auto absolute left-1/2 top-2 z-50 flex max-w-[96%] -translate-x-1/2 flex-wrap items-center gap-1 rounded-xl border px-2 py-1 shadow-xl backdrop-blur-md ${dockSurface}`}>
        <div className="relative w-48">
          <Search size={12} className="pointer-events-none absolute left-2 top-2 text-slate-400" />
          <input
            value={searchQuery}
            onFocus={() => setSearchOpen(true)}
            onBlur={() => setTimeout(() => setSearchOpen(false), 150)}
            onChange={(e) => {
              setSearchQuery(e.target.value)
              setSearchOpen(true)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                if (searchResults.length > 0) {
                  e.preventDefault()
                  loadCompound(searchResults[0])
                } else if (parsedSmiles) {
                  e.preventDefault()
                  commit(parsedSmiles.graph, null)
                  setSearchQuery('')
                  setSearchOpen(false)
                }
              }
            }}
            placeholder={`Tìm ${COMPOUND_COUNT} chất / SMILES...`}
            className={`w-full rounded border py-1 pl-6 pr-2 text-[11px] outline-none focus:border-indigo-500 ${
              isDark ? 'border-slate-700 bg-slate-800 text-slate-100 placeholder:text-slate-400' : 'border-slate-300 bg-white text-slate-800'
            }`}
          />
          {searchOpen && (
            <div className="absolute left-0 top-full z-50 mt-1 w-96 overflow-hidden rounded-lg border border-slate-200 bg-white text-slate-800 shadow-2xl">
              <div className="flex flex-wrap gap-1 border-b border-slate-100 bg-slate-50/90 p-1.5">
                {COMPOUND_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault()
                      setSearchCategory(cat.id)
                    }}
                    className={`rounded px-1.5 py-0.5 text-[10px] font-medium transition ${
                      searchCategory === cat.id
                        ? 'bg-[#B83227] text-white'
                        : 'bg-white text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
              <ul className="max-h-72 overflow-y-auto py-1">
                {parsedSmiles && (
                  <li className="border-b border-slate-100">
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault()
                        commit(parsedSmiles.graph, null)
                        setSearchQuery('')
                        setSearchOpen(false)
                      }}
                      className="flex w-full items-center justify-between gap-2 bg-emerald-50/70 px-2.5 py-1.5 text-left hover:bg-emerald-100"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-emerald-800">SMILES: {parsedSmiles.raw}</div>
                        <div className="text-[10px] text-emerald-700">M = {parsedSmiles.info.mw.toFixed(2)} g/mol</div>
                      </div>
                      <span className="shrink-0 rounded bg-emerald-100 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                        <FormulaText text={parsedSmiles.info.formulaUnicode} />
                      </span>
                    </button>
                  </li>
                )}
                {searchResults.length === 0 && !parsedSmiles ? (
                  <li className="px-3 py-2 text-xs text-slate-400">Không tìm thấy hợp chất / SMILES</li>
                ) : (
                  searchResults.slice(0, 40).map((c) => (
                    <li key={c.id}>
                      <button
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault()
                          loadCompound(c)
                        }}
                        className="flex w-full items-center justify-between gap-2 px-2.5 py-1 text-left hover:bg-indigo-50"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-xs font-medium text-slate-800">{c.commonName}</div>
                          <div className="truncate text-[10px] text-slate-500">{c.iupac}</div>
                        </div>
                        <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-700">
                          <FormulaText text={c.formula} />
                        </span>
                      </button>
                    </li>
                  ))
                )}
              </ul>
            </div>
          )}
        </div>

        <span className={sepV} />

        <button title="Hoàn tác (Ctrl+Z)" onClick={undo} disabled={history.length === 0} className={actionBtn}>
          <Undo2 size={13} />
        </button>
        <button title="Làm lại (Ctrl+Y)" onClick={redo} disabled={future.length === 0} className={actionBtn}>
          <Redo2 size={13} />
        </button>

        <span className={sepV} />

        <button title="Làm đẹp cấu trúc 2D chuẩn ACS 1996 (Ctrl+Shift+K)" onClick={() => commit(cleanupGraph(graph, selectedIds))} disabled={graph.atoms.length < 2} className={actionBtn}>
          <Sparkles size={13} className="text-indigo-500" />
        </button>
        <button title="Bung tất cả nhóm viết tắt (COOH, Ph, tBu, Boc...)" onClick={() => commit(expandAllAbbreviations(graph))} disabled={graph.atoms.length === 0} className={actionBtn}>
          <Expand size={13} />
        </button>
        <button title="Lật ngang" onClick={() => commit(transformAtoms(graph, selectedIds, 'flipH'))} disabled={graph.atoms.length === 0} className={actionBtn}>
          <FlipHorizontal2 size={13} />
        </button>
        <button title="Lật dọc" onClick={() => commit(transformAtoms(graph, selectedIds, 'flipV'))} disabled={graph.atoms.length === 0} className={actionBtn}>
          <FlipVertical2 size={13} />
        </button>
        <button title="Xoay 30°" onClick={() => commit(transformAtoms(graph, selectedIds, 'rotate30'))} disabled={graph.atoms.length === 0} className={actionBtn}>
          <RotateCw size={13} />
        </button>

        <span className={sepV} />

        <button onClick={() => void handleCopyForWord()} disabled={!hasContent} title="Copy ảnh PNG 300 DPI dán vào Word (copy từ Word dán lại app vẫn sửa được · Ctrl+C / Ctrl+Shift+C)" className={`flex items-center gap-1 text-[11px] font-medium ${actionBtn}`}>
          {wordCopied ? <Check size={12} className="text-emerald-500" /> : <FileImage size={12} className="text-indigo-500" />} Word
        </button>
        <button onClick={handleCopySmiles} disabled={!formulaInfo} title="Copy chuỗi SMILES" className={`flex items-center gap-1 text-[11px] ${actionBtn}`}>
          {smilesCopied ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} />} SMILES
        </button>
        <button onClick={handleCopyMolfile} disabled={!formulaInfo} title="Copy MDL Molfile V2000 (ChemDraw/PubChem)" className={`flex items-center gap-1 text-[11px] ${actionBtn}`}>
          {molCopied ? <Check size={12} className="text-emerald-500" /> : <FileCode2 size={12} />} MOL
        </button>

        <span className={sepV} />

        <button title="Hiện cấu hình lập thể CIP (R)/(S) & (E)/(Z)" onClick={() => setShowStereo((v) => !v)} className={toolBtn(showStereo)}>
          R/S
        </button>
        <button title="Đánh số hợp chất 1, 2, 3... dưới mỗi phân tử" onClick={() => setShowCompoundNums((v) => !v)} className={toolBtn(showCompoundNums)}>
          1,2,3
        </button>
        <button title="Hiện CH₃ đầu mạch" onClick={() => setShowTerminalMethyl((v) => !v)} className={toolBtn(showTerminalMethyl)}>
          CH₃
        </button>
        <button title="Điện tích vòng tròn ⊕/⊖" onClick={() => setCircledCharge((v) => !v)} className={toolBtn(circledCharge)}>
          ⊕
        </button>
        <button title="Tô màu dị tố" onClick={() => setColorByElement((v) => !v)} className={toolBtn(colorByElement)}>
          Màu
        </button>

        {tool.kind === 'bracket' && tool.bracketKind === 'polymer' && (
          <>
            <span className={sepV} />
            <input
              value={polymerSub}
              onChange={(e) => setPolymerSub(e.target.value)}
              title="Chỉ số polyme"
              className="w-8 rounded border border-indigo-400 bg-white px-1 py-0.5 text-center font-serif text-[11px] italic text-slate-900 outline-none"
            />
          </>
        )}
        {tool.kind === 'reaction' && (
          <>
            <span className={sepV} />
            <input value={arrowAbove} onChange={(e) => setArrowAbove(e.target.value)} placeholder="Trên..." className="w-20 rounded border border-indigo-400 bg-white px-1.5 py-0.5 text-[11px] text-slate-900 outline-none" />
            <input value={arrowBelow} onChange={(e) => setArrowBelow(e.target.value)} placeholder="Dưới..." className="w-16 rounded border border-indigo-400 bg-white px-1.5 py-0.5 text-[11px] text-slate-900 outline-none" />
          </>
        )}
        {(tool.kind === 'shape' || selectedShapeId) && (
          <>
            <span className={sepV} />
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              {/* Màu nét (Line) chọn sẵn 1 chạm + chọn tự do */}
              <div className="flex items-center gap-1" title="Màu viền / nét vẽ (Line)">
                <span className="text-[10px] font-medium opacity-75">Nét:</span>
                {SHAPE_LINE_PRESETS.slice(0, 9).map((c) => {
                  const isAct = (shapeStrokeColor || stroke).toLowerCase() === c.toLowerCase()
                  return (
                    <button
                      key={`tb-l-${c}`}
                      type="button"
                      title={`Màu nét ${c}`}
                      onClick={() => {
                        setShapeStrokeColor(c)
                        if (selectedShapeId) {
                          commit({
                            ...graph,
                            shapes: (graph.shapes ?? []).map((sh) =>
                              sh.id === selectedShapeId ? { ...sh, strokeColor: c } : sh,
                            ),
                          })
                        }
                      }}
                      className={`h-4 w-4 rounded-full border transition ${
                        isAct ? 'scale-110 ring-2 ring-indigo-500' : 'border-slate-400/70 hover:scale-110'
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  )
                })}
                <input
                  type="color"
                  title="Chọn màu nét tự do (RGB)"
                  value={shapeStrokeColor || stroke}
                  onChange={(e) => {
                    const col = e.target.value
                    setShapeStrokeColor(col)
                    if (selectedShapeId) {
                      commit({
                        ...graph,
                        shapes: (graph.shapes ?? []).map((sh) =>
                          sh.id === selectedShapeId ? { ...sh, strokeColor: col } : sh,
                        ),
                      })
                    }
                  }}
                  className="h-4 w-5 cursor-pointer rounded border border-slate-400/70 bg-transparent p-0"
                />
              </div>

              <span className={sepV} />

              {/* Màu nền (Fill) chọn sẵn 1 chạm + trong suốt + chọn tự do */}
              <div className="flex items-center gap-1" title="Màu nền tô bên trong (Fill)">
                <span className="text-[10px] font-medium opacity-75">Nền:</span>
                <button
                  type="button"
                  title="Không tô nền (trong suốt / mặc định)"
                  onClick={() => {
                    setShapeFillColor('transparent')
                    if (selectedShapeId) {
                      commit({
                        ...graph,
                        shapes: (graph.shapes ?? []).map((sh) =>
                          sh.id === selectedShapeId ? { ...sh, fillColor: undefined } : sh,
                        ),
                      })
                    }
                  }}
                  className={`flex h-4 w-4 items-center justify-center rounded-full border text-[9px] font-bold transition ${
                    shapeFillColor === 'transparent'
                      ? 'scale-110 border-indigo-500 bg-indigo-600/20 text-indigo-400 ring-2 ring-indigo-500'
                      : 'border-slate-400/70 opacity-75 hover:opacity-100'
                  }`}
                >
                  ∅
                </button>
                {SHAPE_FILL_PRESETS.slice(0, 9).map((c) => {
                  const isAct = shapeFillColor.toLowerCase() === c.toLowerCase()
                  return (
                    <button
                      key={`tb-f-${c}`}
                      type="button"
                      title={`Màu nền ${c}`}
                      onClick={() => {
                        setShapeFillColor(c)
                        if (selectedShapeId) {
                          commit({
                            ...graph,
                            shapes: (graph.shapes ?? []).map((sh) =>
                              sh.id === selectedShapeId ? { ...sh, fillColor: c } : sh,
                            ),
                          })
                        }
                      }}
                      className={`h-4 w-4 rounded-full border transition ${
                        isAct ? 'scale-110 ring-2 ring-indigo-500' : 'border-slate-400/70 hover:scale-110'
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  )
                })}
                <input
                  type="color"
                  title="Chọn màu nền tự do (RGB)"
                  value={shapeFillColor === 'transparent' ? '#fef08a' : shapeFillColor}
                  onChange={(e) => {
                    const col = e.target.value
                    setShapeFillColor(col)
                    if (selectedShapeId) {
                      commit({
                        ...graph,
                        shapes: (graph.shapes ?? []).map((sh) =>
                          sh.id === selectedShapeId ? { ...sh, fillColor: col } : sh,
                        ),
                      })
                    }
                  }}
                  className="h-4 w-5 cursor-pointer rounded border border-slate-400/70 bg-transparent p-0"
                />
              </div>

              {selectedShapeId && (
                <button
                  type="button"
                  title="Xóa hình đang chọn"
                  onClick={() => {
                    const sid = selectedShapeId
                    setSelectedShapeId(null)
                    commit({ ...graph, shapes: (graph.shapes ?? []).filter((sh) => sh.id !== sid) })
                  }}
                  className="rounded border border-red-400/60 px-1.5 py-0.5 text-[10px] text-red-500 hover:bg-red-500/15"
                >
                  Xóa hình
                </button>
              )}
            </div>
          </>
        )}

        <span className={sepV} />

        <button title="Xóa nháp đang vẽ" onClick={() => commit(EMPTY_GRAPH)} disabled={!hasContent} className={`${actionBtn} text-red-500`}>
          <Trash2 size={13} />
        </button>
        <button title="Bảng phím tắt chuẩn ReShiki (?)" onClick={() => setShowShortcuts((v) => !v)} className={toolBtn(showShortcuts)}>
          <HelpCircle size={13} />
        </button>

        {/* Popover bảng phím tắt chuẩn ReShiki */}
        {showShortcuts && (
          <div className="absolute right-0 top-full z-50 mt-1.5 w-[460px] max-w-[92vw] rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-700 shadow-2xl">
            <div className="mb-2 flex items-center justify-between border-b border-slate-100 pb-1">
              <span className="font-semibold text-slate-800">Phím tắt chuẩn ReShiki (phân biệt HOA/thường · Alt+O mở/đóng)</span>
              <button onClick={() => setShowShortcuts(false)} className="rounded p-0.5 hover:bg-slate-100">
                <X size={14} />
              </button>
            </div>
            <div className="space-y-1.5 font-mono text-[11px] leading-relaxed text-slate-600">
              <div>
                <strong className="text-indigo-700">Hover Đỉnh — Nguyên tố &amp; Điện tích:</strong>{' '}
                c(C) · o/q(OH↔O) · n/w(NH₂↔N) · h(H) · d(D) · f(F) · l/C(Cl) · b(Br) · B(B) · i(I) · L(Li) · p(P) · s(S) · S(Si) · r(R) · x(X) · +/- · .(•/:)
              </div>
              <div>
                <strong className="text-indigo-700">Hover Đỉnh — Nhóm chức (đầu mạch thay trực tiếp, vòng mọc nhánh):</strong>{' '}
                m(CH₃) · e(C₂H₅) · y(CHO) · A(COOH) · E(COOCH₃) · O(OCH₃) · N(NO₂) · F(CF₃) · M(MgBr) · Z(N₃) · k(-SO₂-)
              </div>
              <div>
                <strong className="text-indigo-700">Hover Đỉnh — Phím số &amp; Vòng:</strong>{' '}
                1/0(-C) · 2(Acetyl/Ketone) · 4(nêm) · 5(nêm đứt) · 8(=C) · z(≡C) · 9(i-Pr/Me₂) · K(t-Bu) · 3/a/P(Benzen/Ph) · 6(vòng 6) · 7(vòng 5) · u(vòng 4)
              </div>
              <div>
                <strong className="text-emerald-700">Hover Cạnh:</strong>{' '}
                1(đơn) · 2(đôi) · 3(ba, duỗi 180°) · w(nêm) · h/W(nêm đứt) · d(nét đứt) · b(nét đậm) · a(ghép Benzen) · 4/5/6(ghép vòng 4/5/6)
              </div>
              <div>
                <strong className="text-slate-800">Không hover &amp; Chỉnh sửa:</strong>{' '}
                1/2/3/w/d(liên kết) · k(mạch zigzag) · 4/5/6/a/r/7(vòng) · Space/v(chọn/kéo · double-click chọn cả phân tử) · Enter/Double-click đỉnh(sửa nhãn) · ←→↑↓(vi chỉnh) · Ctrl+Shift+K(làm đẹp 2D) · Ctrl+Shift+V(dán SMILES/Molfile) · Chuột phải(menu) · e(tẩy) · Del · Ctrl+A/C/V/D · Ctrl+Z/Y · Ctrl+Enter/Esc(chốt)
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 2. Thanh công cụ dọc bên trái (Left Vertical Tool Palette kiểu ReShiki / ChemDraw) */}
      <div className={`pointer-events-auto absolute left-2 top-14 z-50 flex max-h-[calc(100vh-8.5rem)] w-[92px] flex-col gap-0.5 overflow-y-auto rounded-xl border p-1.5 shadow-xl backdrop-blur-md ${dockSurface}`}>
        {/* Nhóm 1: Chọn & Tẩy */}
        <div className="grid grid-cols-2 gap-1">
          <button title="Chọn / Di chuyển (Space / V · Double-click chọn cả phân tử)" onClick={() => setTool({ kind: 'move' })} className={toolBtn(tool.kind === 'move')}>
            <Move size={13} />
          </button>
          <button title="Tẩy (E)" onClick={() => setTool({ kind: 'erase' })} className={toolBtn(tool.kind === 'erase')}>
            <Eraser size={13} />
          </button>
        </div>

        <div className={sepH} />

        {/* Nhóm 2: Liên kết & Mạch zigzag */}
        <div className="grid grid-cols-2 gap-1">
          {BOND_TOOLS.map((b) => (
            <button key={b.type} title={b.label} onClick={() => setTool({ kind: 'bond', type: b.type })} className={toolBtn(isSelected({ kind: 'bond', type: b.type }))}>
              <span>{b.glyph}</span>
              {b.key && <span className="ml-0.5 text-[8px] opacity-60">{b.key}</span>}
            </button>
          ))}
          <button title="Kéo chuỗi carbon zigzag (K)" onClick={() => setTool({ kind: 'chain' })} className={toolBtn(tool.kind === 'chain')}>
            <span>∿</span>
            <span className="ml-0.5 text-[8px] opacity-60">K</span>
          </button>
        </div>

        <div className={sepH} />

        {/* Nhóm 3: Vòng & Khung không gian */}
        <div className="grid grid-cols-2 gap-1">
          {RING_TOOLS.map((r) => {
            const t: Tool = { kind: 'ring', sides: r.sides, aromatic: r.aromatic, chair: r.chair, haworth: r.haworth }
            return (
              <button key={r.label} title={r.label} onClick={() => setTool(t)} className={toolBtn(isSelected(t))}>
                <span>{r.glyph}</span>
                {r.key && <span className="ml-0.5 text-[8px] opacity-60">{r.key}</span>}
              </button>
            )
          })}
        </div>

        <div className={sepH} />

        {/* Nhóm 4: Phản ứng, Cơ chế, Ngoặc, Điện tích & Kéo cắt MS */}
        <div className="grid grid-cols-2 gap-1">
          <button title="Đặt dấu +" onClick={() => setTool({ kind: 'plus' })} className={toolBtn(tool.kind === 'plus')}>
            +
          </button>
          <button title="Mũi tên phản ứng →" onClick={() => setTool({ kind: 'reaction', arrowKind: 'forward' })} className={toolBtn(isSelected({ kind: 'reaction', arrowKind: 'forward' }))}>
            →
          </button>
          <button title="Mũi tên thuận nghịch ⇌" onClick={() => setTool({ kind: 'reaction', arrowKind: 'equilibrium' })} className={toolBtn(isSelected({ kind: 'reaction', arrowKind: 'equilibrium' }))}>
            ⇌
          </button>
          <button title="Mũi tên cộng hưởng ↔" onClick={() => setTool({ kind: 'reaction', arrowKind: 'resonance' })} className={toolBtn(isSelected({ kind: 'reaction', arrowKind: 'resonance' }))}>
            ↔
          </button>
          <button title="Mũi tên cong 2e (Shift đảo chiều)" onClick={() => setTool({ kind: 'curved', electrons: 2 })} className={toolBtn(isSelected({ kind: 'curved', electrons: 2 }))}>
            ↷2e
          </button>
          <button title="Mũi tên móc câu 1e (Shift đảo chiều)" onClick={() => setTool({ kind: 'curved', electrons: 1 })} className={toolBtn(isSelected({ kind: 'curved', electrons: 1 }))}>
            ⇁1e
          </button>
          <button title="Ngoặc Polyme [...]n" onClick={() => setTool({ kind: 'bracket', bracketKind: 'polymer' })} className={toolBtn(isSelected({ kind: 'bracket', bracketKind: 'polymer' }))}>
            []n
          </button>
          <button title="Ngoặc TS [...]‡" onClick={() => setTool({ kind: 'bracket', bracketKind: 'ts' })} className={toolBtn(isSelected({ kind: 'bracket', bracketKind: 'ts' }))}>
            []‡
          </button>
          <button title="Kéo cắt mảnh phổ khối MS (tính m/z từng mảnh)" onClick={() => setTool({ kind: 'scissors' })} className={toolBtn(tool.kind === 'scissors')}>
            <Scissors size={12} />
          </button>
          <button title="Đánh số mạch chính IUPAC (1, 2, 3...)" onClick={() => setTool({ kind: 'locant' })} className={toolBtn(tool.kind === 'locant')}>
            <Hash size={12} />
          </button>
          <button title="Tăng điện tích (+)" onClick={() => setTool({ kind: 'charge', delta: 1 })} className={toolBtn(isSelected({ kind: 'charge', delta: 1 }))}>
            ⊕
          </button>
          <button title="Giảm điện tích (−)" onClick={() => setTool({ kind: 'charge', delta: -1 })} className={toolBtn(isSelected({ kind: 'charge', delta: -1 }))}>
            ⊖
          </button>
          <button title="Gốc tự do • / Cặp e : (.)" onClick={() => setTool({ kind: 'electrons' })} className={`col-span-2 ${toolBtn(tool.kind === 'electrons')}`}>
            • / :
          </button>
        </div>

        <div className={sepH} />

        {/* Nhóm 5: Nguyên tử & Nhóm chức phổ biến */}
        <div className="grid grid-cols-2 gap-1">
          {ATOM_LABELS.map((a) => {
            const t: Tool = { kind: 'atom', label: a.label }
            return (
              <button key={a.text} title={a.key ? `${a.text} (${a.key})` : a.text} onClick={() => setTool(t)} className={toolBtn(isSelected(t))}>
                <FormulaText text={a.text} />
              </button>
            )
          })}
        </div>
        <input
          value={customGroup}
          onChange={(e) => setCustomGroup(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && applyCustomAtom()}
          placeholder="Nhóm..."
          title="Gõ nhóm chức tùy chọn rồi Enter (vd: SO3H, Boc)"
          className={`mt-0.5 w-full rounded border px-1.5 py-0.5 text-center text-[10px] outline-none focus:border-indigo-500 ${
            isDark ? 'border-slate-700 bg-slate-800 text-slate-100 placeholder:text-slate-400' : 'border-slate-300 bg-white text-slate-800'
          }`}
        />

        <div className={sepH} />

        {/* Nhóm 6: Hình vẽ ChemDraw (32 hình tròn/elip/khung/đường/cung) & Khung Excalidraw */}
        <div className="text-center text-[9px] font-semibold uppercase tracking-wide opacity-60">Hình vẽ</div>
        <button
          type="button"
          title="Bảng Hình vẽ ChemDraw (32 mẫu: Hình tròn, Elip, Chữ nhật 3D/bóng đổ, Đường thẳng/sóng/đậm, Cung 90°–270°)"
          onClick={() => setShowShapePalette((v) => !v)}
          className={`flex w-full items-center justify-between gap-1 rounded border px-1.5 py-1 text-[10px] font-medium transition ${
            tool.kind === 'shape' || showShapePalette
              ? 'border-indigo-500 bg-indigo-600 text-white shadow-sm'
              : isDark
                ? 'border-slate-700/80 bg-slate-800/80 text-slate-200 hover:bg-slate-700'
                : 'border-slate-200/80 bg-white/85 text-slate-700 hover:bg-slate-100'
          }`}
        >
          <ShapePaletteIcon
            kind={tool.kind === 'shape' ? tool.shapeKind : lastShape.kind}
            style={tool.kind === 'shape' ? tool.shapeStyle : lastShape.style}
            dark={isDark || tool.kind === 'shape' || showShapePalette}
          />
          <span className="text-[10px] leading-none">▸</span>
        </button>

        <div className="grid grid-cols-2 gap-1">
          {(
            [
              { type: 'rectangle', label: 'Hình chữ nhật / Khung Excalidraw (2)', icon: <Square size={12} />, key: '2' },
              { type: 'diamond', label: 'Hình thoi Excalidraw (3)', icon: <Diamond size={12} />, key: '3' },
              { type: 'ellipse', label: 'Hình tròn / Elip Excalidraw (4)', icon: <Circle size={12} />, key: '4' },
              { type: 'arrow', label: 'Mũi tên sơ đồ Excalidraw (5)', icon: <ArrowRight size={12} />, key: '5' },
              { type: 'line', label: 'Đường thẳng Excalidraw (6)', icon: <Minus size={12} />, key: '6' },
            ] as { type: BoardToolType; label: string; icon: React.ReactNode; key: string }[]
          ).map((sh) => (
            <button
              key={sh.type}
              title={`${sh.label} — Vẽ trực tiếp trên bảng Excalidraw`}
              onClick={() => {
                if (hasContent) handleCommitToBoard()
                else closeWidget()
                activateBoardTool(sh.type)
              }}
              className={toolBtn(false)}
            >
              {sh.icon}
              <span className="ml-0.5 text-[8px] opacity-60">{sh.key}</span>
            </button>
          ))}
          <button
            title="Mở Thư viện Dụng cụ ReShiki & Template ChemDraw"
            onClick={() => {
              if (hasContent) handleCommitToBoard()
              useAppStore.getState().toggleWidget('labware')
            }}
            className={toolBtn(false)}
          >
            <FlaskConical size={12} />
          </button>
        </div>
      </div>

      {/* Bảng nổi 4×8 phần tử hình vẽ kiểu ChemDraw (Drawing Elements) */}
      {showShapePalette && (
        <div
          className={`pointer-events-auto absolute left-[102px] bottom-16 z-50 rounded-xl border p-2 shadow-2xl backdrop-blur-md ${dockSurface}`}
        >
          <div className="mb-1.5 flex items-center justify-between gap-2 border-b border-slate-500/25 pb-1">
            <span className="text-[11px] font-semibold">Hình vẽ &amp; Cung tròn (ChemDraw)</span>
            <button
              type="button"
              onClick={() => setShowShapePalette(false)}
              className="rounded p-0.5 opacity-70 hover:bg-slate-500/20 hover:opacity-100"
              title="Đóng bảng"
            >
              <X size={12} />
            </button>
          </div>
          <div className="grid grid-cols-8 gap-1">
            {CHEMDRAW_SHAPE_ITEMS.map((item) => {
              const active =
                tool.kind === 'shape' && tool.shapeKind === item.kind && tool.shapeStyle === item.style
              return (
                <button
                  key={`${item.kind}-${item.style}`}
                  type="button"
                  title={`${item.label} — Click để đặt nhanh hoặc kéo chuột để chỉnh kích thước`}
                  onClick={() => {
                    setLastShape({ kind: item.kind, style: item.style })
                    setTool({ kind: 'shape', shapeKind: item.kind, shapeStyle: item.style })
                    setShowShapePalette(false)
                  }}
                  className={`flex h-8 w-9 items-center justify-center rounded border transition ${
                    active
                      ? 'border-indigo-500 bg-indigo-600/25 ring-1 ring-indigo-500'
                      : isDark
                        ? 'border-slate-700/70 bg-slate-800/80 hover:border-indigo-400 hover:bg-slate-700'
                        : 'border-slate-200 bg-white hover:border-indigo-400 hover:bg-indigo-50'
                  }`}
                >
                  <ShapePaletteIcon kind={item.kind} style={item.style} dark={isDark} />
                </button>
              )
            })}
          </div>
          <div className="mt-2 space-y-1.5 border-t border-slate-500/25 pt-1.5">
            {/* Chọn màu nét (Line) riêng */}
            <div className="flex items-center gap-1.5">
              <span className="w-14 shrink-0 text-[10px] font-semibold opacity-80">Màu nét:</span>
              <div className="flex flex-wrap items-center gap-1">
                {SHAPE_LINE_PRESETS.map((c) => {
                  const isAct = (shapeStrokeColor || stroke).toLowerCase() === c.toLowerCase()
                  return (
                    <button
                      key={c}
                      type="button"
                      title={`Màu nét ${c}`}
                      onClick={() => {
                        setShapeStrokeColor(c)
                        if (selectedShapeId) {
                          commit({
                            ...graph,
                            shapes: (graph.shapes ?? []).map((sh) =>
                              sh.id === selectedShapeId ? { ...sh, strokeColor: c } : sh,
                            ),
                          })
                        }
                      }}
                      className={`h-4 w-4 rounded-full border transition ${
                        isAct ? 'scale-110 ring-2 ring-indigo-500' : 'border-slate-400/70 hover:scale-110'
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  )
                })}
                <input
                  type="color"
                  title="Chọn màu nét tự do"
                  value={shapeStrokeColor || stroke}
                  onChange={(e) => {
                    const c = e.target.value
                    setShapeStrokeColor(c)
                    if (selectedShapeId) {
                      commit({
                        ...graph,
                        shapes: (graph.shapes ?? []).map((sh) =>
                          sh.id === selectedShapeId ? { ...sh, strokeColor: c } : sh,
                        ),
                      })
                    }
                  }}
                  className="h-4 w-5 cursor-pointer rounded border border-slate-400/70 bg-transparent p-0"
                />
              </div>
            </div>

            {/* Chọn màu nền (Fill) riêng */}
            <div className="flex items-center gap-1.5">
              <span className="w-14 shrink-0 text-[10px] font-semibold opacity-80">Màu nền:</span>
              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  title="Không tô nền (trong suốt / mặc định theo kiểu hình)"
                  onClick={() => {
                    setShapeFillColor('transparent')
                    if (selectedShapeId) {
                      commit({
                        ...graph,
                        shapes: (graph.shapes ?? []).map((sh) =>
                          sh.id === selectedShapeId ? { ...sh, fillColor: undefined } : sh,
                        ),
                      })
                    }
                  }}
                  className={`flex h-4 w-4 items-center justify-center rounded-full border text-[9px] font-bold transition ${
                    shapeFillColor === 'transparent'
                      ? 'scale-110 border-indigo-500 bg-indigo-500/20 text-indigo-400 ring-2 ring-indigo-500'
                      : 'border-slate-400/70 opacity-75 hover:opacity-100'
                  }`}
                >
                  ∅
                </button>
                {SHAPE_FILL_PRESETS.map((c) => {
                  const isAct = shapeFillColor.toLowerCase() === c.toLowerCase()
                  return (
                    <button
                      key={c}
                      type="button"
                      title={`Màu nền ${c}`}
                      onClick={() => {
                        setShapeFillColor(c)
                        if (selectedShapeId) {
                          commit({
                            ...graph,
                            shapes: (graph.shapes ?? []).map((sh) =>
                              sh.id === selectedShapeId ? { ...sh, fillColor: c } : sh,
                            ),
                          })
                        }
                      }}
                      className={`h-4 w-4 rounded-full border transition ${
                        isAct ? 'scale-110 ring-2 ring-indigo-500' : 'border-slate-400/70 hover:scale-110'
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  )
                })}
                <input
                  type="color"
                  title="Chọn màu nền tự do"
                  value={shapeFillColor === 'transparent' ? '#fef08a' : shapeFillColor}
                  onChange={(e) => {
                    const c = e.target.value
                    setShapeFillColor(c)
                    if (selectedShapeId) {
                      commit({
                        ...graph,
                        shapes: (graph.shapes ?? []).map((sh) =>
                          sh.id === selectedShapeId ? { ...sh, fillColor: c } : sh,
                        ),
                      })
                    }
                  }}
                  className="h-4 w-5 cursor-pointer rounded border border-slate-400/70 bg-transparent p-0"
                />
              </div>
            </div>
          </div>

          <div className="mt-1.5 text-[10px] opacity-70">
            Click để đặt nhanh · Kéo chuột để chỉnh kích thước · Dùng <strong>Di chuyển (V)</strong> click vào hình để đổi màu Nét / Nền lại bất cứ lúc nào
          </div>
        </div>
      )}

      {/* 3. Thanh trạng thái mỏng phía dưới (Status Bar — tự nâng lên khi ở Teach Mode) */}
      <div
        className={`pointer-events-auto absolute left-1/2 z-50 flex max-w-[95%] -translate-x-1/2 flex-wrap items-center gap-2 rounded-xl border px-3 py-1.5 shadow-xl backdrop-blur-md ${dockSurface} ${
          mode === 'teach' ? 'bottom-16' : 'bottom-3'
        }`}
      >
        {formulaInfo ? (
          <div className="flex items-center gap-2 text-xs">
            <span className={`text-sm font-semibold ${isDark ? 'text-indigo-300' : 'text-indigo-700'}`}>
              <FormulaText text={formulaInfo.formulaUnicode} />
            </span>
            <span
              className={isDark ? 'text-slate-300' : 'text-slate-600'}
              title={
                molProps
                  ? `Exact Mass: ${molProps.exactMass.toFixed(4)} Da\nĐộ bất bão hòa Δ = ${molProps.dbe}\nThành phần %: ${molProps.elementalAnalysis}`
                  : undefined
              }
            >
              M = <strong className={isDark ? 'text-white' : 'text-slate-800'}>{formulaInfo.mw.toFixed(2)}</strong>
              {molProps && (
                <span className={`hidden text-[11px] lg:inline ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  {' '}· EM {molProps.exactMass.toFixed(2)} · Δ={molProps.dbe}
                </span>
              )}
            </span>
            {valenceErrors.size > 0 && (
              <span title={[...valenceErrors.values()].join('\n')} className="inline-flex items-center gap-1 rounded bg-red-100 px-1.5 py-0.5 text-[11px] font-medium text-red-700">
                <AlertTriangle size={11} /> Sai hóa trị ({valenceErrors.size})
              </span>
            )}
            {activeCompound ? (
              <span className={`hidden max-w-xs truncate md:inline ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                · <strong className={isDark ? 'text-white' : 'text-slate-800'}>{activeCompound.commonName}</strong> ({activeCompound.iupac})
              </span>
            ) : matchedByFormula.length > 1 ? (
              <span className={`hidden max-w-xs truncate md:inline ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                · {matchedByFormula.map((m) => m.commonName).join(' / ')}
              </span>
            ) : null}
          </div>
        ) : (
          <span className={`text-xs ${isDark ? 'text-slate-300' : 'text-slate-500'}`}>
            Vẽ trực tiếp trên bảng · Bấm <strong>Chốt xuống bảng</strong> (<strong>Ctrl+Enter</strong> / <strong>Esc</strong>) để dán đúng vị trí
          </span>
        )}

        {clipboardNotice && (
          <span className="rounded bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-800">
            {clipboardNotice}
          </span>
        )}
        <div className="ml-1 flex items-center gap-1.5">
          {savedList.length > 0 && (
            <button
              onClick={() => commit(savedList[savedList.length - 1].graph)}
              title="Mở lại cấu trúc hữu cơ vừa chèn gần nhất trên trang này để chỉnh sửa"
              className={`flex items-center gap-1 text-[11px] ${actionBtn}`}
            >
              <History size={12} /> Sửa gần nhất ({savedList.length})
            </button>
          )}
          {formulaInfo && (
            <button onClick={handleInsertFormulaText} className={`flex items-center gap-1 text-[11px] ${actionBtn}`}>
              {formulaInserted ? <Check size={12} className="text-emerald-500" /> : <Type size={12} />} CTPT & M
            </button>
          )}
          <button
            onClick={closeWidget}
            title="Hủy nháp và quay lại bảng viết tay"
            className={`flex items-center gap-1 text-[11px] ${actionBtn}`}
          >
            <X size={12} /> Hủy
          </button>
          <button
            onClick={handleCommitToBoard}
            title="Chốt hình vẽ xuống đúng tọa độ trên bảng và trả về bút Excalidraw (Ctrl+Enter / Esc)"
            className="flex items-center gap-1 rounded-md bg-indigo-600 px-3 py-1 text-xs font-medium text-white hover:bg-indigo-700"
          >
            <PenLine size={13} /> {hasContent ? 'Chốt xuống bảng' : 'Xong'}
          </button>
        </div>
      </div>
    </div>
  )
}

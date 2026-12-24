import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  Check,
  Copy,
  Eraser,
  FlipHorizontal2,
  FlipVertical2,
  Hash,
  HelpCircle,
  Move,
  PenLine,
  Redo2,
  RotateCw,
  Search,
  Trash2,
  Type,
  Undo2,
  X,
} from 'lucide-react'
import { insertImage, insertText, inkColor } from '../canvas/boardApi'
import {
  COMMON_COMPOUNDS,
  findCompoundsByFormula,
  searchCompounds,
  type CompoundEntry,
} from '../../data/commonCompounds'
import { useAppStore } from '../../store/useAppStore'
import { toUnicodeFormula } from './chemText'
import { graphToSmiles, parseSmilesToGraph } from './smilesParser'
import {
  ACS_FONT_FAMILY,
  ACS_FONT_SIZE,
  ACS_LINE_WIDTH,
  addChainPoints,
  addChairRing,
  addHaworthRing,
  addOrUpdateBond,
  addRing,
  analyzeFormula,
  BOND_LEN,
  computeBondGeometry,
  computeCurvedArrowGeometry,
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
  layoutAtomLabel,
  layoutAtomLocant,
  layoutAtomMarks,
  makePreset,
  nextBondAngle,
  snapAnglePoint,
  straightenTripleBond,
  transformAtoms,
  type BondType,
  type OrgAtom,
  type OrgBracket,
  type OrgCurvedArrow,
  type OrgGraph,
  type OrgReactionArrow,
  type OrgRenderOptions,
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
  | { kind: 'move' }
  | { kind: 'erase' }

const BOND_TOOLS: { type: BondType; label: string; glyph: string; key: string }[] = [
  { type: 'single', label: 'Liên kết đơn (1)', glyph: '—', key: '1' },
  { type: 'double', label: 'Liên kết đôi (2)', glyph: '=', key: '2' },
  { type: 'triple', label: 'Liên kết ba (3)', glyph: '≡', key: '3' },
  { type: 'wedge', label: 'Nêm đặc (W)', glyph: '▶', key: 'W' },
  { type: 'dash', label: 'Nêm đứt (D)', glyph: '┆', key: 'D' },
  { type: 'hbond', label: 'Liên kết hiđro (nét chấm)', glyph: '⋯', key: '' },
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
  { sides: 6, aromatic: true, label: 'Vòng benzen (R / 7 · click liên kết để ghép chung cạnh)', glyph: '⌬', key: 'R' },
  { sides: 6, label: 'Cyclohexane (6 · click liên kết để ghép chung cạnh)', glyph: '⬡', key: '6' },
  { sides: 6, chair: true, label: 'Vòng ghế Cyclohexane', glyph: 'Ghế', key: '' },
  { sides: 6, haworth: 6, label: 'Vòng Haworth 6 cạnh (Glucozơ)', glyph: 'H6', key: '' },
  { sides: 5, haworth: 5, label: 'Vòng Haworth 5 cạnh (Fructozơ)', glyph: 'H5', key: '' },
  { sides: 5, label: 'Cyclopentane (5 · click liên kết để ghép chung cạnh)', glyph: '⬠', key: '5' },
  { sides: 4, label: 'Cyclobutane (4)', glyph: '▢', key: '4' },
  { sides: 3, label: 'Cyclopropane', glyph: '△', key: '' },
]

const ATOM_LABELS: { label: string; text: string; key?: string }[] = [
  { label: '', text: 'C (ẩn)', key: 'C' },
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

const SIMPLE_ATOM_HOTKEY: Record<string, string> = {
  c: '',
  h: 'H',
  f: 'F',
  l: 'Cl',
  b: 'Br',
  i: 'I',
  s: 'S',
  p: 'P',
  a: 'COOH',
  m: 'CH₃',
}

const BOND_HOTKEY: Record<string, BondType> = {
  '1': 'single',
  '2': 'double',
  '3': 'triple',
  w: 'wedge',
  d: 'dash',
}

const CANVAS_W = 760
const CANVAS_H = 420

export default function OrganicEditorModal() {
  const closeWidget = useAppStore((s) => s.closeWidget)
  const background = useAppStore((s) => s.background)
  const isDark = background === 'chalkboard'

  const [graph, setGraph] = useState<OrgGraph>(() => makePreset('benzene', CANVAS_W / 2, CANVAS_H / 2))
  const [history, setHistory] = useState<OrgGraph[]>([])
  const [future, setFuture] = useState<OrgGraph[]>([])
  const [tool, setTool] = useState<Tool>({ kind: 'bond', type: 'single' })
  const [customGroup, setCustomGroup] = useState('')
  const [hoverAtomId, setHoverAtomId] = useState<string | null>(null)
  const [hoverBondId, setHoverBondId] = useState<string | null>(null)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set())
  const [marquee, setMarquee] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null)
  const [showShortcuts, setShowShortcuts] = useState(false)

  // Tìm kiếm hợp chất trong từ điển Tên <-> Cấu trúc
  const [searchQuery, setSearchQuery] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [loadedCompound, setLoadedCompound] = useState<CompoundEntry | null>(
    () => COMMON_COMPOUNDS.find((c) => c.id === 'benzene') ?? null,
  )
  const [formulaInserted, setFormulaInserted] = useState(false)
  const [smilesCopied, setSmilesCopied] = useState(false)

  // Tùy chọn hiển thị chuẩn IUPAC / ReShiki / reaction-draw
  const [colorByElement, setColorByElement] = useState(false)
  const [circledCharge, setCircledCharge] = useState(false)
  const [showTerminalMethyl, setShowTerminalMethyl] = useState(false)

  // Tham số cho dấu ngoặc polyme & điều kiện trên/dưới mũi tên phản ứng
  const [polymerSub, setPolymerSub] = useState('n')
  const [arrowAbove, setArrowAbove] = useState('t°, xt')
  const [arrowBelow, setArrowBelow] = useState('')

  // Bộ nhớ tạm Copy/Paste trong editor
  const clipboardIds = useRef<Set<string>>(new Set())

  // Trạng thái kéo vẽ liên kết, mạch, ngoặc, mũi tên phản ứng/cong hoặc di chuyển
  const [dragBond, setDragBond] = useState<{ from: OrgAtom; toX: number; toY: number } | null>(null)
  const [dragChain, setDragChain] = useState<{
    startAtomId: string | null
    startX: number
    startY: number
    points: { x: number; y: number }[]
  } | null>(null)
  const [dragBracket, setDragBracket] = useState<OrgBracket | null>(null)
  const [dragReaction, setDragReaction] = useState<OrgReactionArrow | null>(null)
  const [dragCurved, setDragCurved] = useState<OrgCurvedArrow | null>(null)
  const dragMove = useRef<{ ids: Set<string>; lastX: number; lastY: number } | null>(null)
  const svgRef = useRef<SVGSVGElement>(null)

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

  const formulaInfo = useMemo(() => analyzeFormula(graph), [graph])
  const valenceErrors = useMemo(() => findValenceErrors(graph), [graph])
  const searchResults = useMemo(() => searchCompounds(searchQuery), [searchQuery])
  const parsedSmiles = useMemo(() => {
    const q = searchQuery.trim()
    // Chỉ parse SMILES khi chuỗi dài >= 2 và không có dấu tiếng Việt/khoảng trắng
    if (q.length < 2 || /\s/.test(q)) return null
    const g = parseSmilesToGraph(q, CANVAS_W / 2, CANVAS_H / 2)
    if (!g) return null
    const info = analyzeFormula(g)
    return info ? { graph: g, info, raw: q } : null
  }, [searchQuery])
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
    commit(c.buildGraph(CANVAS_W / 2, CANVAS_H / 2), c)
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

  const applyCharge = useCallback(
    (atomId: string, delta: 1 | -1) => {
      commit({
        ...graph,
        atoms: graph.atoms.map((a) => {
          if (a.id !== atomId) return a
          const next = Math.max(-2, Math.min(2, (a.charge ?? 0) + delta))
          return { ...a, charge: next === 0 ? undefined : next }
        }),
      })
    },
    [commit, graph],
  )

  const cycleElectrons = useCallback(
    (atomId: string) => {
      commit({
        ...graph,
        atoms: graph.atoms.map((a) => {
          if (a.id !== atomId) return a
          // Xoay vòng: không có -> gốc tự do (•) -> 1 cặp e (:) -> 2 cặp e (::) -> không có
          if (!a.radical && !(a.lonePairs ?? 0)) return { ...a, radical: true, lonePairs: undefined }
          if (a.radical) return { ...a, radical: undefined, lonePairs: 1 }
          if (a.lonePairs === 1) return { ...a, lonePairs: 2 }
          return { ...a, radical: undefined, lonePairs: undefined }
        }),
      })
    },
    [commit, graph],
  )

  const renderOpts = useMemo<OrgRenderOptions>(
    () => ({ colorByElement, circledCharge, showTerminalMethyl, isDark }),
    [colorByElement, circledCharge, showTerminalMethyl, isDark],
  )

  const handleInsert = useCallback(() => {
    const exported = exportOrganicSvg(graph, inkColor(), renderOpts)
    if (exported && insertImage(exported.dataURL, 'image/svg+xml', exported.width, exported.height)) {
      closeWidget()
    }
  }, [graph, renderOpts, closeWidget])

  const handleCopySmiles = async () => {
    const sm = graphToSmiles(graph)
    if (!sm) return
    await navigator.clipboard.writeText(sm)
    setSmilesCopied(true)
    setTimeout(() => setSmilesCopied(false), 1500)
  }

  // Hệ thống phím tắt chuẩn ChemDraw / Reshiki (chỉ hoạt động khi không gõ trong input/textarea)
  useEffect(() => {
    const isTypingTarget = (el: EventTarget | null) => {
      if (!(el instanceof HTMLElement)) return false
      const tag = el.tagName
      return tag === 'INPUT' || tag === 'TEXTAREA' || el.isContentEditable
    }

    const onKey = (e: KeyboardEvent) => {
      const typing = isTypingTarget(e.target)

      if (e.key === 'Escape') {
        if (typing) {
          ;(e.target as HTMLElement).blur()
          setSearchOpen(false)
          e.preventDefault()
          e.stopPropagation()
          return
        }
        if (showShortcuts) {
          setShowShortcuts(false)
          e.preventDefault()
          e.stopPropagation()
          return
        }
        if (searchOpen) {
          setSearchOpen(false)
          e.preventDefault()
          e.stopPropagation()
          return
        }
        return
      }

      if (typing) return

      // Ctrl + Shift + Z hoặc Ctrl + Y -> Làm lại (Redo)
      if (
        (e.ctrlKey || e.metaKey) &&
        !e.altKey &&
        ((e.shiftKey && e.key.toLowerCase() === 'z') || (!e.shiftKey && e.key.toLowerCase() === 'y'))
      ) {
        e.preventDefault()
        redo()
        return
      }

      // Ctrl + Z -> Hoàn tác
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        undo()
        return
      }

      // Ctrl + Enter -> Chèn cấu trúc lên bảng Excalidraw
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault()
        handleInsert()
        return
      }

      // Ctrl + A -> Chọn tất cả nguyên tử
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'a') {
        e.preventDefault()
        setSelectedIds(new Set(graph.atoms.map((a) => a.id)))
        setTool({ kind: 'move' })
        return
      }

      // Ctrl + C -> Copy nhóm chọn (hoặc cả phân tử)
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'c') {
        e.preventDefault()
        clipboardIds.current =
          selectedIds.size > 0 ? new Set(selectedIds) : new Set(graph.atoms.map((a) => a.id))
        return
      }

      // Ctrl + V hoặc Ctrl + D -> Dán / Nhân đôi nhóm chọn
      if (
        (e.ctrlKey || e.metaKey) &&
        !e.shiftKey &&
        !e.altKey &&
        (e.key.toLowerCase() === 'v' || e.key.toLowerCase() === 'd')
      ) {
        e.preventDefault()
        const src = e.key.toLowerCase() === 'v' && clipboardIds.current.size > 0 ? clipboardIds.current : selectedIds
        const { graph: nextG, newIds } = duplicateAtoms(graph, src, 54, 34)
        if (newIds.size > 0) {
          commit(nextG)
          setSelectedIds(newIds)
          setTool({ kind: 'move' })
        }
        return
      }

      // Không chặn các phím tắt hệ thống khác (Ctrl+P, Ctrl+Tab, Ctrl+C...)
      if (e.ctrlKey || e.metaKey || e.altKey) return

      // Delete / Backspace -> Xóa vùng chọn hoặc đỉnh/liên kết đang hover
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

      const k = e.key.toLowerCase()

      // Điện tích (+/-) và gốc tự do / cặp electron (.)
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

      // ? -> Bật/tắt bảng tra nhanh phím tắt
      if (e.key === '?') {
        e.preventDefault()
        setShowShortcuts((v) => !v)
        return
      }

      // Công cụ chỉnh sửa
      if (k === 'e') {
        e.preventDefault()
        setTool({ kind: 'erase' })
        return
      }
      if (k === 'v') {
        e.preventDefault()
        setTool({ kind: 'move' })
        return
      }
      if (k === 'k') {
        e.preventDefault()
        setTool({ kind: 'chain' })
        return
      }

      // Chèn nhanh vòng
      if (k === '4' || k === '5' || k === '6') {
        e.preventDefault()
        setTool({ kind: 'ring', sides: Number(k) })
        return
      }
      if (k === 'r' || k === '7') {
        e.preventDefault()
        setTool({ kind: 'ring', sides: 6, aromatic: true })
        return
      }

      // Đổi nhanh bậc liên kết (hover liên kết -> đổi ngay; tự duỗi thẳng 180° nếu là liên kết ba)
      if (k in BOND_HOTKEY) {
        e.preventDefault()
        const nextType = BOND_HOTKEY[k]
        if (hoverBondId) {
          let nextGraph: OrgGraph = {
            ...graph,
            bonds: graph.bonds.map((b) => (b.id === hoverBondId ? { ...b, type: nextType } : b)),
          }
          if (nextType === 'triple') nextGraph = straightenTripleBond(nextGraph, hoverBondId)
          commit(nextGraph)
        } else {
          setTool({ kind: 'bond', type: nextType })
        }
        return
      }

      // Đổi nhanh nguyên tử / nhóm chức (xoay vòng O: OH <-> O, N: NH₂ <-> N)
      if (k === 'o' || k === 'n' || k in SIMPLE_ATOM_HOTKEY) {
        e.preventDefault()
        const resolveCycle = (cur: string | null) => {
          if (k === 'o') return cur === 'OH' || cur === 'HO' ? 'O' : 'OH'
          if (k === 'n') return cur === 'NH₂' || cur === 'H₂N' ? 'N' : 'NH₂'
          return SIMPLE_ATOM_HOTKEY[k]
        }

        if (hoverAtomId) {
          const targetAtom = graph.atoms.find((a) => a.id === hoverAtomId)
          if (targetAtom) {
            const nextLabel = resolveCycle(targetAtom.label)
            commit({
              ...graph,
              atoms: graph.atoms.map((a) => (a.id === hoverAtomId ? { ...a, label: nextLabel } : a)),
            })
          }
        } else {
          const curToolLabel = tool.kind === 'atom' ? tool.label : null
          setTool({ kind: 'atom', label: resolveCycle(curToolLabel) })
        }
      }
    }

    // Dùng capture phase để Escape trong input/popover không lan ra đóng cả modal
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [undo, redo, handleInsert, commit, applyCharge, cycleElectrons, graph, hoverAtomId, hoverBondId, selectedIds, tool, showShortcuts, searchOpen])

  const svgPoint = (e: React.PointerEvent<SVGSVGElement>) => {
    const rect = svgRef.current!.getBoundingClientRect()
    return {
      x: ((e.clientX - rect.left) / rect.width) * CANVAS_W,
      y: ((e.clientY - rect.top) / rect.height) * CANVAS_H,
    }
  }

  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return
    const { x, y } = svgPoint(e)
    const hitAtom = findNearestAtom(graph, x, y)
    const hitBond = hitAtom ? null : findNearestBond(graph, x, y)

    if (tool.kind === 'erase') {
      if (hitAtom) {
        commit(deleteAtom(graph, hitAtom.id))
        return
      }
      if (hitBond) {
        commit(deleteBond(graph, hitBond.id))
        return
      }
      // Xóa dấu +, mũi tên phản ứng, mũi tên cong hoặc dấu ngoặc khi click gần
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
      }
      return
    }

    if (tool.kind === 'locant') {
      if (hitAtom) {
        const nextNum = hitAtom.locant
          ? undefined
          : Math.max(0, ...graph.atoms.map((a) => a.locant ?? 0)) + 1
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

    if (tool.kind === 'move') {
      if (hitAtom) {
        setHistory((h) => [...h.slice(-29), graph])
        setFuture([])
        const moveSet = selectedIds.has(hitAtom.id) ? selectedIds : new Set([hitAtom.id])
        if (!selectedIds.has(hitAtom.id)) setSelectedIds(moveSet)
        dragMove.current = { ids: moveSet, lastX: x, lastY: y }
        e.currentTarget.setPointerCapture(e.pointerId)
      } else {
        setSelectedIds(new Set())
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
          atoms: [...graph.atoms, { id: Math.random().toString(36).slice(2, 9), x: Math.round(x), y: Math.round(y), label: tool.label }],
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
        const ang = nextBondAngle(graph, hitAtom)
        const r = BOND_LEN / (2 * Math.sin(Math.PI / tool.sides))
        commit(addRing(graph, tool.sides, hitAtom.x + Math.cos(ang) * r, hitAtom.y + Math.sin(ang) * r, tool.aromatic))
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
      setDragBond({ from: hitAtom, toX: hitAtom.x, toY: hitAtom.y })
      e.currentTarget.setPointerCapture(e.pointerId)
    } else {
      const a1: OrgAtom = { id: Math.random().toString(36).slice(2, 9), x: Math.round(x), y: Math.round(y), label: '' }
      const a2: OrgAtom = {
        id: Math.random().toString(36).slice(2, 9),
        x: Math.round(x + Math.cos(-Math.PI / 6) * BOND_LEN),
        y: Math.round(y + Math.sin(-Math.PI / 6) * BOND_LEN),
        label: '',
      }
      commit({
        atoms: [...graph.atoms, a1, a2],
        bonds: [...graph.bonds, { id: Math.random().toString(36).slice(2, 9), from: a1.id, to: a2.id, type: tool.type }],
      })
    }
  }

  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const { x, y } = svgPoint(e)
    if (dragMove.current) {
      const dx = x - dragMove.current.lastX
      const dy = y - dragMove.current.lastY
      dragMove.current.lastX = x
      dragMove.current.lastY = y
      const ids = dragMove.current.ids
      setGraph((g) => ({
        ...g,
        atoms: g.atoms.map((a) => (ids.has(a.id) ? { ...a, x: Math.round(a.x + dx), y: Math.round(a.y + dy) } : a)),
      }))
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
    if (dragChain) {
      const pts = computeZigzagChain(dragChain.startX, dragChain.startY, x, y, e.shiftKey)
      setDragChain({ ...dragChain, points: pts })
      return
    }
    if (dragBond) {
      const hit = findNearestAtom(graph, x, y)
      if (hit && hit.id !== dragBond.from.id) {
        setDragBond({ from: dragBond.from, toX: hit.x, toY: hit.y })
      } else if (Math.hypot(x - dragBond.from.x, y - dragBond.from.y) < 12) {
        setDragBond({ from: dragBond.from, toX: dragBond.from.x, toY: dragBond.from.y })
      } else {
        const p = snapAnglePoint(dragBond.from.x, dragBond.from.y, x, y)
        setDragBond({ from: dragBond.from, toX: p.x, toY: p.y })
      }
      return
    }
    const nearAtom = findNearestAtom(graph, x, y)
    setHoverAtomId(nearAtom?.id ?? null)
    const nearBond = nearAtom ? null : findNearestBond(graph, x, y)
    setHoverBondId(nearBond?.id ?? null)
  }

  const onPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (dragMove.current) {
      dragMove.current = null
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
    if (dragChain) {
      const { points, startAtomId } = dragChain
      setDragChain(null)
      if (points.length >= 2) {
        commit(addChainPoints(graph, points, startAtomId))
      }
      return
    }
    if (!dragBond || tool.kind !== 'bond') return
    const { x, y } = svgPoint(e)
    const { from } = dragBond
    setDragBond(null)

    const moved = Math.hypot(x - from.x, y - from.y)
    if (moved < 12) {
      // Click nhanh vào nguyên tử => tự động nối nhánh mới theo góc 120° tự nhiên
      const ang = nextBondAngle(graph, from)
      const nx = Math.round(from.x + Math.cos(ang) * BOND_LEN)
      const ny = Math.round(from.y + Math.sin(ang) * BOND_LEN)
      const hit = findNearestAtom(graph, nx, ny, 14)
      if (hit && hit.id !== from.id) {
        commit(addOrUpdateBond(graph, from.id, hit.id, tool.type))
      } else {
        const newAtom: OrgAtom = { id: Math.random().toString(36).slice(2, 9), x: nx, y: ny, label: '' }
        commit(addOrUpdateBond({ ...graph, atoms: [...graph.atoms, newAtom] }, from.id, newAtom.id, tool.type))
      }
      return
    }

    const hit = findNearestAtom(graph, x, y)
    if (hit && hit.id !== from.id) {
      commit(addOrUpdateBond(graph, from.id, hit.id, tool.type))
    } else {
      const p = snapAnglePoint(from.x, from.y, x, y)
      const newAtom: OrgAtom = { id: Math.random().toString(36).slice(2, 9), x: p.x, y: p.y, label: '' }
      commit(addOrUpdateBond({ ...graph, atoms: [...graph.atoms, newAtom] }, from.id, newAtom.id, tool.type))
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

  const isSelected = (t: Tool) => JSON.stringify(t) === JSON.stringify(tool)
  const toolBtn = (active: boolean) =>
    `rounded-md border px-2 py-1 text-xs font-medium transition ${
      active
        ? 'border-indigo-600 bg-indigo-600 text-white'
        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
    }`

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4"
      onMouseDown={(e) => e.target === e.currentTarget && closeWidget()}
    >
      <div className="flex max-h-full w-full max-w-4xl flex-col rounded-xl bg-white p-4 shadow-2xl">
        {/* Header + Ô tìm kiếm Tên <-> Cấu trúc */}
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-semibold text-slate-800">Vẽ cấu tạo hữu cơ</h2>
          <div className="relative ml-1 w-72">
            <Search size={14} className="pointer-events-none absolute left-2.5 top-2.5 text-slate-400" />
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
                } else if (e.key === 'Escape') {
                  setSearchOpen(false)
                }
              }}
              placeholder="Tìm chất hoặc dán SMILES (vd: CC(=O)Oc1ccccc1C(=O)O)"
              className="w-full rounded-md border border-slate-300 py-1.5 pl-8 pr-2.5 text-xs outline-none focus:border-indigo-500"
            />
            {searchOpen && (
              <ul className="absolute left-0 right-0 top-full z-50 mt-1 max-h-64 overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-xl">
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
                      className="flex w-full items-center justify-between gap-2 bg-emerald-50/70 px-3 py-1.5 text-left hover:bg-emerald-100"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-emerald-800">
                          Vẽ từ SMILES: <span className="font-mono">{parsedSmiles.raw}</span>
                        </div>
                        <div className="text-[11px] text-emerald-700">M = {parsedSmiles.info.mw.toFixed(2)} g/mol</div>
                      </div>
                      <span className="shrink-0 rounded bg-emerald-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-emerald-800">
                        {parsedSmiles.info.formulaUnicode}
                      </span>
                    </button>
                  </li>
                )}
                {searchResults.length === 0 && !parsedSmiles ? (
                  <li className="px-3 py-2 text-xs text-slate-400">Không tìm thấy hợp chất hoặc SMILES hợp lệ</li>
                ) : (
                  searchResults.slice(0, 20).map((c) => (
                    <li key={c.id}>
                      <button
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault()
                          loadCompound(c)
                        }}
                        className="flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left hover:bg-indigo-50"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-xs font-medium text-slate-800">{c.commonName}</div>
                          <div className="truncate text-[11px] text-slate-500">{c.iupac}</div>
                        </div>
                        <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-600">
                          {toUnicodeFormula(c.formula)}
                        </span>
                      </button>
                    </li>
                  ))
                )}
              </ul>
            )}
          </div>
          <div className="flex flex-wrap gap-1">
            {(
              [
                ['benzene', 'Benzen'],
                ['phenol', 'Phenol'],
                ['aniline', 'Anilin'],
                ['ethanol', 'Etanol'],
                ['acetic-acid', 'CH₃COOH'],
              ] as const
            ).map(([id, name]) => (
              <button
                key={id}
                onClick={() => {
                  const found = COMMON_COMPOUNDS.find((c) => c.id === id)
                  if (found) loadCompound(found)
                  else commit(makePreset('benzene', CANVAS_W / 2, CANVAS_H / 2))
                }}
                className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs text-slate-600 hover:bg-indigo-50 hover:text-indigo-700"
              >
                {name}
              </button>
            ))}
          </div>
          <button onClick={closeWidget} className="ml-auto rounded p-1.5 hover:bg-slate-100" title="Đóng (Esc)">
            <X size={20} />
          </button>
        </div>

        {/* Toolbar */}
        <div className="relative mb-2 flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2">
          <div className="flex items-center gap-1">
            {BOND_TOOLS.map((b) => (
              <button
                key={b.type}
                title={b.label}
                onClick={() => setTool({ kind: 'bond', type: b.type })}
                className={`relative ${toolBtn(isSelected({ kind: 'bond', type: b.type }))}`}
              >
                {b.glyph}
                <span className="ml-1 text-[10px] opacity-60">{b.key}</span>
              </button>
            ))}
            <button
              title="Kéo vẽ chuỗi carbon zigzag liên tục (K · giữ Shift để đảo chiều)"
              onClick={() => setTool({ kind: 'chain' })}
              className={toolBtn(tool.kind === 'chain')}
            >
              ∿ Mạch
              <span className="ml-1 text-[10px] opacity-60">K</span>
            </button>
          </div>

          <span className="h-5 w-px bg-slate-300" />

          <div className="flex items-center gap-1">
            {RING_TOOLS.map((r) => {
              const t: Tool = { kind: 'ring', sides: r.sides, aromatic: r.aromatic, chair: r.chair, haworth: r.haworth }
              return (
                <button key={r.label} title={r.label} onClick={() => setTool(t)} className={toolBtn(isSelected(t))}>
                  {r.glyph}
                  {r.key && <span className="ml-1 text-[10px] opacity-60">{r.key}</span>}
                </button>
              )
            })}
          </div>

          <span className="h-5 w-px bg-slate-300" />

          <div className="flex items-center gap-1">
            <button
              title="Tăng điện tích dương (+ · hover đỉnh + bấm +)"
              onClick={() => setTool({ kind: 'charge', delta: 1 })}
              className={toolBtn(isSelected({ kind: 'charge', delta: 1 }))}
            >
              ⊕ +
            </button>
            <button
              title="Tăng điện tích âm (− · hover đỉnh + bấm -)"
              onClick={() => setTool({ kind: 'charge', delta: -1 })}
              className={toolBtn(isSelected({ kind: 'charge', delta: -1 }))}
            >
              ⊖ −
            </button>
            <button
              title="Gốc tự do • / Cặp electron : (hover đỉnh + bấm . để xoay vòng)"
              onClick={() => setTool({ kind: 'electrons' })}
              className={toolBtn(tool.kind === 'electrons')}
            >
              • / :
              <span className="ml-1 text-[10px] opacity-60">.</span>
            </button>
          </div>

          <span className="h-5 w-px bg-slate-300" />

          <div className="flex items-center gap-1">
            <button
              title="Chọn vùng / Di chuyển nguyên tử & nhóm (V · kéo vùng trống để chọn nhiều · Ctrl+A chọn hết)"
              onClick={() => setTool({ kind: 'move' })}
              className={`flex items-center gap-1 ${toolBtn(tool.kind === 'move')}`}
            >
              <Move size={14} />
              <span className="text-[10px] opacity-60">V</span>
            </button>
            <button
              title="Lật ngang nhóm chọn (hoặc cả phân tử)"
              onClick={() => commit(transformAtoms(graph, selectedIds, 'flipH'))}
              disabled={graph.atoms.length === 0}
              className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 hover:bg-slate-100 disabled:opacity-40"
            >
              <FlipHorizontal2 size={14} />
            </button>
            <button
              title="Lật dọc nhóm chọn (hoặc cả phân tử)"
              onClick={() => commit(transformAtoms(graph, selectedIds, 'flipV'))}
              disabled={graph.atoms.length === 0}
              className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 hover:bg-slate-100 disabled:opacity-40"
            >
              <FlipVertical2 size={14} />
            </button>
            <button
              title="Xoay 30° nhóm chọn (hoặc cả phân tử)"
              onClick={() => commit(transformAtoms(graph, selectedIds, 'rotate30'))}
              disabled={graph.atoms.length === 0}
              className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 hover:bg-slate-100 disabled:opacity-40"
            >
              <RotateCw size={14} />
            </button>
            <button
              title="Tẩy nguyên tử / liên kết (E hoặc Delete khi hover)"
              onClick={() => setTool({ kind: 'erase' })}
              className={`flex items-center gap-1 ${toolBtn(tool.kind === 'erase')}`}
            >
              <Eraser size={14} />
              <span className="text-[10px] opacity-60">E</span>
            </button>
            <button
              title="Hoàn tác (Ctrl+Z)"
              onClick={undo}
              disabled={history.length === 0}
              className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 hover:bg-slate-100 disabled:opacity-40"
            >
              <Undo2 size={14} />
            </button>
            <button
              title="Làm lại (Ctrl+Y / Ctrl+Shift+Z)"
              onClick={redo}
              disabled={future.length === 0}
              className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 hover:bg-slate-100 disabled:opacity-40"
            >
              <Redo2 size={14} />
            </button>
            <button
              title="Xóa toàn bộ"
              onClick={() => commit(EMPTY_GRAPH)}
              disabled={graph.atoms.length === 0}
              className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-red-600 hover:bg-red-50 disabled:opacity-40"
            >
              <Trash2 size={14} />
            </button>
          </div>

          <button
            title="Xem bảng phím tắt (?)"
            onClick={() => setShowShortcuts((v) => !v)}
            className={`ml-auto flex items-center gap-1 ${toolBtn(showShortcuts)}`}
          >
            <HelpCircle size={14} />
            <span>Phím tắt</span>
          </button>

          {/* Thanh công cụ phụ: Sơ đồ phản ứng, Cơ chế, Ngoặc Polyme/TS, Đánh số & Tùy chọn hiển thị */}
          <div className="flex w-full flex-wrap items-center gap-1 border-t border-slate-200/80 pt-1.5">
            <button
              title="Đánh số nguyên tử IUPAC (click đỉnh để gắn 1, 2, 3...; click lại để xóa)"
              onClick={() => setTool({ kind: 'locant' })}
              className={`flex items-center gap-1 ${toolBtn(tool.kind === 'locant')}`}
            >
              <Hash size={13} /> 1,2,3
            </button>
            <button
              title="Đặt dấu + giữa các chất tham gia / sản phẩm"
              onClick={() => setTool({ kind: 'plus' })}
              className={toolBtn(tool.kind === 'plus')}
            >
              +
            </button>
            <button
              title="Kéo vẽ mũi tên phản ứng một chiều (→) kèm điều kiện trên/dưới"
              onClick={() => setTool({ kind: 'reaction', arrowKind: 'forward' })}
              className={toolBtn(isSelected({ kind: 'reaction', arrowKind: 'forward' }))}
            >
              →
            </button>
            <button
              title="Kéo vẽ mũi tên thuận nghịch (⇌)"
              onClick={() => setTool({ kind: 'reaction', arrowKind: 'equilibrium' })}
              className={toolBtn(isSelected({ kind: 'reaction', arrowKind: 'equilibrium' }))}
            >
              ⇌
            </button>
            <button
              title="Kéo vẽ mũi tên cộng hưởng (↔)"
              onClick={() => setTool({ kind: 'reaction', arrowKind: 'resonance' })}
              className={toolBtn(isSelected({ kind: 'reaction', arrowKind: 'resonance' }))}
            >
              ↔
            </button>
            <span className="mx-0.5 h-4 w-px bg-slate-300" />
            <button
              title="Mũi tên cong chuyển 2 electron (giữ Shift để đảo chiều cong)"
              onClick={() => setTool({ kind: 'curved', electrons: 2 })}
              className={toolBtn(isSelected({ kind: 'curved', electrons: 2 }))}
            >
              ↷ 2e
            </button>
            <button
              title="Mũi tên móc câu chuyển 1 electron / gốc tự do (giữ Shift để đảo chiều cong)"
              onClick={() => setTool({ kind: 'curved', electrons: 1 })}
              className={toolBtn(isSelected({ kind: 'curved', electrons: 1 }))}
            >
              ⇁ 1e
            </button>
            <span className="mx-0.5 h-4 w-px bg-slate-300" />
            <button
              title="Kéo khung ngoặc vuông Polyme [...]n"
              onClick={() => setTool({ kind: 'bracket', bracketKind: 'polymer' })}
              className={toolBtn(isSelected({ kind: 'bracket', bracketKind: 'polymer' }))}
            >
              [ ]n
            </button>
            <button
              title="Kéo khung ngoặc Trạng thái chuyển tiếp [...]‡"
              onClick={() => setTool({ kind: 'bracket', bracketKind: 'ts' })}
              className={toolBtn(isSelected({ kind: 'bracket', bracketKind: 'ts' }))}
            >
              [ ]‡
            </button>
            {tool.kind === 'bracket' && tool.bracketKind === 'polymer' && (
              <input
                value={polymerSub}
                onChange={(e) => setPolymerSub(e.target.value)}
                placeholder="n"
                title="Chỉ số polyme (vd: n, m, x)"
                className="w-10 rounded border border-indigo-300 bg-white px-1.5 py-0.5 text-center font-serif text-xs italic outline-none"
              />
            )}
            {tool.kind === 'reaction' && (
              <div className="flex items-center gap-1">
                <input
                  value={arrowAbove}
                  onChange={(e) => setArrowAbove(e.target.value)}
                  placeholder="Trên mũi tên (vd: t°, xt)"
                  className="w-32 rounded border border-indigo-300 bg-white px-1.5 py-0.5 text-xs outline-none"
                />
                <input
                  value={arrowBelow}
                  onChange={(e) => setArrowBelow(e.target.value)}
                  placeholder="Dưới (vd: H2SO4)"
                  className="w-28 rounded border border-indigo-300 bg-white px-1.5 py-0.5 text-xs outline-none"
                />
              </div>
            )}
            <div className="ml-auto flex items-center gap-1">
              <button
                title="Bật/tắt tô màu dị tố (O đỏ, N xanh, Cl xanh lá...)"
                onClick={() => setColorByElement((v) => !v)}
                className={toolBtn(colorByElement)}
              >
                Màu dị tố
              </button>
              <button
                title="Vẽ vòng tròn mảnh quanh điện tích ⊕ / ⊖"
                onClick={() => setCircledCharge((v) => !v)}
                className={toolBtn(circledCharge)}
              >
                ⊕ Vòng
              </button>
              <button
                title="Hiện/ẩn CH₃ ở các đầu mạch carbon"
                onClick={() => setShowTerminalMethyl((v) => !v)}
                className={toolBtn(showTerminalMethyl)}
              >
                Hiện CH₃
              </button>
            </div>
          </div>

          {showShortcuts && (
            <div className="absolute right-2 top-full z-50 mt-1 w-96 rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-700 shadow-2xl">
              <div className="mb-2 flex items-center justify-between border-b border-slate-100 pb-1.5">
                <span className="font-semibold text-slate-800">Phím tắt nhanh (chuẩn ChemDraw)</span>
                <button onClick={() => setShowShortcuts(false)} className="rounded p-0.5 hover:bg-slate-100">
                  <X size={14} />
                </button>
              </div>
              <div className="space-y-1.5 leading-relaxed">
                <div>
                  <strong className="text-slate-900">Nguyên tử / Nhóm chức</strong>{' '}
                  <span className="text-slate-500">(hover đỉnh + bấm để đổi ngay):</span>
                  <div className="mt-0.5 font-mono text-[11px] text-slate-600">
                    C: ẩn · O: OH↔O · N: NH₂↔N · H · F · L: Cl · B: Br · I · S · P · A: COOH · M: CH₃ · +/-: điện tích · .: • / :
                  </div>
                </div>
                <div>
                  <strong className="text-slate-900">Liên kết</strong>{' '}
                  <span className="text-slate-500">(hover liên kết + bấm để đổi ngay):</span>
                  <div className="mt-0.5 font-mono text-[11px] text-slate-600">
                    1: đơn · 2: đôi · 3: ba · W: nêm đặc · D: nêm đứt · K: kéo mạch zigzag
                  </div>
                </div>
                <div>
                  <strong className="text-slate-900">Vòng:</strong>{' '}
                  <span className="font-mono text-[11px] text-slate-600">4, 5, 6: vòng 4/5/6 · R / 7: Benzen</span>
                </div>
                <div>
                  <strong className="text-slate-900">Chỉnh sửa:</strong>{' '}
                  <span className="font-mono text-[11px] text-slate-600">
                    V: Chọn/Di chuyển · Ctrl+A: Chọn hết · E: Tẩy · Del/Bksp: Xóa · Ctrl+Z/Y: Hoàn tác/Làm lại · Ctrl+Enter: Chèn lên bảng
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Atom / Functional Group Bar */}
        <div className="mb-3 flex flex-wrap items-center gap-1">
          {ATOM_LABELS.map((a) => {
            const t: Tool = { kind: 'atom', label: a.label }
            const hint =
              a.key === 'O'
                ? `${a.text} (phím O: xoay OH ↔ O)`
                : a.key === 'N'
                  ? `${a.text} (phím N: xoay NH₂ ↔ N)`
                  : a.key
                    ? `${a.text} (phím ${a.key})`
                    : a.text
            return (
              <button key={a.text} title={hint} onClick={() => setTool(t)} className={toolBtn(isSelected(t))}>
                {a.text}
                {a.key && <span className="ml-1 text-[10px] opacity-55">{a.key}</span>}
              </button>
            )
          })}
          <div className="ml-1 flex items-center gap-1">
            <input
              value={customGroup}
              onChange={(e) => setCustomGroup(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && applyCustomAtom()}
              placeholder="Nhóm khác (vd: SO3H)"
              className="w-36 rounded-md border border-slate-300 px-2 py-1 text-xs outline-none focus:border-indigo-500"
            />
            <button
              onClick={applyCustomAtom}
              disabled={!customGroup.trim()}
              className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700 hover:bg-slate-100 disabled:opacity-40"
            >
              Chọn
            </button>
          </div>
        </div>

        {/* Drawing SVG Canvas */}
        <div
          className={`relative overflow-hidden rounded-lg border border-slate-300 ${
            isDark ? 'bg-[#1f2d28]' : 'bg-white'
          }`}
        >
          <svg
            ref={svgRef}
            viewBox={`0 0 ${CANVAS_W} ${CANVAS_H}`}
            className="block h-[380px] w-full cursor-crosshair select-none"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerLeave={() => {
              setHoverAtomId(null)
              setHoverBondId(null)
            }}
          >
            {/* Lưới chấm mờ */}
            <defs>
              <pattern id="org-grid" width="26" height="26" patternUnits="userSpaceOnUse">
                <circle cx="1" cy="1" r="0.8" fill={isDark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.12)'} />
              </pattern>
            </defs>
            <rect width={CANVAS_W} height={CANVAS_H} fill="url(#org-grid)" />

            {/* Các liên kết (chuẩn ACS Document 1996 + nét đôi trong vòng thơm kiểu ChemDraw) */}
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
                      <line
                        x1={a1.x}
                        y1={a1.y}
                        x2={a2.x}
                        y2={a2.y}
                        stroke="rgba(99,102,241,0.32)"
                        strokeWidth={9}
                      />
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

              {/* Preview liên kết đang kéo */}
              {dragBond && (dragBond.toX !== dragBond.from.x || dragBond.toY !== dragBond.from.y) && (
                <line
                  x1={dragBond.from.x}
                  y1={dragBond.from.y}
                  x2={dragBond.toX}
                  y2={dragBond.toY}
                  strokeDasharray="5 4"
                  opacity={0.7}
                />
              )}

              {/* Preview mạch carbon zigzag đang kéo */}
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

            {/* Khung kéo chọn nhiều nguyên tử (Marquee) */}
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

            {/* Dấu ngoặc Polyme [...]n & Trạng thái chuyển tiếp [...]‡ */}
            {[...(graph.brackets ?? []), ...(dragBracket ? [dragBracket] : [])].map((br) => {
              const lx = Math.min(br.x1, br.x2)
              const rx = Math.max(br.x1, br.x2)
              const ty = Math.min(br.y1, br.y2)
              const by = Math.max(br.y1, br.y2)
              const lip = 8
              return (
                <g key={br.id}>
                  <path
                    d={`M ${lx + lip} ${ty} H ${lx} V ${by} H ${lx + lip}`}
                    stroke={stroke}
                    strokeWidth={ACS_LINE_WIDTH}
                    fill="none"
                  />
                  <path
                    d={`M ${rx - lip} ${ty} H ${rx} V ${by} H ${rx - lip}`}
                    stroke={stroke}
                    strokeWidth={ACS_LINE_WIDTH}
                    fill="none"
                  />
                  {br.kind === 'ts' ? (
                    <text
                      x={rx + 4}
                      y={ty + 10}
                      fontFamily={ACS_FONT_FAMILY}
                      fontSize={18}
                      fill={stroke}
                    >
                      ‡
                    </text>
                  ) : (
                    br.subscript && (
                      <text
                        x={rx + 4}
                        y={by + 5}
                        fontFamily={ACS_FONT_FAMILY}
                        fontSize={18}
                        fontStyle="italic"
                        fill={stroke}
                      >
                        {br.subscript}
                      </text>
                    )
                  )}
                </g>
              )
            })}

            {/* Dấu + giữa các chất */}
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

            {/* Mũi tên phản ứng (→, ⇌, ↔) + điều kiện trên/dưới */}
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
                      <path
                        d={`M ${ra.x2 + nx * 3.2} ${ra.y2 + ny * 3.2} L ${ra.x2 + nx * 3.2 - ux * 9 + nx * 4} ${ra.y2 + ny * 3.2 - uy * 9 + ny * 4}`}
                      />
                      <line x1={ra.x1 - nx * 3.2} y1={ra.y1 - ny * 3.2} x2={ra.x2 - nx * 3.2} y2={ra.y2 - ny * 3.2} />
                      <path
                        d={`M ${ra.x1 - nx * 3.2} ${ra.y1 - ny * 3.2} L ${ra.x1 - nx * 3.2 + ux * 9 - nx * 4} ${ra.y1 - ny * 3.2 + uy * 9 - ny * 4}`}
                      />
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
                    <text
                      x={mx}
                      y={my - 10}
                      textAnchor="middle"
                      dominantBaseline="alphabetic"
                      fontFamily={ACS_FONT_FAMILY}
                      fontSize={16}
                      fill={stroke}
                      stroke="none"
                    >
                      {ra.above}
                    </text>
                  )}
                  {ra.below && (
                    <text
                      x={mx}
                      y={my + 20}
                      textAnchor="middle"
                      dominantBaseline="alphabetic"
                      fontFamily={ACS_FONT_FAMILY}
                      fontSize={16}
                      fill={stroke}
                      stroke="none"
                    >
                      {ra.below}
                    </text>
                  )}
                </g>
              )
            })}

            {/* Mũi tên cong chuyển electron (2e đầy / 1e fishhook) */}
            {[...(graph.curvedArrows ?? []), ...(dragCurved ? [dragCurved] : [])].map((ca) => {
              const g = computeCurvedArrowGeometry(ca)
              const isDraft = ca === dragCurved
              return (
                <g key={ca.id} opacity={isDraft ? 0.75 : 1}>
                  <path
                    d={g.path}
                    stroke={stroke}
                    strokeWidth={1.4}
                    strokeDasharray={isDraft ? '4 3' : undefined}
                    fill="none"
                  />
                  {ca.electrons === 1 ? (
                    <path d={g.head} stroke={stroke} strokeWidth={1.4} fill="none" />
                  ) : (
                    <polygon fill={stroke} stroke="none" points={g.head} />
                  )}
                </g>
              )
            })}

            {/* Nhãn nguyên tử (neo đúng tâm nguyên tử đầu mối + auto-orient), điện tích/electron, đánh số IUPAC, cảnh báo sai hóa trị & điểm hover/chọn */}
            {graph.atoms.map((a) => {
              const lbl = labelMap.get(a.id)
              const mk = marksMap.get(a.id)
              const loc = layoutAtomLocant(graph, a)
              const valenceMsg = valenceErrors.get(a.id)
              const isSel = selectedIds.has(a.id)
              const atomColor = elementInkColor(lbl?.text ?? a.label, stroke, renderOpts)
              return (
                <g key={a.id}>
                  {isSel && (
                    <circle cx={a.x} cy={a.y} r="12" fill="rgba(14,165,233,0.18)" stroke="#0284c7" strokeWidth="1.4" />
                  )}
                  {valenceMsg && (
                    <circle
                      cx={a.x}
                      cy={a.y}
                      r="14"
                      fill="rgba(239,68,68,0.22)"
                      stroke="#ef4444"
                      strokeWidth="1.5"
                      strokeDasharray="3 2"
                    >
                      <title>{valenceMsg}</title>
                    </circle>
                  )}
                  {hoverAtomId === a.id && (
                    <circle cx={a.x} cy={a.y} r="10" fill="rgba(99,102,241,0.22)" stroke="#6366f1" strokeWidth="1.2" />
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
                      {lbl.text}
                    </text>
                  )}
                  {mk && (
                    <>
                      {mk.chargeCircle ? (
                        <>
                          <circle
                            cx={mk.chargeCircle.cx}
                            cy={mk.chargeCircle.cy}
                            r={mk.chargeCircle.r}
                            fill="none"
                            stroke={atomColor}
                            strokeWidth="1.1"
                          />
                          <text
                            x={mk.chargeCircle.cx}
                            y={mk.chargeCircle.cy + 4.5}
                            textAnchor="middle"
                            dominantBaseline="alphabetic"
                            fontFamily={ACS_FONT_FAMILY}
                            fontSize={13}
                            fontWeight="600"
                            fill={atomColor}
                          >
                            {mk.chargeText}
                          </text>
                        </>
                      ) : (
                        mk.chargeText && (
                          <text
                            x={mk.chargeX}
                            y={mk.chargeY}
                            textAnchor="start"
                            dominantBaseline="alphabetic"
                            fontFamily={ACS_FONT_FAMILY}
                            fontSize={16}
                            fontWeight="600"
                            fill={atomColor}
                          >
                            {mk.chargeText}
                          </text>
                        )
                      )}
                      {mk.dots.map((d, idx) => (
                        <circle key={idx} cx={d.x} cy={d.y} r={d.r} fill={atomColor} />
                      ))}
                    </>
                  )}
                  {loc && (
                    <text
                      x={loc.x}
                      y={loc.y}
                      textAnchor="middle"
                      dominantBaseline="alphabetic"
                      fontFamily={ACS_FONT_FAMILY}
                      fontSize={13}
                      fill={stroke}
                    >
                      {loc.text}
                    </text>
                  )}
                </g>
              )
            })}
          </svg>
        </div>

        {/* Thanh thông tin CTPT, Phân tử khối M & Tên hợp chất (thời gian thực) */}
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
          {formulaInfo ? (
            <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm">
              <span className="font-semibold text-indigo-700">{formulaInfo.formulaUnicode}</span>
              <span className="text-slate-600">
                M = <strong className="text-slate-800">{formulaInfo.mw.toFixed(2)}</strong> g/mol
              </span>
              {valenceErrors.size > 0 && (
                <span
                  title={[...valenceErrors.values()].join('\n')}
                  className="inline-flex items-center gap-1 rounded bg-red-100 px-1.5 py-0.5 text-xs font-medium text-red-700"
                >
                  <AlertTriangle size={12} /> Sai hóa trị ({valenceErrors.size})
                </span>
              )}
              {activeCompound ? (
                <span className="truncate text-xs text-slate-600">
                  · <strong className="text-slate-800">{activeCompound.commonName}</strong>{' '}
                  <span className="text-slate-500">({activeCompound.iupac})</span>
                </span>
              ) : matchedByFormula.length > 1 ? (
                <span className="truncate text-xs text-slate-600">
                  · Khớp CTPT: {matchedByFormula.map((m) => m.commonName).join(' / ')}
                </span>
              ) : null}
            </div>
          ) : (
            <span className="text-xs text-slate-400">Vẽ cấu trúc hoặc tìm tên hợp chất để xem CTPT và phân tử khối M.</span>
          )}
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              onClick={handleCopySmiles}
              disabled={graph.atoms.length === 0}
              title="Copy chuỗi SMILES của phân tử đang vẽ"
              className="flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40"
            >
              {smilesCopied ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
              {smilesCopied ? 'Đã copy SMILES!' : 'Copy SMILES'}
            </button>
            <button
              onClick={handleInsertFormulaText}
              disabled={!formulaInfo}
              className="flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40"
            >
              {formulaInserted ? <Check size={14} className="text-emerald-600" /> : <Type size={14} />}
              {formulaInserted ? 'Đã chèn CTPT!' : 'Chèn CTPT & M lên bảng'}
            </button>
          </div>
        </div>

        {/* Footer */}
        <div className="mt-2.5 flex items-center justify-between gap-2">
          <p className="text-xs text-slate-500">
            Hover đỉnh + phím (O, N, A, M...) hoặc hover liên kết + phím (1, 2, 3, W, D, Del) để đổi nhanh · Bấm{' '}
            <strong>?</strong> xem toàn bộ phím tắt.
          </p>
          <button
            onClick={handleInsert}
            disabled={graph.atoms.length === 0}
            title="Chèn cấu trúc lên bảng (Ctrl + Enter)"
            className="flex shrink-0 items-center gap-1.5 rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            <PenLine size={16} /> Chèn lên bảng
          </button>
        </div>
      </div>
    </div>
  )
}

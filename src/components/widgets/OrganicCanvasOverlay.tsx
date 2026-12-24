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
  History,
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
import { getViewport, inkColor, insertImageAt, insertText, type BoardViewport } from '../canvas/boardApi'
import { findCompoundsByFormula, searchCompounds, type CompoundEntry } from '../../data/commonCompounds'
import { useAppStore, type SavedOrganicItem } from '../../store/useAppStore'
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
  getConnectedComponent,
  layoutAtomLabel,
  layoutAtomLocant,
  layoutAtomMarks,
  mergeAtomPair,
  nextBondAngle,
  snapAnglePoint,
  sproutSubstituent,
  straightenTripleBond,
  transformAtoms,
  type BondType,
  type OrgAtom,
  type OrgBracket,
  type OrgCurvedArrow,
  type OrgGraph,
  type OrgReactionArrow,
  type OrgRenderOptions,
  type SubstituentKind,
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

/** Phím số / chữ gắn nhanh nhánh & vòng thế khi đang hover lên một NGUYÊN TỬ (atom). */
const ATOM_SPROUT_HOTKEY: Record<string, SubstituentKind> = {
  '1': 'methyl',
  '2': 'acetyl',
  '3': 'ethyl',
  '4': 'ring4',
  '5': 'ring5',
  '6': 'ring6',
  '7': 'phenyl',
  r: 'phenyl',
  '9': 'carboxyl',
}

const EMPTY_SAVED: SavedOrganicItem[] = []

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
  const dragMove = useRef<{ ids: Set<string>; lastX: number; lastY: number } | null>(null)
  const svgRef = useRef<SVGSVGElement>(null)

  const hasContent =
    graph.atoms.length > 0 ||
    (graph.brackets?.length ?? 0) > 0 ||
    (graph.reactionArrows?.length ?? 0) > 0 ||
    (graph.plusSigns?.length ?? 0) > 0 ||
    (graph.curvedArrows?.length ?? 0) > 0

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

  const renderOpts = useMemo<OrgRenderOptions>(
    () => ({ colorByElement, circledCharge, showTerminalMethyl, isDark, exportScale: 1 }),
    [colorByElement, circledCharge, showTerminalMethyl, isDark],
  )

  const formulaInfo = useMemo(() => analyzeFormula(graph), [graph])
  const valenceErrors = useMemo(() => findValenceErrors(graph), [graph])
  const searchResults = useMemo(() => searchCompounds(searchQuery), [searchQuery])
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
          if (!a.radical && !(a.lonePairs ?? 0)) return { ...a, radical: true, lonePairs: undefined }
          if (a.radical) return { ...a, radical: undefined, lonePairs: 1 }
          if (a.lonePairs === 1) return { ...a, lonePairs: 2 }
          return { ...a, radical: undefined, lonePairs: undefined }
        }),
      })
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

      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'c') {
        e.preventDefault()
        clipboardIds.current =
          selectedIds.size > 0 ? new Set(selectedIds) : new Set(graph.atoms.map((a) => a.id))
        return
      }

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

      if (e.ctrlKey || e.metaKey || e.altKey) return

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

      // Space -> Chuyển nhanh giữa công cụ Di chuyển/Chọn và công cụ vẽ trước đó
      if (e.key === ' ') {
        e.preventDefault()
        if (tool.kind === 'move') {
          setTool(prevToolRef.current)
        } else {
          prevToolRef.current = tool
          setTool({ kind: 'move' })
        }
        return
      }

      const k = e.key.toLowerCase()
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
      // Ngữ cảnh 1: đang hover lên một NGUYÊN TỬ + bấm phím số / R -> mọc nhánh / nhóm thế trực tiếp (giữ nguyên tool chuột)
      if (hoverAtomId && k in ATOM_SPROUT_HOTKEY) {
        e.preventDefault()
        commit(sproutSubstituent(graph, hoverAtomId, ATOM_SPROUT_HOTKEY[k]))
        return
      }

      // Ngữ cảnh 2: đang hover lên một LIÊN KẾT + bấm 1/2/3/W/D -> đổi bậc liên kết ngay (giữ nguyên tool chuột)
      if (hoverBondId && k in BOND_HOTKEY) {
        e.preventDefault()
        const nextType = BOND_HOTKEY[k]
        let nextGraph: OrgGraph = {
          ...graph,
          bonds: graph.bonds.map((b) => (b.id === hoverBondId ? { ...b, type: nextType } : b)),
        }
        if (nextType === 'triple') nextGraph = straightenTripleBond(nextGraph, hoverBondId)
        commit(nextGraph)
        return
      }

      // Ngữ cảnh 3: KHÔNG hover đỉnh/cạnh -> đổi công cụ vòng / liên kết như bình thường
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

      if (k in BOND_HOTKEY) {
        e.preventDefault()
        setTool({ kind: 'bond', type: BOND_HOTKEY[k] })
        return
      }

      if (k === 'o' || k === 'n' || k in SIMPLE_ATOM_HOTKEY) {
        e.preventDefault()
        const resolveCycle = (cur: string | null) => {
          if (k === 'o') return cur === 'OH' || cur === 'HO' ? 'O' : 'OH'
          if (k === 'n') return cur === 'NH₂' || cur === 'H₂N' ? 'N' : 'NH₂'
          return SIMPLE_ATOM_HOTKEY[k]
        }
        if (hoverAtomId) {
          // Hover & Press: đổi ngay đỉnh đang hover, GIỮ NGUYÊN công cụ chuột hiện tại
          const targetAtom = graph.atoms.find((a) => a.id === hoverAtomId)
          if (targetAtom) {
            const nextLabel = resolveCycle(targetAtom.label)
            commit({
              ...graph,
              atoms: graph.atoms.map((a) => (a.id === hoverAtomId ? { ...a, label: nextLabel } : a)),
            })
          }
        } else if (tool.kind === 'move' && selectedIds.size > 0) {
          // Đang chọn nhiều đỉnh trong Move mode -> áp dụng cho toàn bộ đỉnh đang chọn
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
  ])

  /** Chuyển tọa độ chuột trên màn hình sang tọa độ scene Excalidraw hiện tại. */
  const svgPoint = (e: React.PointerEvent<SVGSVGElement>) => {
    const rect = svgRef.current!.getBoundingClientRect()
    return {
      x: (e.clientX - rect.left) / vp.zoom - vp.scrollX,
      y: (e.clientY - rect.top) / vp.zoom - vp.scrollY,
    }
  }

  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return
    const { x, y } = svgPoint(e)
    const hitAtom = findNearestAtom(graph, x, y, atomHitR)
    const hitBond = hitAtom ? null : findNearestBond(graph, x, y, bondHitR)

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

    if (dragMove.current) {
      const dx = x - dragMove.current.lastX
      const dy = y - dragMove.current.lastY
      dragMove.current.lastX = x
      dragMove.current.lastY = y
      const ids = dragMove.current.ids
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
    if (dragMove.current) {
      const movedIds = dragMove.current.ids
      dragMove.current = null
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
      const ha = atomMap.get(hoverAtomId)
      if (!ha) return null
      const ang = nextBondAngle(graph, ha)
      const r = BOND_LEN / (2 * Math.sin(Math.PI / tool.sides))
      preview = addRing(graph, tool.sides, ha.x + Math.cos(ang) * r, ha.y + Math.sin(ang) * r, tool.aromatic)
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
  const toolBtn = (active: boolean) =>
    `rounded border px-1.5 py-0.5 text-[11px] font-medium transition ${
      active
        ? 'border-indigo-600 bg-indigo-600 text-white'
        : 'border-slate-200 bg-white/90 text-slate-700 hover:bg-slate-100'
    }`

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
        onPointerLeave={() => {
          setHoverAtomId(null)
          setHoverBondId(null)
          setCursorScene(null)
          setMergeTargetId(null)
        }}
      >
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
                  {ra.above}
                </text>
              )}
              {ra.below && (
                <text x={mx} y={my + 20} textAnchor="middle" dominantBaseline="alphabetic" fontFamily={ACS_FONT_FAMILY} fontSize={16} fill={stroke} stroke="none">
                  {ra.below}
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
                  {lbl.text}
                </text>
              )}
              {mk && (
                <>
                  {mk.chargeCircle ? (
                    <>
                      <circle cx={mk.chargeCircle.cx} cy={mk.chargeCircle.cy} r={mk.chargeCircle.r} fill="none" stroke={atomColor} strokeWidth="1.1" />
                      <text x={mk.chargeCircle.cx} y={mk.chargeCircle.cy + 4.5} textAnchor="middle" dominantBaseline="alphabetic" fontFamily={ACS_FONT_FAMILY} fontSize={13} fontWeight="600" fill={atomColor}>
                        {mk.chargeText}
                      </text>
                    </>
                  ) : (
                    mk.chargeText && (
                      <text x={mk.chargeX} y={mk.chargeY} textAnchor="start" dominantBaseline="alphabetic" fontFamily={ACS_FONT_FAMILY} fontSize={16} fontWeight="600" fill={atomColor}>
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
                <text x={loc.x} y={loc.y} textAnchor="middle" dominantBaseline="alphabetic" fontFamily={ACS_FONT_FAMILY} fontSize={13} fill={stroke}>
                  {loc.text}
                </text>
              )}
            </g>
          )
        })}
      </svg>

      {/* Dock công cụ nổi gọn phía trên kiểu ReShiki / ChemDraw */}
      <div className="pointer-events-auto absolute left-1/2 top-2 z-50 flex max-w-[97%] -translate-x-1/2 flex-col gap-1 rounded-xl border border-slate-200/90 bg-white/92 p-1.5 shadow-xl backdrop-blur-md">
        {/* Hàng 1: Tìm chất/SMILES + Liên kết + Mạch + Vòng + Điện tích + Chỉnh sửa */}
        <div className="flex flex-wrap items-center gap-1">
          <div className="relative w-52">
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
              placeholder="Tìm 76 chất / dán SMILES..."
              className="w-full rounded border border-slate-300 bg-white py-1 pl-6 pr-2 text-[11px] outline-none focus:border-indigo-500"
            />
            {searchOpen && (
              <ul className="absolute left-0 top-full z-50 mt-1 max-h-60 w-72 overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-2xl">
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
                      <span className="shrink-0 rounded bg-emerald-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-emerald-800">
                        {parsedSmiles.info.formulaUnicode}
                      </span>
                    </button>
                  </li>
                )}
                {searchResults.length === 0 && !parsedSmiles ? (
                  <li className="px-3 py-2 text-xs text-slate-400">Không tìm thấy hợp chất / SMILES</li>
                ) : (
                  searchResults.slice(0, 18).map((c) => (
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
                        <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
                          {toUnicodeFormula(c.formula)}
                        </span>
                      </button>
                    </li>
                  ))
                )}
              </ul>
            )}
          </div>

          <span className="h-4 w-px bg-slate-300" />

          {BOND_TOOLS.map((b) => (
            <button key={b.type} title={b.label} onClick={() => setTool({ kind: 'bond', type: b.type })} className={toolBtn(isSelected({ kind: 'bond', type: b.type }))}>
              {b.glyph}
              {b.key && <span className="ml-0.5 text-[9px] opacity-60">{b.key}</span>}
            </button>
          ))}
          <button title="Kéo chuỗi carbon zigzag (K)" onClick={() => setTool({ kind: 'chain' })} className={toolBtn(tool.kind === 'chain')}>
            ∿<span className="ml-0.5 text-[9px] opacity-60">K</span>
          </button>

          <span className="h-4 w-px bg-slate-300" />

          {RING_TOOLS.map((r) => {
            const t: Tool = { kind: 'ring', sides: r.sides, aromatic: r.aromatic, chair: r.chair, haworth: r.haworth }
            return (
              <button key={r.label} title={r.label} onClick={() => setTool(t)} className={toolBtn(isSelected(t))}>
                {r.glyph}
                {r.key && <span className="ml-0.5 text-[9px] opacity-60">{r.key}</span>}
              </button>
            )
          })}

          <span className="h-4 w-px bg-slate-300" />

          <button title="Tăng điện tích (+)" onClick={() => setTool({ kind: 'charge', delta: 1 })} className={toolBtn(isSelected({ kind: 'charge', delta: 1 }))}>
            ⊕
          </button>
          <button title="Giảm điện tích (−)" onClick={() => setTool({ kind: 'charge', delta: -1 })} className={toolBtn(isSelected({ kind: 'charge', delta: -1 }))}>
            ⊖
          </button>
          <button title="Gốc tự do • / Cặp e : (.)" onClick={() => setTool({ kind: 'electrons' })} className={toolBtn(tool.kind === 'electrons')}>
            •/:
          </button>

          <span className="h-4 w-px bg-slate-300" />

          <button title="Chọn vùng / Di chuyển (V · Ctrl+A)" onClick={() => setTool({ kind: 'move' })} className={toolBtn(tool.kind === 'move')}>
            <Move size={13} />
          </button>
          <button title="Lật ngang" onClick={() => commit(transformAtoms(graph, selectedIds, 'flipH'))} disabled={graph.atoms.length === 0} className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-slate-700 hover:bg-slate-100 disabled:opacity-40">
            <FlipHorizontal2 size={13} />
          </button>
          <button title="Lật dọc" onClick={() => commit(transformAtoms(graph, selectedIds, 'flipV'))} disabled={graph.atoms.length === 0} className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-slate-700 hover:bg-slate-100 disabled:opacity-40">
            <FlipVertical2 size={13} />
          </button>
          <button title="Xoay 30°" onClick={() => commit(transformAtoms(graph, selectedIds, 'rotate30'))} disabled={graph.atoms.length === 0} className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-slate-700 hover:bg-slate-100 disabled:opacity-40">
            <RotateCw size={13} />
          </button>
          <button title="Tẩy (E)" onClick={() => setTool({ kind: 'erase' })} className={toolBtn(tool.kind === 'erase')}>
            <Eraser size={13} />
          </button>
          <button title="Hoàn tác (Ctrl+Z)" onClick={undo} disabled={history.length === 0} className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-slate-700 hover:bg-slate-100 disabled:opacity-40">
            <Undo2 size={13} />
          </button>
          <button title="Làm lại (Ctrl+Y)" onClick={redo} disabled={future.length === 0} className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-slate-700 hover:bg-slate-100 disabled:opacity-40">
            <Redo2 size={13} />
          </button>
          <button title="Xóa nháp đang vẽ" onClick={() => commit(EMPTY_GRAPH)} disabled={!hasContent} className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-red-600 hover:bg-red-50 disabled:opacity-40">
            <Trash2 size={13} />
          </button>
          <button title="Bảng phím tắt (?)" onClick={() => setShowShortcuts((v) => !v)} className={toolBtn(showShortcuts)}>
            <HelpCircle size={13} />
          </button>
        </div>

        {/* Hàng 2: Nguyên tử/Nhóm chức + Sơ đồ phản ứng/Cơ chế/Polyme + Tùy chọn */}
        <div className="flex flex-wrap items-center gap-1 border-t border-slate-200/80 pt-1">
          {ATOM_LABELS.map((a) => {
            const t: Tool = { kind: 'atom', label: a.label }
            return (
              <button key={a.text} title={a.key ? `${a.text} (${a.key})` : a.text} onClick={() => setTool(t)} className={toolBtn(isSelected(t))}>
                {a.text}
              </button>
            )
          })}
          <input
            value={customGroup}
            onChange={(e) => setCustomGroup(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && applyCustomAtom()}
            placeholder="Nhóm..."
            title="Gõ nhóm chức tùy chọn rồi Enter (vd: SO3H)"
            className="w-16 rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[11px] outline-none focus:border-indigo-500"
          />

          <span className="h-4 w-px bg-slate-300" />

          <button title="Đánh số mạch chính IUPAC (1, 2, 3...)" onClick={() => setTool({ kind: 'locant' })} className={toolBtn(tool.kind === 'locant')}>
            <Hash size={12} />
          </button>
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

          {tool.kind === 'bracket' && tool.bracketKind === 'polymer' && (
            <input value={polymerSub} onChange={(e) => setPolymerSub(e.target.value)} className="w-8 rounded border border-indigo-300 bg-white px-1 py-0.5 text-center font-serif text-[11px] italic outline-none" />
          )}
          {tool.kind === 'reaction' && (
            <>
              <input value={arrowAbove} onChange={(e) => setArrowAbove(e.target.value)} placeholder="Trên..." className="w-24 rounded border border-indigo-300 bg-white px-1.5 py-0.5 text-[11px] outline-none" />
              <input value={arrowBelow} onChange={(e) => setArrowBelow(e.target.value)} placeholder="Dưới..." className="w-20 rounded border border-indigo-300 bg-white px-1.5 py-0.5 text-[11px] outline-none" />
            </>
          )}

          <div className="ml-auto flex items-center gap-1">
            <button title="Tô màu dị tố" onClick={() => setColorByElement((v) => !v)} className={toolBtn(colorByElement)}>
              Màu
            </button>
            <button title="Điện tích vòng tròn ⊕/⊖" onClick={() => setCircledCharge((v) => !v)} className={toolBtn(circledCharge)}>
              ⊕
            </button>
            <button title="Hiện CH₃ đầu mạch" onClick={() => setShowTerminalMethyl((v) => !v)} className={toolBtn(showTerminalMethyl)}>
              CH₃
            </button>
          </div>
        </div>

        {/* Popover bảng phím tắt */}
        {showShortcuts && (
          <div className="absolute right-2 top-full z-50 mt-1 w-96 rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-700 shadow-2xl">
            <div className="mb-1.5 flex items-center justify-between border-b border-slate-100 pb-1">
              <span className="font-semibold text-slate-800">Phím tắt vẽ hữu cơ (Alt+O mở/đóng)</span>
              <button onClick={() => setShowShortcuts(false)} className="rounded p-0.5 hover:bg-slate-100">
                <X size={14} />
              </button>
            </div>
            <div className="space-y-1 font-mono text-[11px] text-slate-600">
              <div><strong>Hover Đỉnh (đổi nhãn):</strong> C (ẩn) · O (OH↔O) · N (NH₂↔N) · H, F, L(Cl), B(Br), I, S, P, A(COOH), M(CH₃) · +/- · . (•/:)</div>
              <div><strong>Hover Đỉnh (mọc nhánh):</strong> 1 (-C) · 2 (-COCH₃) · 3 (-Et) · 4/5/6 (vòng 4/5/6) · 7/R (-Ph) · 9 (-COOH)</div>
              <div><strong>Hover Cạnh:</strong> 1 (đơn) · 2 (đôi) · 3 (ba, duỗi 180°) · W (nêm) · D (đứt)</div>
              <div><strong>Không hover (đổi tool):</strong> 1/2/3/W/D (liên kết) · K (mạch zigzag) · 4/5/6/R/7 (vòng · click cạnh ghép chung cạnh)</div>
              <div><strong>Chỉnh sửa:</strong> Space / V (chọn/kéo · double-click chọn cả phân tử · kéo đỉnh trùng đỉnh để gộp) · Ctrl+A/C/V/D · E (tẩy) · Del · Ctrl+Z/Y · Ctrl+Enter/Esc (chốt xuống bảng)</div>
            </div>
          </div>
        )}
      </div>

      {/* Thanh trạng thái mini phía dưới (tự nâng lên khi ở Teach Mode để không đè FloatingDock) */}
      <div
        className={`pointer-events-auto absolute left-1/2 z-50 flex max-w-[95%] -translate-x-1/2 flex-wrap items-center gap-2 rounded-xl border border-slate-200/90 bg-white/94 px-3 py-1.5 shadow-xl backdrop-blur-md ${
          mode === 'teach' ? 'bottom-16' : 'bottom-3'
        }`}
      >
        {formulaInfo ? (
          <div className="flex items-center gap-2 text-xs">
            <span className="font-semibold text-indigo-700">{formulaInfo.formulaUnicode}</span>
            <span className="text-slate-600">
              M = <strong className="text-slate-800">{formulaInfo.mw.toFixed(2)}</strong>
            </span>
            {valenceErrors.size > 0 && (
              <span title={[...valenceErrors.values()].join('\n')} className="inline-flex items-center gap-1 rounded bg-red-100 px-1.5 py-0.5 text-[11px] font-medium text-red-700">
                <AlertTriangle size={11} /> Sai hóa trị ({valenceErrors.size})
              </span>
            )}
            {activeCompound ? (
              <span className="hidden max-w-xs truncate text-slate-600 md:inline">
                · <strong className="text-slate-800">{activeCompound.commonName}</strong> ({activeCompound.iupac})
              </span>
            ) : matchedByFormula.length > 1 ? (
              <span className="hidden max-w-xs truncate text-slate-600 md:inline">
                · {matchedByFormula.map((m) => m.commonName).join(' / ')}
              </span>
            ) : null}
          </div>
        ) : (
          <span className="text-xs text-slate-500">
            Vẽ trực tiếp trên bảng · Bấm <strong>Chốt xuống bảng</strong> (hoặc <strong>Ctrl+Enter</strong> / <strong>Esc</strong>) để dán đúng vị trí
          </span>
        )}

        <div className="ml-1 flex items-center gap-1.5">
          {savedList.length > 0 && (
            <button
              onClick={() => commit(savedList[savedList.length - 1].graph)}
              title="Mở lại cấu trúc hữu cơ vừa chèn gần nhất trên trang này để chỉnh sửa"
              className="flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-700 hover:bg-slate-100"
            >
              <History size={12} /> Sửa gần nhất ({savedList.length})
            </button>
          )}
          {formulaInfo && (
            <>
              <button onClick={handleCopySmiles} className="flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-700 hover:bg-slate-100">
                {smilesCopied ? <Check size={12} className="text-emerald-600" /> : <Copy size={12} />} SMILES
              </button>
              <button onClick={handleInsertFormulaText} className="flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-700 hover:bg-slate-100">
                {formulaInserted ? <Check size={12} className="text-emerald-600" /> : <Type size={12} />} CTPT & M
              </button>
            </>
          )}
          <button
            onClick={closeWidget}
            title="Hủy nháp và quay lại bảng viết tay"
            className="flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-100"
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

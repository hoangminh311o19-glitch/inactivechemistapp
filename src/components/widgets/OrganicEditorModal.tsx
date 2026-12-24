import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  Check,
  Eraser,
  FlipHorizontal2,
  FlipVertical2,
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
import { parseSmilesToGraph } from './smilesParser'
import {
  ACS_FONT_FAMILY,
  ACS_FONT_SIZE,
  ACS_LINE_WIDTH,
  addChainPoints,
  addChairRing,
  addOrUpdateBond,
  addRing,
  analyzeFormula,
  BOND_LEN,
  computeBondGeometry,
  computeZigzagChain,
  deleteAtom,
  deleteAtoms,
  deleteBond,
  EMPTY_GRAPH,
  exportOrganicSvg,
  findNearestAtom,
  findNearestBond,
  findValenceErrors,
  fuseRingOnBond,
  layoutAtomLabel,
  layoutAtomMarks,
  makePreset,
  nextBondAngle,
  snapAnglePoint,
  straightenTripleBond,
  transformAtoms,
  type BondType,
  type OrgAtom,
  type OrgGraph,
} from './organicGraph'

type Tool =
  | { kind: 'bond'; type: BondType }
  | { kind: 'chain' }
  | { kind: 'ring'; sides: number; aromatic?: boolean; chair?: boolean }
  | { kind: 'atom'; label: string }
  | { kind: 'charge'; delta: 1 | -1 }
  | { kind: 'electrons' }
  | { kind: 'move' }
  | { kind: 'erase' }

const BOND_TOOLS: { type: BondType; label: string; glyph: string; key: string }[] = [
  { type: 'single', label: 'Liên kết đơn (1)', glyph: '—', key: '1' },
  { type: 'double', label: 'Liên kết đôi (2)', glyph: '=', key: '2' },
  { type: 'triple', label: 'Liên kết ba (3)', glyph: '≡', key: '3' },
  { type: 'wedge', label: 'Nêm đặc (W)', glyph: '▶', key: 'W' },
  { type: 'dash', label: 'Nêm đứt (D)', glyph: '┆', key: 'D' },
]

const RING_TOOLS: { sides: number; aromatic?: boolean; chair?: boolean; label: string; glyph: string; key: string }[] = [
  { sides: 6, aromatic: true, label: 'Vòng benzen (R / 7 · click liên kết để ghép chung cạnh)', glyph: '⌬', key: 'R' },
  { sides: 6, label: 'Cyclohexane (6 · click liên kết để ghép chung cạnh)', glyph: '⬡', key: '6' },
  { sides: 6, chair: true, label: 'Vòng ghế Cyclohexane', glyph: 'Ghế', key: '' },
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

  // Trạng thái kéo vẽ liên kết, kéo mạch zigzag hoặc di chuyển nguyên tử
  const [dragBond, setDragBond] = useState<{ from: OrgAtom; toX: number; toY: number } | null>(null)
  const [dragChain, setDragChain] = useState<{
    startAtomId: string | null
    startX: number
    startY: number
    points: { x: number; y: number }[]
  } | null>(null)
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

  const handleInsert = useCallback(() => {
    const exported = exportOrganicSvg(graph, inkColor())
    if (exported && insertImage(exported.dataURL, 'image/svg+xml', exported.width, exported.height)) {
      closeWidget()
    }
  }, [graph, closeWidget])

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
      if (hitAtom) commit(deleteAtom(graph, hitAtom.id))
      else if (hitBond) commit(deleteBond(graph, hitBond.id))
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
    () => new Map(graph.atoms.map((a) => [a.id, layoutAtomLabel(graph, a)])),
    [graph],
  )
  const marksMap = useMemo(
    () => new Map(graph.atoms.map((a) => [a.id, layoutAtomMarks(graph, a, labelMap.get(a.id) ?? null)])),
    [graph, labelMap],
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
              const t: Tool = { kind: 'ring', sides: r.sides, aromatic: r.aromatic, chair: r.chair }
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
                      <line key={idx} x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} />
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

            {/* Nhãn nguyên tử (neo đúng tâm nguyên tử đầu mối + auto-orient), điện tích/electron, cảnh báo sai hóa trị & điểm hover/chọn */}
            {graph.atoms.map((a) => {
              const lbl = labelMap.get(a.id)
              const mk = marksMap.get(a.id)
              const valenceMsg = valenceErrors.get(a.id)
              const isSel = selectedIds.has(a.id)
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
                      fill={stroke}
                    >
                      {lbl.text}
                    </text>
                  )}
                  {mk && (
                    <>
                      {mk.chargeText && (
                        <text
                          x={mk.chargeX}
                          y={mk.chargeY}
                          textAnchor="start"
                          dominantBaseline="alphabetic"
                          fontFamily={ACS_FONT_FAMILY}
                          fontSize={16}
                          fontWeight="600"
                          fill={stroke}
                        >
                          {mk.chargeText}
                        </text>
                      )}
                      {mk.dots.map((d, idx) => (
                        <circle key={idx} cx={d.x} cy={d.y} r={d.r} fill={stroke} />
                      ))}
                    </>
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
          <button
            onClick={handleInsertFormulaText}
            disabled={!formulaInfo}
            className="flex shrink-0 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40"
          >
            {formulaInserted ? <Check size={14} className="text-emerald-600" /> : <Type size={14} />}
            {formulaInserted ? 'Đã chèn CTPT!' : 'Chèn CTPT & M lên bảng'}
          </button>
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

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Check, Eraser, Move, PenLine, Search, Trash2, Type, Undo2, X } from 'lucide-react'
import { insertImage, insertText, inkColor } from '../canvas/boardApi'
import {
  COMMON_COMPOUNDS,
  findCompoundsByFormula,
  searchCompounds,
  type CompoundEntry,
} from '../../data/commonCompounds'
import { useAppStore } from '../../store/useAppStore'
import { toUnicodeFormula } from './chemText'
import {
  ACS_BOLD_WIDTH,
  ACS_BOND_SPACING,
  ACS_FONT_FAMILY,
  ACS_FONT_SIZE,
  ACS_LINE_WIDTH,
  addOrUpdateBond,
  addRing,
  analyzeFormula,
  BOND_LEN,
  deleteAtom,
  deleteBond,
  EMPTY_GRAPH,
  exportOrganicSvg,
  findNearestAtom,
  findNearestBond,
  makePreset,
  nextBondAngle,
  snapAnglePoint,
  trimBondEnds,
  type BondType,
  type OrgAtom,
  type OrgGraph,
} from './organicGraph'

type Tool =
  | { kind: 'bond'; type: BondType }
  | { kind: 'ring'; sides: number; aromatic?: boolean }
  | { kind: 'atom'; label: string }
  | { kind: 'move' }
  | { kind: 'erase' }

const BOND_TOOLS: { type: BondType; label: string; glyph: string }[] = [
  { type: 'single', label: 'Liên kết đơn', glyph: '—' },
  { type: 'double', label: 'Liên kết đôi', glyph: '=' },
  { type: 'triple', label: 'Liên kết ba', glyph: '≡' },
  { type: 'wedge', label: 'Nêm đặc', glyph: '▶' },
  { type: 'dash', label: 'Nêm đứt', glyph: '┆' },
]

const RING_TOOLS: { sides: number; aromatic?: boolean; label: string; glyph: string }[] = [
  { sides: 6, aromatic: true, label: 'Vòng benzen', glyph: '⌬' },
  { sides: 6, label: 'Cyclohexane', glyph: '⬡' },
  { sides: 5, label: 'Cyclopentane', glyph: '⬠' },
  { sides: 4, label: 'Cyclobutane', glyph: '▢' },
  { sides: 3, label: 'Cyclopropane', glyph: '△' },
]

const ATOM_LABELS = [
  { label: '', text: 'C (ẩn)' },
  { label: 'O', text: 'O' },
  { label: 'N', text: 'N' },
  { label: 'H', text: 'H' },
  { label: 'OH', text: 'OH' },
  { label: 'NH₂', text: 'NH₂' },
  { label: 'CH₃', text: 'CH₃' },
  { label: 'COOH', text: 'COOH' },
  { label: 'CHO', text: 'CHO' },
  { label: 'Cl', text: 'Cl' },
  { label: 'Br', text: 'Br' },
  { label: 'NO₂', text: 'NO₂' },
]

const CANVAS_W = 760
const CANVAS_H = 420

export default function OrganicEditorModal() {
  const closeWidget = useAppStore((s) => s.closeWidget)
  const background = useAppStore((s) => s.background)
  const isDark = background === 'chalkboard'

  const [graph, setGraph] = useState<OrgGraph>(() => makePreset('benzene', CANVAS_W / 2, CANVAS_H / 2))
  const [history, setHistory] = useState<OrgGraph[]>([])
  const [tool, setTool] = useState<Tool>({ kind: 'bond', type: 'single' })
  const [customGroup, setCustomGroup] = useState('')
  const [hoverAtomId, setHoverAtomId] = useState<string | null>(null)

  // Tìm kiếm hợp chất trong từ điển Tên <-> Cấu trúc
  const [searchQuery, setSearchQuery] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [loadedCompound, setLoadedCompound] = useState<CompoundEntry | null>(
    () => COMMON_COMPOUNDS.find((c) => c.id === 'benzene') ?? null,
  )
  const [formulaInserted, setFormulaInserted] = useState(false)

  // Trạng thái kéo vẽ liên kết hoặc di chuyển nguyên tử
  const [dragBond, setDragBond] = useState<{ from: OrgAtom; toX: number; toY: number } | null>(null)
  const dragMoveId = useRef<string | null>(null)
  const svgRef = useRef<SVGSVGElement>(null)

  const commit = useCallback((next: OrgGraph, compound: CompoundEntry | null = null) => {
    setGraph((prev) => {
      setHistory((h) => [...h.slice(-29), prev])
      return next
    })
    setLoadedCompound(compound)
  }, [])

  const undo = useCallback(() => {
    setHistory((h) => {
      if (h.length === 0) return h
      const last = h[h.length - 1]
      setGraph(last)
      setLoadedCompound(null)
      return h.slice(0, -1)
    })
  }, [])

  const formulaInfo = useMemo(() => analyzeFormula(graph), [graph])
  const searchResults = useMemo(() => searchCompounds(searchQuery), [searchQuery])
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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        undo()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [undo])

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
        dragMoveId.current = hitAtom.id
        e.currentTarget.setPointerCapture(e.pointerId)
      }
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

    if (tool.kind === 'ring') {
      if (hitAtom) {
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
      commit({ ...graph, bonds: graph.bonds.map((b) => (b.id === hitBond.id ? { ...b, type: nextType } : b)) })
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
    if (dragMoveId.current) {
      const id = dragMoveId.current
      setGraph((g) => ({
        ...g,
        atoms: g.atoms.map((a) => (a.id === id ? { ...a, x: Math.round(x), y: Math.round(y) } : a)),
      }))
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
    const near = findNearestAtom(graph, x, y)
    setHoverAtomId(near?.id ?? null)
  }

  const onPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (dragMoveId.current) {
      dragMoveId.current = null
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

  const handleInsert = () => {
    const exported = exportOrganicSvg(graph, inkColor())
    if (exported && insertImage(exported.dataURL, 'image/svg+xml', exported.width, exported.height)) {
      closeWidget()
    }
  }

  const applyCustomAtom = () => {
    const formatted = toUnicodeFormula(customGroup.trim())
    if (!formatted) return
    setTool({ kind: 'atom', label: formatted })
  }

  const stroke = isDark ? '#f5f5f0' : '#1e1e1e'
  const atomMap = new Map(graph.atoms.map((a) => [a.id, a]))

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
                if (e.key === 'Enter' && searchResults.length > 0) {
                  e.preventDefault()
                  loadCompound(searchResults[0])
                } else if (e.key === 'Escape') {
                  setSearchOpen(false)
                }
              }}
              placeholder="Tìm chất (vd: paracetamol, vitamin C...)"
              className="w-full rounded-md border border-slate-300 py-1.5 pl-8 pr-2.5 text-xs outline-none focus:border-indigo-500"
            />
            {searchOpen && (
              <ul className="absolute left-0 right-0 top-full z-50 mt-1 max-h-64 overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-xl">
                {searchResults.length === 0 ? (
                  <li className="px-3 py-2 text-xs text-slate-400">Không tìm thấy hợp chất phù hợp</li>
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
        <div className="mb-2 flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2">
          <div className="flex items-center gap-1">
            {BOND_TOOLS.map((b) => (
              <button
                key={b.type}
                title={b.label}
                onClick={() => setTool({ kind: 'bond', type: b.type })}
                className={toolBtn(isSelected({ kind: 'bond', type: b.type }))}
              >
                {b.glyph}
              </button>
            ))}
          </div>

          <span className="h-5 w-px bg-slate-300" />

          <div className="flex items-center gap-1">
            {RING_TOOLS.map((r) => {
              const t: Tool = { kind: 'ring', sides: r.sides, aromatic: r.aromatic }
              return (
                <button key={r.label} title={r.label} onClick={() => setTool(t)} className={toolBtn(isSelected(t))}>
                  {r.glyph}
                </button>
              )
            })}
          </div>

          <span className="h-5 w-px bg-slate-300" />

          <div className="flex items-center gap-1">
            <button
              title="Di chuyển nguyên tử"
              onClick={() => setTool({ kind: 'move' })}
              className={toolBtn(tool.kind === 'move')}
            >
              <Move size={14} />
            </button>
            <button
              title="Xóa nguyên tử / liên kết"
              onClick={() => setTool({ kind: 'erase' })}
              className={toolBtn(tool.kind === 'erase')}
            >
              <Eraser size={14} />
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
              title="Xóa toàn bộ"
              onClick={() => commit(EMPTY_GRAPH)}
              disabled={graph.atoms.length === 0}
              className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-red-600 hover:bg-red-50 disabled:opacity-40"
            >
              <Trash2 size={14} />
            </button>
          </div>
        </div>

        {/* Atom / Functional Group Bar */}
        <div className="mb-3 flex flex-wrap items-center gap-1">
          {ATOM_LABELS.map((a) => {
            const t: Tool = { kind: 'atom', label: a.label }
            return (
              <button key={a.text} onClick={() => setTool(t)} className={toolBtn(isSelected(t))}>
                {a.text}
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
          >
            {/* Lưới chấm mờ */}
            <defs>
              <pattern id="org-grid" width="26" height="26" patternUnits="userSpaceOnUse">
                <circle cx="1" cy="1" r="0.8" fill={isDark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.12)'} />
              </pattern>
            </defs>
            <rect width={CANVAS_W} height={CANVAS_H} fill="url(#org-grid)" />

            {/* Các liên kết (chuẩn ACS Document 1996) */}
            <g fill="none" stroke={stroke} strokeWidth={ACS_LINE_WIDTH} strokeLinecap="round" strokeLinejoin="round">
              {graph.bonds.map((b) => {
                const a1 = atomMap.get(b.from)
                const a2 = atomMap.get(b.to)
                if (!a1 || !a2) return null
                const { x1, y1, x2, y2, ux, uy } = trimBondEnds(a1, a2)
                const nx = -uy
                const ny = ux

                if (b.type === 'single') return <line key={b.id} x1={x1} y1={y1} x2={x2} y2={y2} />
                if (b.type === 'double') {
                  const o = ACS_BOND_SPACING / 2
                  return (
                    <g key={b.id}>
                      <line x1={x1 + nx * o} y1={y1 + ny * o} x2={x2 + nx * o} y2={y2 + ny * o} />
                      <line x1={x1 - nx * o} y1={y1 - ny * o} x2={x2 - nx * o} y2={y2 - ny * o} />
                    </g>
                  )
                }
                if (b.type === 'triple') {
                  const o = ACS_BOND_SPACING * 0.85
                  return (
                    <g key={b.id}>
                      <line x1={x1} y1={y1} x2={x2} y2={y2} />
                      <line x1={x1 + nx * o} y1={y1 + ny * o} x2={x2 + nx * o} y2={y2 + ny * o} />
                      <line x1={x1 - nx * o} y1={y1 - ny * o} x2={x2 - nx * o} y2={y2 - ny * o} />
                    </g>
                  )
                }
                if (b.type === 'wedge') {
                  const w = ACS_BOLD_WIDTH / 2
                  return (
                    <polygon
                      key={b.id}
                      fill={stroke}
                      stroke="none"
                      points={`${x1},${y1} ${x2 + nx * w},${y2 + ny * w} ${x2 - nx * w},${y2 - ny * w}`}
                    />
                  )
                }
                // dash
                const wedgeHalf = ACS_BOLD_WIDTH / 2
                return (
                  <g key={b.id}>
                    {[1, 2, 3, 4, 5, 6].map((i) => {
                      const t = i / 7
                      const cx = x1 + (x2 - x1) * t
                      const cy = y1 + (y2 - y1) * t
                      const w = 0.8 + t * (wedgeHalf - 0.5)
                      return (
                        <line key={i} x1={cx + nx * w} y1={cy + ny * w} x2={cx - nx * w} y2={cy - ny * w} />
                      )
                    })}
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
            </g>

            {/* Nhãn nguyên tử + điểm hover */}
            {graph.atoms.map((a) => (
              <g key={a.id}>
                {hoverAtomId === a.id && (
                  <circle cx={a.x} cy={a.y} r="10" fill="rgba(99,102,241,0.22)" stroke="#6366f1" strokeWidth="1.2" />
                )}
                {a.label && (
                  <text
                    x={a.x}
                    y={a.y}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontFamily={ACS_FONT_FAMILY}
                    fontSize={ACS_FONT_SIZE}
                    fill={stroke}
                  >
                    {a.label}
                  </text>
                )}
              </g>
            ))}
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
            Click đỉnh để nối nhánh 120° · Kéo từ đỉnh để chọn hướng · Click liên kết để đổi đơn/đôi/ba · Màu nét tự theo nền bảng.
          </p>
          <button
            onClick={handleInsert}
            disabled={graph.atoms.length === 0}
            className="flex shrink-0 items-center gap-1.5 rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            <PenLine size={16} /> Chèn lên bảng
          </button>
        </div>
      </div>
    </div>
  )
}

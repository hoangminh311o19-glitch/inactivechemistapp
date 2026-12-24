import { useEffect, useRef, useState } from 'react'
import { ChevronDown, Eraser, GripVertical, Highlighter, PenTool, Plus, RotateCcw, Trash2, Wand2, X } from 'lucide-react'
import { FULL_COLOR_PALETTE } from '../../data/colorPalette'
import { useAppStore, type PenPreset } from '../../store/useAppStore'
import { activateBoardTool, applyPenPreset, inkColor } from './boardApi'

const PEN_WIDTH_STEPS = [
  { label: '0.3', value: 0.3 },
  { label: '0.5', value: 0.5 },
  { label: '0.75', value: 0.75 },
  { label: '1.2', value: 1.2 },
  { label: '2', value: 2 },
]

const HL_WIDTH_STEPS = [
  { label: '2', value: 2 },
  { label: '3.5', value: 3.5 },
  { label: '5', value: 5 },
  { label: '8', value: 8 },
]

const fmtWidth = (w: number) => `${Number(w.toFixed(2))}px`

const STROKE_STYLES: { id: PenPreset['strokeStyle']; label: string; preview: string }[] = [
  { id: 'solid', label: 'Nét liền', preview: '───' },
  { id: 'dashed', label: 'Nét đứt', preview: '- - -' },
  { id: 'dotted', label: 'Nét chấm', preview: '···' },
]

/**
 * Hộp bút kiểu Microsoft OneNote nổi gọn phía dưới bảng viết tay:
 * - Bút bi/bút máy (opacity 100%) + Bút dạ quang (bán trong suốt 45%)
 * - Click bút đang chọn -> chỉnh nhanh Màu (Full Palette + Color Picker), Độ dày, Kiểu nét, Độ mờ, Xóa bút
 * - Nút "+ Thêm bút" tự tạo và lưu vĩnh viễn trong localStorage
 * - Chuyển nhanh sang Tẩy (0) và Con trỏ Laser (K)
 */
export default function PenGallery() {
  const widget = useAppStore((s) => s.widget)
  const selectedLabware = useAppStore((s) => s.selectedLabware)
  const background = useAppStore((s) => s.background)
  const activeBoardTool = useAppStore((s) => s.activeBoardTool)
  const penPresets = useAppStore((s) => s.penPresets)
  const activePenId = useAppStore((s) => s.activePenId)
  const setActivePenId = useAppStore((s) => s.setActivePenId)
  const addPenPreset = useAppStore((s) => s.addPenPreset)
  const updatePenPreset = useAppStore((s) => s.updatePenPreset)
  const deletePenPreset = useAppStore((s) => s.deletePenPreset)
  const resetPenPresets = useAppStore((s) => s.resetPenPresets)

  const [editingPenId, setEditingPenId] = useState<string | null>(null)
  const [addingPen, setAddingPen] = useState(false)
  const [pos, setPos] = useState<{ x: number; y: number }>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('chem-pen-gallery-pos') || 'null') as { x?: number; y?: number } | null
      if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)) {
        return { x: saved.x!, y: saved.y! }
      }
    } catch {
      // Bỏ qua
    }
    return { x: 0, y: 0 }
  })
  const [dragging, setDragging] = useState(false)
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null)
  const [newDraft, setNewDraft] = useState<Omit<PenPreset, 'id'>>({
    name: 'Bút mới',
    kind: 'pen',
    color: '#6366f1',
    strokeWidth: 0.5,
    opacity: 100,
    strokeStyle: 'solid',
  })

  const wrapRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!editingPenId && !addingPen) return
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setEditingPenId(null)
        setAddingPen(false)
      }
    }
    window.addEventListener('mousedown', onDown)
    return () => window.removeEventListener('mousedown', onDown)
  }, [editingPenId, addingPen])

  // Ẩn Hộp bút khi đang ở chế độ Vẽ công thức hữu cơ hoặc đang chỉnh dụng cụ ReShiki
  if (widget === 'organic' || selectedLabware !== null) return null

  const isDrawActive = activeBoardTool === 'freedraw'
  const isEraserActive = activeBoardTool === 'eraser'
  const isLaserActive = activeBoardTool === 'laser'
  const editingPen = editingPenId ? penPresets.find((p) => p.id === editingPenId) ?? null : null

  const displayColor = (pen: PenPreset) => (pen.autoInk ? (background === 'chalkboard' ? '#f5f3ee' : '#18181b') : pen.color)

  const handleSelectPen = (pen: PenPreset) => {
    setAddingPen(false)
    if (isDrawActive && activePenId === pen.id) {
      setEditingPenId((prev) => (prev === pen.id ? null : pen.id))
      return
    }
    setEditingPenId(null)
    setActivePenId(pen.id)
    applyPenPreset(pen)
  }

  const handlePatchEditing = (patch: Partial<PenPreset>) => {
    if (!editingPen) return
    const next: PenPreset = { ...editingPen, ...patch, autoInk: patch.color ? false : editingPen.autoInk }
    updatePenPreset(editingPen.id, { ...patch, ...(patch.color ? { autoInk: false } : {}) })
    applyPenPreset(next)
  }

  const handleCreatePen = () => {
    const label = newDraft.name.trim() || (newDraft.kind === 'highlighter' ? 'Dạ quang mới' : 'Bút mới')
    const id = addPenPreset({ ...newDraft, name: label })
    const created: PenPreset = { ...newDraft, id, name: label, isCustom: true }
    applyPenPreset(created)
    setAddingPen(false)
  }

  const onGripDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    dragRef.current = { startX: e.clientX, startY: e.clientY, origX: pos.x, origY: pos.y }
    setDragging(true)
  }

  const onGripMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return
    setPos({
      x: dragRef.current.origX + (e.clientX - dragRef.current.startX),
      y: dragRef.current.origY + (e.clientY - dragRef.current.startY),
    })
  }

  const onGripUp = () => {
    if (!dragRef.current) return
    dragRef.current = null
    setDragging(false)
    try {
      localStorage.setItem('chem-pen-gallery-pos', JSON.stringify(pos))
    } catch {
      // Bỏ qua
    }
  }

  const resetPos = () => {
    const next = { x: 0, y: 0 }
    setPos(next)
    try {
      localStorage.setItem('chem-pen-gallery-pos', JSON.stringify(next))
    } catch {
      // Bỏ qua
    }
  }

  return (
    <div
      ref={wrapRef}
      style={{
        top: 'calc(10px + 46px * var(--toolbar-scale, 1))',
        transform: `translate(calc(-50% + ${Math.round(pos.x)}px), ${Math.round(pos.y)}px) scale(var(--toolbar-scale, 1))`,
        transformOrigin: 'top center',
      }}
      className="pointer-events-auto absolute left-1/2 z-40 flex flex-col items-center"
    >
      {/* Thanh Hộp bút OneNote chính có tay nắm kéo di chuyển tự do (nhấp đúp để về giữa) */}
      <div className="flex items-center gap-1 rounded-2xl border border-[#3E4A44] bg-[#2D3732] px-1.5 py-1 shadow-xl">
        <div
          onPointerDown={onGripDown}
          onPointerMove={onGripMove}
          onPointerUp={onGripUp}
          onPointerCancel={onGripUp}
          onDoubleClick={resetPos}
          title="Giữ và kéo để di chuyển Hộp bút · Nhấp đúp để đưa về vị trí giữa"
          className={`flex h-9 w-5 shrink-0 select-none items-center justify-center rounded-lg text-[#B9C0BC] transition hover:bg-[#3E4A44] hover:text-[#C8925A] ${
            dragging ? 'cursor-grabbing text-[#C8925A]' : 'cursor-grab'
          }`}
        >
          <GripVertical size={14} />
        </div>
        {penPresets.map((pen) => {
          const active = isDrawActive && activePenId === pen.id
          const col = displayColor(pen)
          return (
            <button
              key={pen.id}
              type="button"
              onClick={() => handleSelectPen(pen)}
              title={`${pen.name} (${fmtWidth(pen.strokeWidth)} · ${pen.opacity}%) — Bấm lần nữa để chỉnh màu/độ dày`}
              className={`group relative flex h-9 w-8 flex-col items-center justify-center rounded-xl transition ${
                active
                  ? 'bg-[#232B27] ring-2 ring-[#B83227]'
                  : 'hover:bg-[#3E4A44]/80'
              }`}
            >
              {pen.kind === 'highlighter' ? (
                <Highlighter size={16} style={{ color: col }} />
              ) : (
                <PenTool size={15} style={{ color: col }} />
              )}
              <span
                className="mt-1 rounded-full"
                style={{
                  backgroundColor: col,
                  opacity: Math.max(0.45, pen.opacity / 100),
                  width: pen.kind === 'highlighter' ? 16 : 13,
                  height: Math.max(1.5, Math.min(5, Number((pen.strokeWidth * 1.4).toFixed(1)))),
                }}
              />
              {active && (
                <ChevronDown size={9} className="absolute right-0.5 bottom-0 text-[#C8925A]" />
              )}
            </button>
          )
        })}

        {/* Nút + Thêm bút */}
        <button
          type="button"
          onClick={() => {
            setEditingPenId(null)
            setAddingPen((v) => !v)
          }}
          title="Thêm cây bút hoặc bút dạ quang mới"
          className={`flex h-9 w-8 items-center justify-center rounded-xl border border-dashed transition ${
            addingPen
              ? 'border-[#C8925A] bg-[#B83227] text-[#F5F3EE]'
              : 'border-[#3E4A44] text-[#B9C0BC] hover:border-[#C8925A] hover:text-[#F5F3EE]'
          }`}
        >
          <Plus size={14} />
        </button>

        <span className="mx-0.5 h-5 w-px bg-[#3E4A44]" />

        {/* Tẩy (0) */}
        <button
          type="button"
          onClick={() => {
            setEditingPenId(null)
            setAddingPen(false)
            activateBoardTool(isEraserActive ? 'freedraw' : 'eraser')
          }}
          title="Tẩy nét vẽ (Phím tắt: 0)"
          className={`flex h-9 w-8 items-center justify-center rounded-xl transition ${
            isEraserActive
              ? 'bg-[#B83227] text-[#F5F3EE]'
              : 'text-[#B9C0BC] hover:bg-[#3E4A44] hover:text-[#F5F3EE]'
          }`}
        >
          <Eraser size={16} />
        </button>

        {/* Con trỏ Laser (K) */}
        <button
          type="button"
          onClick={() => {
            setEditingPenId(null)
            setAddingPen(false)
            activateBoardTool(isLaserActive ? 'freedraw' : 'laser')
          }}
          title="Con trỏ Laser chỉ bảng (Phím tắt: K)"
          className={`flex h-9 w-8 items-center justify-center rounded-xl transition ${
            isLaserActive
              ? 'bg-[#B83227] text-[#F5F3EE]'
              : 'text-[#C8925A] hover:bg-[#3E4A44] hover:text-[#F5F3EE]'
          }`}
        >
          <Wand2 size={16} />
        </button>
      </div>

      {/* Popover chỉnh nhanh cây bút đang chọn (mở xuống dưới) */}
      {editingPen && (
        <div className="mt-2 w-80 rounded-2xl border border-[#3E4A44] bg-[#2D3732] p-3.5 text-xs text-[#F5F3EE] shadow-2xl">
          <div className="mb-2.5 flex items-center justify-between border-b border-[#3E4A44] pb-2">
            <span className="flex items-center gap-1.5 font-semibold text-[#F5F3EE]">
              {editingPen.kind === 'highlighter' ? (
                <Highlighter size={14} className="text-[#C8925A]" />
              ) : (
                <PenTool size={14} className="text-[#C8925A]" />
              )}
              Tùy chỉnh: {editingPen.name}
            </span>
            <button
              type="button"
              onClick={() => setEditingPenId(null)}
              className="rounded p-0.5 text-[#B9C0BC] hover:bg-[#3E4A44] hover:text-[#F5F3EE]"
            >
              <X size={14} />
            </button>
          </div>

          {/* Chọn loại bút */}
          <div className="mb-2.5 grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => handlePatchEditing({ kind: 'pen', opacity: 100, strokeWidth: Math.min(editingPen.strokeWidth, 1) })}
              className={`rounded-lg py-1 text-[11px] font-medium transition ${
                editingPen.kind === 'pen'
                  ? 'bg-[#B83227] text-[#F5F3EE]'
                  : 'bg-[#232B27] text-[#B9C0BC] hover:bg-[#3E4A44]'
              }`}
            >
              Bút viết (100%)
            </button>
            <button
              type="button"
              onClick={() => handlePatchEditing({ kind: 'highlighter', opacity: 42, strokeWidth: Math.max(editingPen.strokeWidth, 3.5) })}
              className={`rounded-lg py-1 text-[11px] font-medium transition ${
                editingPen.kind === 'highlighter'
                  ? 'bg-[#B83227] text-[#F5F3EE]'
                  : 'bg-[#232B27] text-[#B9C0BC] hover:bg-[#3E4A44]'
              }`}
            >
              Dạ quang (bán trong suốt)
            </button>
          </div>

          {/* Màu sắc (Full Palette + Color Picker tự do) */}
          <div className="mb-2.5">
            <div className="mb-1.5 flex items-center justify-between text-[11px] text-[#B9C0BC]">
              <span>Màu mực</span>
              <div className="flex items-center gap-1.5">
                <input
                  type="color"
                  title="Chọn mã màu tùy ý"
                  value={displayColor(editingPen)}
                  onChange={(e) => handlePatchEditing({ color: e.target.value })}
                  className="h-5 w-5 cursor-pointer rounded border border-[#3E4A44] bg-transparent p-0"
                />
                {editingPen.id === 'pen-ink' && (
                  <button
                    type="button"
                    onClick={() => {
                      updatePenPreset(editingPen.id, { autoInk: true, color: inkColor() })
                      applyPenPreset({ ...editingPen, autoInk: true, color: inkColor() })
                    }}
                    className="rounded border border-[#3E4A44] px-1.5 py-0.5 text-[10px] text-[#C8925A] hover:bg-[#3E4A44]"
                  >
                    Tự động theo nền
                  </button>
                )}
              </div>
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {FULL_COLOR_PALETTE.map((c) => (
                <button
                  key={c.color}
                  type="button"
                  title={c.name}
                  onClick={() => handlePatchEditing({ color: c.color })}
                  style={{ backgroundColor: c.color }}
                  className={`h-6 w-6 rounded-full border transition ${
                    displayColor(editingPen).toLowerCase() === c.color.toLowerCase()
                      ? 'scale-110 border-[#F5F3EE] ring-2 ring-[#C8925A]'
                      : 'border-[#3E4A44] hover:scale-110'
                  }`}
                />
              ))}
            </div>
          </div>

          {/* Độ dày nét (hỗ trợ số thập phân siêu mảnh từ 0.25px giống Microsoft Edge) */}
          <div className="mb-2.5">
            <div className="mb-1 flex items-center justify-between text-[11px] text-[#B9C0BC]">
              <span>Độ dày nét</span>
              <span className="font-mono font-semibold text-[#C8925A]">{fmtWidth(editingPen.strokeWidth)}</span>
            </div>
            <input
              type="range"
              min={0.25}
              max={editingPen.kind === 'highlighter' ? 10 : 4}
              step={0.05}
              value={editingPen.strokeWidth}
              onChange={(e) => handlePatchEditing({ strokeWidth: Number(e.target.value) })}
              className="mb-1.5 h-1.5 w-full cursor-pointer accent-[#C8925A]"
            />
            <div className={`grid gap-1 ${editingPen.kind === 'highlighter' ? 'grid-cols-4' : 'grid-cols-5'}`}>
              {(editingPen.kind === 'highlighter' ? HL_WIDTH_STEPS : PEN_WIDTH_STEPS).map((st) => (
                <button
                  key={st.value}
                  type="button"
                  onClick={() => handlePatchEditing({ strokeWidth: st.value })}
                  className={`rounded py-0.5 text-[10px] ${
                    Math.abs(editingPen.strokeWidth - st.value) < 0.02
                      ? 'bg-[#C8925A] font-semibold text-[#232B27]'
                      : 'bg-[#232B27] text-[#B9C0BC] hover:bg-[#3E4A44]'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
          </div>

          {/* Kiểu nét & Độ mờ */}
          <div className="mb-2.5 grid grid-cols-3 gap-1">
            {STROKE_STYLES.map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => handlePatchEditing({ strokeStyle: st.id })}
                className={`rounded py-1 text-[10px] font-medium ${
                  editingPen.strokeStyle === st.id
                    ? 'bg-[#3E4A44] text-[#F5F3EE] ring-1 ring-[#C8925A]'
                    : 'bg-[#232B27] text-[#B9C0BC] hover:bg-[#3E4A44]'
                }`}
              >
                {st.preview} {st.label}
              </button>
            ))}
          </div>

          <div className="mb-2.5">
            <div className="mb-1 flex items-center justify-between text-[11px] text-[#B9C0BC]">
              <span>Độ đậm / Độ mờ (Opacity)</span>
              <span className="font-mono font-semibold text-[#C8925A]">{editingPen.opacity}%</span>
            </div>
            <input
              type="range"
              min={15}
              max={100}
              step={5}
              value={editingPen.opacity}
              onChange={(e) => handlePatchEditing({ opacity: Number(e.target.value) })}
              className="h-1.5 w-full cursor-pointer accent-[#C8925A]"
            />
          </div>

          <div className="flex items-center justify-between border-t border-[#3E4A44] pt-2">
            <button
              type="button"
              onClick={() => {
                resetPenPresets()
                setEditingPenId(null)
              }}
              className="flex items-center gap-1 rounded px-2 py-1 text-[11px] text-[#B9C0BC] hover:bg-[#3E4A44] hover:text-[#F5F3EE]"
            >
              <RotateCcw size={11} /> Khôi phục bộ bút gốc
            </button>
            {editingPen.isCustom && (
              <button
                type="button"
                onClick={() => {
                  deletePenPreset(editingPen.id)
                  setEditingPenId(null)
                }}
                className="flex items-center gap-1 rounded bg-[#B83227]/25 px-2.5 py-1 text-[11px] font-medium text-[#F5F3EE] hover:bg-[#B83227]"
              >
                <Trash2 size={11} /> Xóa bút
              </button>
            )}
          </div>
        </div>
      )}

      {/* Popover "+ Thêm bút" mới (mở xuống dưới) */}
      {addingPen && (
        <div className="mt-2 w-80 rounded-2xl border border-[#3E4A44] bg-[#2D3732] p-3.5 text-xs text-[#F5F3EE] shadow-2xl">
          <div className="mb-2.5 flex items-center justify-between border-b border-[#3E4A44] pb-2">
            <span className="flex items-center gap-1.5 font-semibold text-[#F5F3EE]">
              <Plus size={14} className="text-[#C8925A]" /> Thêm bút mới vào Hộp bút
            </span>
            <button
              type="button"
              onClick={() => setAddingPen(false)}
              className="rounded p-0.5 text-[#B9C0BC] hover:bg-[#3E4A44] hover:text-[#F5F3EE]"
            >
              <X size={14} />
            </button>
          </div>

          <div className="mb-2.5 grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setNewDraft((d) => ({ ...d, kind: 'pen', opacity: 100, strokeWidth: 0.5, name: 'Bút mới' }))}
              className={`rounded-lg py-1 text-[11px] font-medium ${
                newDraft.kind === 'pen' ? 'bg-[#B83227] text-[#F5F3EE]' : 'bg-[#232B27] text-[#B9C0BC]'
              }`}
            >
              Bút viết (Pen)
            </button>
            <button
              type="button"
              onClick={() =>
                setNewDraft((d) => ({ ...d, kind: 'highlighter', opacity: 42, strokeWidth: 3.5, name: 'Dạ quang mới' }))
              }
              className={`rounded-lg py-1 text-[11px] font-medium ${
                newDraft.kind === 'highlighter' ? 'bg-[#B83227] text-[#F5F3EE]' : 'bg-[#232B27] text-[#B9C0BC]'
              }`}
            >
              Bút dạ quang (Highlighter)
            </button>
          </div>

          <input
            value={newDraft.name}
            onChange={(e) => setNewDraft((d) => ({ ...d, name: e.target.value }))}
            placeholder="Tên cây bút (vd: Bút tím nhấn mạnh)..."
            className="mb-2.5 w-full rounded-lg border border-[#3E4A44] bg-[#232B27] px-2.5 py-1.5 text-xs text-[#F5F3EE] outline-none focus:border-[#C8925A]"
          />

          <div className="mb-2.5">
            <div className="mb-1.5 flex items-center justify-between text-[11px] text-[#B9C0BC]">
              <span>Chọn màu mực</span>
              <input
                type="color"
                value={newDraft.color}
                onChange={(e) => setNewDraft((d) => ({ ...d, color: e.target.value }))}
                className="h-5 w-5 cursor-pointer rounded border border-[#3E4A44] bg-transparent p-0"
              />
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {FULL_COLOR_PALETTE.map((c) => (
                <button
                  key={`add-${c.color}`}
                  type="button"
                  title={c.name}
                  onClick={() => setNewDraft((d) => ({ ...d, color: c.color }))}
                  style={{ backgroundColor: c.color }}
                  className={`h-6 w-6 rounded-full border transition ${
                    newDraft.color.toLowerCase() === c.color.toLowerCase()
                      ? 'scale-110 border-[#F5F3EE] ring-2 ring-[#C8925A]'
                      : 'border-[#3E4A44] hover:scale-110'
                  }`}
                />
              ))}
            </div>
          </div>

          <div className="mb-2">
            <div className="mb-1 flex justify-between text-[11px] text-[#B9C0BC]">
              <span>Độ dày nét</span>
              <span className="font-mono text-[#C8925A]">{fmtWidth(newDraft.strokeWidth)}</span>
            </div>
            <input
              type="range"
              min={0.25}
              max={newDraft.kind === 'highlighter' ? 10 : 4}
              step={0.05}
              value={newDraft.strokeWidth}
              onChange={(e) => setNewDraft((d) => ({ ...d, strokeWidth: Number(e.target.value) }))}
              className="h-1.5 w-full cursor-pointer accent-[#C8925A]"
            />
          </div>

          <div className="mb-3">
            <div className="mb-1 flex justify-between text-[11px] text-[#B9C0BC]">
              <span>Độ mờ (Opacity)</span>
              <span className="font-mono text-[#C8925A]">{newDraft.opacity}%</span>
            </div>
            <input
              type="range"
              min={15}
              max={100}
              step={5}
              value={newDraft.opacity}
              onChange={(e) => setNewDraft((d) => ({ ...d, opacity: Number(e.target.value) }))}
              className="h-1.5 w-full cursor-pointer accent-[#C8925A]"
            />
          </div>

          <div className="flex justify-end gap-1.5 border-t border-[#3E4A44] pt-2">
            <button
              type="button"
              onClick={() => setAddingPen(false)}
              className="rounded-md border border-[#3E4A44] px-2.5 py-1 text-xs text-[#B9C0BC] hover:bg-[#3E4A44]"
            >
              Hủy
            </button>
            <button
              type="button"
              onClick={handleCreatePen}
              className="rounded-md bg-[#B83227] px-3 py-1 text-xs font-medium text-[#F5F3EE] hover:bg-[#99261D]"
            >
              Lưu &amp; Dùng ngay
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

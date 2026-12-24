import { useRef, useState, type ReactNode } from 'react'
import { GripHorizontal, X } from 'lucide-react'

interface DraggableModalProps {
  title: ReactNode
  onClose: () => void
  children: ReactNode
  maxWidthClass?: string
}

/**
 * Hộp thoại (Modal) có thể kéo di chuyển tự do bằng thanh tiêu đề,
 * tự co gọn vừa khít ngay cả khi cửa sổ ứng dụng thu nhỏ còn nửa màn hình.
 */
export default function DraggableModal({
  title,
  onClose,
  children,
  maxWidthClass = 'max-w-md',
}: DraggableModalProps) {
  const [pos, setPos] = useState({ x: 0, y: 0 })
  const [dragging, setDragging] = useState(false)
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null)

  const onHeaderDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    if ((e.target as HTMLElement).closest('button')) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    dragRef.current = { startX: e.clientX, startY: e.clientY, origX: pos.x, origY: pos.y }
    setDragging(true)
  }

  const onHeaderMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return
    setPos({
      x: dragRef.current.origX + (e.clientX - dragRef.current.startX),
      y: dragRef.current.origY + (e.clientY - dragRef.current.startY),
    })
  }

  const onHeaderUp = () => {
    dragRef.current = null
    setDragging(false)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3">
      <div
        style={{ transform: `translate(${pos.x}px, ${pos.y}px)` }}
        className={`flex max-h-[86vh] w-full ${maxWidthClass} max-w-[calc(100vw-24px)] flex-col rounded-xl border border-[#3E4A44] bg-[#2D3732] p-4 text-[#F5F3EE] shadow-2xl`}
      >
        <div
          onPointerDown={onHeaderDown}
          onPointerMove={onHeaderMove}
          onPointerUp={onHeaderUp}
          onPointerCancel={onHeaderUp}
          title="Giữ và kéo thanh tiêu đề để di chuyển hộp thoại"
          className={`mb-3 flex select-none items-center justify-between gap-2 border-b border-[#3E4A44] pb-2 ${
            dragging ? 'cursor-grabbing' : 'cursor-grab'
          }`}
        >
          <span className="flex min-w-0 items-center gap-2 text-sm font-semibold text-[#F5F3EE]">
            <GripHorizontal size={14} className="shrink-0 text-[#B9C0BC]/70" />
            <span className="flex min-w-0 items-center gap-2 truncate">{title}</span>
          </span>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 rounded p-1 text-[#B9C0BC] hover:bg-[#3E4A44] hover:text-[#F5F3EE]"
          >
            <X size={16} />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

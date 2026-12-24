import { X } from 'lucide-react'
import { insertImage, inkColor } from '../canvas/boardApi'
import { useAppStore } from '../../store/useAppStore'
import { STICKERS, stickerDataUrl } from './stickers'

const INSERT_SIZE = 160

/** Drawer trượt bên phải; không chặn bảng nên có thể chèn nhiều sticker liên tiếp. */
export default function StickerDrawer() {
  const open = useAppStore((s) => s.widget === 'stickers')
  const closeWidget = useAppStore((s) => s.closeWidget)
  const background = useAppStore((s) => s.background)

  // Ô xem trước dùng màu hợp với nền hiện tại
  const color = background === 'chalkboard' ? '#f5f5f0' : '#1e1e1e'

  return (
    <aside
      className={`fixed bottom-20 right-3 top-14 z-50 flex w-64 flex-col rounded-xl border border-[#3E4A44] bg-[#2D3732]/95 text-[#F5F3EE] shadow-2xl backdrop-blur transition-transform duration-200 ${
        open ? 'translate-x-0' : 'pointer-events-none translate-x-[110%]'
      }`}
    >
      <div className="flex items-center justify-between border-b border-[#3E4A44] px-3 py-2">
        <span className="text-sm font-semibold text-[#F5F3EE]">Nhãn dán hóa học</span>
        <button onClick={closeWidget} className="rounded p-1 text-[#B9C0BC] hover:bg-[#3E4A44] hover:text-[#F5F3EE]" title="Đóng (Esc)">
          <X size={16} />
        </button>
      </div>
      <div className="grid flex-1 grid-cols-3 content-start gap-2 overflow-y-auto p-2">
        {STICKERS.map((s) => (
          <button
            key={s.id}
            title={s.label}
            onClick={() => insertImage(stickerDataUrl(s, inkColor()), 'image/svg+xml', INSERT_SIZE, INSERT_SIZE)}
            className={`flex aspect-square items-center justify-center rounded-lg border border-[#3E4A44] p-1 transition hover:border-[#C8925A] ${
              background === 'chalkboard' ? 'bg-[#232B27]' : 'bg-[#F5F3EE]'
            }`}
          >
            <img src={stickerDataUrl(s, color)} alt={s.label} className="h-full w-full" draggable={false} />
          </button>
        ))}
      </div>
      <p className="border-t border-[#3E4A44] px-3 py-1.5 text-[11px] text-[#B9C0BC]">
        Bấm vào nhãn dán để chèn vào giữa bảng.
      </p>
    </aside>
  )
}

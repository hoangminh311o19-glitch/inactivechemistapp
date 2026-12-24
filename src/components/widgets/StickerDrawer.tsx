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
      className={`fixed bottom-20 right-3 top-14 z-50 flex w-64 flex-col rounded-xl border border-slate-200 bg-white/95 shadow-2xl backdrop-blur transition-transform duration-200 ${
        open ? 'translate-x-0' : 'pointer-events-none translate-x-[110%]'
      }`}
    >
      <div className="flex items-center justify-between border-b border-slate-200 px-3 py-2">
        <span className="text-sm font-semibold text-slate-700">Sticker hóa học</span>
        <button onClick={closeWidget} className="rounded p-1 hover:bg-slate-100" title="Đóng">
          <X size={16} />
        </button>
      </div>
      <div className="grid flex-1 grid-cols-3 content-start gap-2 overflow-y-auto p-2">
        {STICKERS.map((s) => (
          <button
            key={s.id}
            title={s.label}
            onClick={() => insertImage(stickerDataUrl(s, inkColor()), 'image/svg+xml', INSERT_SIZE, INSERT_SIZE)}
            className={`flex aspect-square items-center justify-center rounded-lg border border-slate-200 p-1 hover:border-indigo-500 ${
              background === 'chalkboard' ? 'bg-[#1f2d28]' : 'bg-white'
            }`}
          >
            <img src={stickerDataUrl(s, color)} alt={s.label} className="h-full w-full" draggable={false} />
          </button>
        ))}
      </div>
      <p className="border-t border-slate-200 px-3 py-1.5 text-[11px] text-slate-500">
        Bấm vào sticker để chèn vào giữa bảng.
      </p>
    </aside>
  )
}

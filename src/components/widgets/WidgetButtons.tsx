import { Atom, FlaskConical, Shapes, Sigma, Subscript } from 'lucide-react'
import { useAppStore, type WidgetId } from '../../store/useAppStore'

const ITEMS: { id: WidgetId; icon: typeof Atom; label: string; hint: string }[] = [
  { id: 'periodic', icon: Atom, label: 'Bảng tuần hoàn', hint: 'Bảng tuần hoàn (Ctrl + P)' },
  { id: 'formula', icon: Sigma, label: 'Công thức', hint: 'Chèn công thức KaTeX \\ce{}' },
  { id: 'subscript', icon: Subscript, label: 'Gõ nhanh', hint: 'Gõ nhanh H2SO4 → H₂SO₄' },
  { id: 'labware', icon: FlaskConical, label: 'Dụng cụ', hint: 'Thư viện dụng cụ ReShiki (chỉnh mực nước) & Template ChemDraw (.ctp)' },
  { id: 'stickers', icon: Shapes, label: 'Sticker', hint: 'Sticker dụng cụ hóa học' },
]

/** Cụm nút mở widget, dùng chung cho TopToolbar (light) và FloatingDock (dark). */
export default function WidgetButtons({ variant }: { variant: 'light' | 'dark' }) {
  const widget = useAppStore((s) => s.widget)
  const toggleWidget = useAppStore((s) => s.toggleWidget)

  const base =
    variant === 'dark'
      ? 'text-white hover:bg-white/20'
      : 'text-slate-700 hover:bg-slate-100'
  const active = variant === 'dark' ? 'bg-white/25' : 'bg-indigo-100 text-indigo-700'

  return (
    <div className="flex items-center gap-0.5">
      {ITEMS.map(({ id, icon: Icon, label, hint }) => (
        <button
          key={id}
          onClick={() => toggleWidget(id)}
          title={hint}
          className={`flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm transition ${base} ${
            widget === id ? active : ''
          }`}
        >
          <Icon size={18} />
          {variant === 'light' && <span className="hidden xl:inline">{label}</span>}
        </button>
      ))}
    </div>
  )
}

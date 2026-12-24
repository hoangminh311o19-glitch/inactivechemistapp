import { Atom, FlaskConical, Shapes, Sigma, Subscript } from 'lucide-react'
import { useAppStore, type WidgetId } from '../../store/useAppStore'

const ITEMS: { id: WidgetId; icon: typeof Atom; label: string; hint: string }[] = [
  { id: 'periodic', icon: Atom, label: 'Bảng tuần hoàn', hint: 'Bảng tuần hoàn nguyên tố (Ctrl + P)' },
  { id: 'formula', icon: Sigma, label: 'Công thức', hint: 'Chèn công thức hóa học KaTeX \\ce{}' },
  { id: 'subscript', icon: Subscript, label: 'Gõ nhanh', hint: 'Gõ nhanh chỉ số H2SO4 → H₂SO₄' },
  { id: 'labware', icon: FlaskConical, label: 'Dụng cụ', hint: 'Thư viện dụng cụ ReShiki (chỉnh mực nước) & Mẫu ChemDraw (.ctp)' },
  { id: 'stickers', icon: Shapes, label: 'Nhãn dán', hint: 'Nhãn dán dụng cụ hóa học' },
]

/** Cụm nút mở widget theo theme Inactive Chemist Chalkboard Lab. */
export default function WidgetButtons({ variant }: { variant: 'light' | 'dark' }) {
  const widget = useAppStore((s) => s.widget)
  const toggleWidget = useAppStore((s) => s.toggleWidget)

  const base = 'text-[#F5F3EE] hover:bg-[#3E4A44]'
  const active = 'bg-[#B83227] text-[#F5F3EE] hover:bg-[#99261D]'

  return (
    <div className="flex shrink-0 items-center gap-0.5">
      {ITEMS.map(({ id, icon: Icon, label, hint }) => (
        <button
          key={id}
          onClick={() => toggleWidget(id)}
          title={hint}
          className={`flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2 text-[11px] font-medium transition ${
            widget === id ? active : base
          }`}
        >
          <Icon size={15} className="shrink-0" />
          {variant === 'dark' && <span className="hidden lg:inline">{label}</span>}
        </button>
      ))}
    </div>
  )
}

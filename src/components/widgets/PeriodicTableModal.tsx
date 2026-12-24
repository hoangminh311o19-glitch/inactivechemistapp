import { useMemo, useState } from 'react'
import { Check, Clipboard, PenLine, Search, X } from 'lucide-react'
import {
  CATEGORY_STYLE,
  ELEMENTS,
  elementLabel,
  roundedMass,
  type Element,
} from '../../data/elements'
import { insertText } from '../canvas/boardApi'
import { useAppStore } from '../../store/useAppStore'

/** 4s2 -> 4s<sup>2</sup> */
const Config = ({ text }: { text: string }) => (
  <>
    {text.split(' ').map((part, i) => {
      const m = part.match(/^(\d[spdf])(\d+)$/)
      return (
        <span key={i} className="mr-1.5 inline-block">
          {m ? (
            <>
              {m[1]}
              <sup>{m[2]}</sup>
            </>
          ) : (
            part
          )}
        </span>
      )
    })}
  </>
)

export default function PeriodicTableModal() {
  const closeWidget = useAppStore((s) => s.closeWidget)
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<Element>(ELEMENTS[25]) // Fe
  const [copied, setCopied] = useState(false)

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return null
    return new Set(
      ELEMENTS.filter(
        (e) =>
          e.symbol.toLowerCase() === q ||
          String(e.z) === q ||
          e.symbol.toLowerCase().startsWith(q) ||
          e.name.toLowerCase().includes(q) ||
          e.nameVi.toLowerCase().includes(q),
      ).map((e) => e.z),
    )
  }, [query])

  const onSearchKey = (ev: React.KeyboardEvent) => {
    if (ev.key !== 'Enter' || !matches) return
    const first = ELEMENTS.find((e) => matches.has(e.z))
    if (first) setSelected(first)
  }

  const copy = async () => {
    await navigator.clipboard.writeText(elementLabel(selected))
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  const insert = () => {
    if (insertText(elementLabel(selected))) closeWidget()
  }

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4"
      onMouseDown={(e) => e.target === e.currentTarget && closeWidget()}
    >
      <div className="flex max-h-full w-full max-w-[1180px] flex-col rounded-xl bg-white p-4 text-slate-900 shadow-2xl">
        <div className="mb-3 flex items-center gap-3">
          <h2 className="text-lg font-semibold text-slate-800">Bảng tuần hoàn</h2>
          <div className="relative">
            <Search size={16} className="absolute left-2.5 top-2.5 text-slate-400" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={onSearchKey}
              placeholder="Ký hiệu, số hiệu hoặc tên IUPAC (vd: Fe, 26, Iron)"
              className="w-80 rounded-md border border-slate-300 bg-white py-2 pl-8 pr-3 text-sm text-slate-900 placeholder:text-slate-400 outline-none focus:border-indigo-500"
            />
          </div>
          <span className="text-xs text-slate-400">Ctrl + P để đóng/mở</span>
          <button
            onClick={closeWidget}
            className="ml-auto rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            title="Đóng (Esc)"
          >
            <X size={20} />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-auto">
          <div
            className="grid gap-1"
            style={{ gridTemplateColumns: 'repeat(18, minmax(40px, 1fr))', gridTemplateRows: 'repeat(10, auto)' }}
          >
            {/* Chi tiết nguyên tố nằm ở khoảng trống phía trên bảng */}
            <div
              className="rounded-lg border border-slate-200 bg-slate-50 p-3"
              style={{ gridColumn: '3 / 13', gridRow: '1 / 4' }}
            >
              <div className="flex gap-4">
                <div
                  className={`flex h-24 w-24 shrink-0 flex-col items-center justify-center rounded-lg ${CATEGORY_STYLE[selected.category].cls}`}
                >
                  <span className="text-xs">{selected.z}</span>
                  <span className="text-4xl font-bold leading-none">{selected.symbol}</span>
                  <span className="text-xs">{roundedMass(selected)}</span>
                </div>
                <div className="min-w-0 flex-1 text-sm text-slate-700">
                  <div className="text-lg font-semibold">
                    {selected.name}{' '}
                    {selected.nameVi && selected.nameVi.toLowerCase() !== selected.name.toLowerCase() && (
                      <span className="font-normal text-slate-500">({selected.nameVi})</span>
                    )}
                  </div>
                  <div>{CATEGORY_STYLE[selected.category].label}</div>
                  <div>
                    M = {selected.mass} · Độ âm điện: {selected.en ?? 'chưa xác định'}
                  </div>
                  <div className="mt-0.5">
                    Cấu hình e: <Config text={selected.config} />
                  </div>
                  <div className="mt-2 flex gap-2">
                    <button
                      onClick={copy}
                      className="flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 hover:bg-slate-100"
                    >
                      {copied ? <Check size={15} className="text-emerald-600" /> : <Clipboard size={15} />}
                      Sao chép ({elementLabel(selected)})
                    </button>
                    <button
                      onClick={insert}
                      className="flex items-center gap-1.5 rounded-md bg-indigo-600 px-3 py-1.5 text-white hover:bg-indigo-700"
                    >
                      <PenLine size={15} /> Chèn lên bảng
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {ELEMENTS.map((e) => {
              const dim = matches && !matches.has(e.z)
              return (
                <button
                  key={e.z}
                  onClick={() => setSelected(e)}
                  title={`${e.name}${e.nameVi && e.nameVi.toLowerCase() !== e.name.toLowerCase() ? ` (${e.nameVi})` : ''}`}
                  style={{ gridRow: e.row, gridColumn: e.col }}
                  className={`flex aspect-square flex-col items-center justify-center rounded text-center leading-none transition ${
                    CATEGORY_STYLE[e.category].cls
                  } ${dim ? 'opacity-20' : ''} ${selected.z === e.z ? 'ring-2 ring-indigo-600' : 'hover:brightness-95'}`}
                >
                  <span className="text-[9px]">{e.z}</span>
                  <span className="text-sm font-bold">{e.symbol}</span>
                </button>
              )
            })}
          </div>
        </div>

        <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-600">
          {Object.values(CATEGORY_STYLE).map((c) => (
            <span key={c.label} className="flex items-center gap-1">
              <span className={`inline-block h-3 w-3 rounded-sm ${c.cls}`} />
              {c.label}
            </span>
          ))}
        </div>
      </div>
    </div>
  )
}

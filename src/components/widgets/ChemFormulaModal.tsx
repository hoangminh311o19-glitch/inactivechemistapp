import { useEffect, useMemo, useRef, useState } from 'react'
import { BookOpen, Check, Clipboard, GripHorizontal, PenLine, Type, X } from 'lucide-react'
import { insertImage, insertText, inkColor } from '../canvas/boardApi'
import { useAppStore } from '../../store/useAppStore'
import { toUnicodeFormula } from './chemText'
import { ensureKatexStyle, renderFormulaImage, renderHtml } from './katexImage'

type Tab = 'editor' | 'guide'

interface GuideItem {
  label: string
  code: string
}

interface GuideGroup {
  title: string
  items: GuideItem[]
}

const BUILTIN_ARROWS: { label: string; insert: string; title: string }[] = [
  { label: '→', insert: ' -> ', title: 'Mũi tên phản ứng 1 chiều' },
  { label: '⇌', insert: ' <=> ', title: 'Mũi tên thuận nghịch' },
  { label: '→ t°', insert: ' ->[t°] ', title: 'Đun nóng (t°)' },
  { label: '→ xt, t°', insert: ' ->[xt, t°] ', title: 'Xúc tác, nhiệt độ' },
  { label: '→ as', insert: ' ->[as] ', title: 'Ánh sáng (as)' },
  { label: '→ đpnc', insert: ' ->[đpnc] ', title: 'Điện phân nóng chảy' },
  { label: '→ đpdd', insert: ' ->[đpdd] ', title: 'Điện phân dung dịch' },
  { label: '↔', insert: ' <-> ', title: 'Mũi tên cộng hưởng' },
  { label: '↑', insert: ' ^', title: 'Chất khí bay hơi (↑)' },
  { label: '↓', insert: ' v', title: 'Chất kết tủa (↓)' },
  { label: '⁺', insert: '^+', title: 'Điện tích dương (+)' },
  { label: '⁻', insert: '^-', title: 'Điện tích âm (−)' },
  { label: '²⁺', insert: '^2+', title: 'Ion 2+' },
  { label: '²⁻', insert: '^2-', title: 'Ion 2−' },
  { label: 'ΔrH°', insert: '\\Delta_{\\text{r}} H^\\circ_{298}', title: 'Biến thiên enthalpy chuẩn' },
]

const KATEX_GUIDE: GuideGroup[] = [
  {
    title: '1. Công thức, Ion, Phức chất & Đồng vị (Tự nhận diện — không cần gõ \\ce)',
    items: [
      { label: 'Công thức thường & ngoặc', code: 'Al2(SO4)3' },
      { label: 'Muối ngậm nước (dấu chấm)', code: 'CuSO4.5H2O' },
      { label: 'Ion & kết tủa', code: 'Fe^2+ + 2OH- -> Fe(OH)2 v' },
      { label: 'Phức chất bát diện', code: '[Cu(H2O)6]^2+' },
      { label: 'Ký hiệu đồng vị (Z, A)', code: '^{235}_{92}U + ^1_0n' },
      { label: 'Số oxi hóa trên đầu', code: '\\ce{\\overset{+2}{Fe} -> \\overset{+3}{Fe} + e-}' },
    ],
  },
  {
    title: '2. Mũi tên phản ứng, Điều kiện & Trạng thái',
    items: [
      { label: 'Một chiều + điều kiện trên', code: 'CaCO3 ->[t°] CaO + CO2 ^' },
      { label: 'Điều kiện trên & dưới', code: '\\ce{C2H5OH ->[H2SO4\\text{ đặc}][170°C] C2H4 ^ + H2O}' },
      { label: 'Phản ứng thuận nghịch', code: 'N2(g) + 3H2(g) <=>[xt, t°, p] 2NH3(g)' },
      { label: 'Trạng thái (s), (l), (g), (aq)', code: '2Na(s) + 2H2O(l) -> 2NaOH(aq) + H2(g)' },
      { label: 'Liên kết đơn (-), đôi (=), ba (#)', code: 'CH3-CH=CH-CH3, HC#CH' },
    ],
  },
  {
    title: '3. Nhiệt động học, Cân bằng, Động học & Điện hóa',
    items: [
      { label: 'Biến thiên enthalpy chuẩn', code: '\\Delta_{\\text{r}} H^\\circ_{298} = -634{,}9\\text{ kJ}' },
      { label: 'Hằng số cân bằng KC', code: 'K_C = \\frac{[\\text{C}]^c [\\text{D}]^d}{[\\text{A}]^a [\\text{B}]^b}' },
      { label: 'Phương trình Arrhenius', code: '\\ln\\frac{k_2}{k_1} = \\frac{E_a}{R}\\left(\\frac{1}{T_1} - \\frac{1}{T_2}\\right)' },
      { label: 'Thế điện cực & suất điện động', code: 'E^\\circ_{\\text{pin}} = E^\\circ_{\\text{cathode}} - E^\\circ_{\\text{anode}}' },
      { label: 'Tính pH & định luật Faraday', code: '\\text{pH} = -\\lg[\\text{H}^+], \\quad n_e = \\frac{I \\cdot t}{F}' },
    ],
  },
  {
    title: '4. Ký hiệu Toán & Chữ cái Hy Lạp thường dùng',
    items: [
      { label: 'Chữ cái Hy Lạp', code: '\\alpha, \\beta, \\gamma, \\pi, \\Delta, \\eta, \\mu, \\lambda' },
      { label: 'Phép toán & so sánh', code: 'a \\cdot b \\times 10^{-3} \\approx \\sqrt{x} \\le y \\ge z' },
      { label: 'Viết chữ tiếng Việt không nghiêng', code: '\\text{Hiệu suất } H = \\frac{m_{\\text{tt}}}{m_{\\text{lt}}} \\times 100\\%' },
    ],
  },
]

export default function ChemFormulaModal() {
  const closeWidget = useAppStore((s) => s.closeWidget)
  const [tab, setTab] = useState<Tab>('editor')
  const [input, setInput] = useState('Fe + 2HCl -> FeCl2 + H2 ^')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)

  // Cho phép kéo di chuyển hộp thoại tự do (double-click thanh tiêu đề để đưa về giữa)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const [dragging, setDragging] = useState(false)
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  useEffect(ensureKatexStyle, [])

  const html = useMemo(() => renderHtml(input), [input])
  const unicode = useMemo(() => toUnicodeFormula(input.replace(/^\\ce\{([\s\S]*)\}$/, '$1')), [input])

  const insertSnippet = (snippet: string) => {
    const el = textareaRef.current
    if (!el) {
      setInput((prev) => prev + snippet)
      return
    }
    const start = el.selectionStart ?? input.length
    const end = el.selectionEnd ?? input.length
    const next = input.slice(0, start) + snippet + input.slice(end)
    setInput(next)
    requestAnimationFrame(() => {
      el.focus()
      const pos = start + snippet.length
      el.setSelectionRange(pos, pos)
    })
  }

  const insertKatex = async () => {
    if (!input.trim()) return
    setBusy(true)
    setError('')
    try {
      const img = await renderFormulaImage(input, inkColor())
      if (insertImage(img.dataURL, img.mimeType, img.width, img.height)) closeWidget()
    } catch (e) {
      setError(`Không chèn được công thức: ${(e as Error).message}`)
    } finally {
      setBusy(false)
    }
  }

  const insertUnicodeText = () => {
    if (unicode && insertText(unicode)) closeWidget()
  }

  const copyUnicode = async () => {
    await navigator.clipboard.writeText(unicode)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  const useGuideSample = (code: string) => {
    setInput(code)
    setTab('editor')
    requestAnimationFrame(() => textareaRef.current?.focus())
  }

  const tabCls = (t: Tab) =>
    `flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
      tab === t ? 'bg-[#B83227] text-white' : 'text-slate-600 hover:bg-slate-100'
    }`

  return (
    <div className="pointer-events-none fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div
        style={{ transform: `translate(${Math.round(offset.x)}px, ${Math.round(offset.y)}px)` }}
        className="pointer-events-auto flex max-h-[86vh] w-full max-w-2xl flex-col rounded-xl border border-slate-300 bg-white text-slate-900 shadow-2xl"
      >
        {/* Thanh tiêu đề kéo di chuyển được */}
        <div
          onPointerDown={(e) => {
            if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return
            e.preventDefault()
            e.currentTarget.setPointerCapture(e.pointerId)
            dragRef.current = { startX: e.clientX, startY: e.clientY, origX: offset.x, origY: offset.y }
            setDragging(true)
          }}
          onPointerMove={(e) => {
            if (!dragRef.current) return
            const maxX = Math.max(200, window.innerWidth / 2 - 120)
            const maxY = Math.max(120, window.innerHeight / 2 - 80)
            const nx = Math.max(-maxX, Math.min(maxX, dragRef.current.origX + (e.clientX - dragRef.current.startX)))
            const ny = Math.max(-maxY, Math.min(maxY, dragRef.current.origY + (e.clientY - dragRef.current.startY)))
            setOffset({ x: nx, y: ny })
          }}
          onPointerUp={() => {
            dragRef.current = null
            setDragging(false)
          }}
          onPointerCancel={() => {
            dragRef.current = null
            setDragging(false)
          }}
          onDoubleClick={() => setOffset({ x: 0, y: 0 })}
          title="Giữ và kéo để di chuyển hộp thoại · Nhấp đúp để đưa về giữa"
          className={`flex select-none flex-wrap items-center gap-2 rounded-t-xl border-b border-slate-200 bg-slate-50 px-4 py-2.5 ${
            dragging ? 'cursor-grabbing' : 'cursor-grab'
          }`}
        >
          <GripHorizontal size={16} className="shrink-0 text-slate-400" />
          <h2 className="mr-1 text-sm font-semibold text-slate-800">Công thức &amp; Phương trình Hóa học</h2>
          <button className={tabCls('editor')} onClick={() => setTab('editor')}>
            Soạn công thức
          </button>
          <button className={tabCls('guide')} onClick={() => setTab('guide')}>
            <BookOpen size={13} /> Hướng dẫn KaTeX
          </button>
          <button
            onClick={closeWidget}
            className="ml-auto rounded p-1 text-slate-500 hover:bg-slate-200 hover:text-slate-900"
            title="Đóng (Esc)"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col p-4">
          {tab === 'editor' ? (
            <>
              {/* Thanh mũi tên & ký hiệu built-in bấm 1 chạm */}
              <div className="mb-2 flex flex-wrap items-center gap-1">
                {BUILTIN_ARROWS.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    title={item.title}
                    onClick={() => insertSnippet(item.insert)}
                    className="rounded border border-slate-300 bg-slate-50 px-2 py-0.5 font-serif text-xs font-medium text-slate-800 transition hover:border-[#B83227] hover:bg-red-50 hover:text-[#B83227]"
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <textarea
                ref={textareaRef}
                autoFocus
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                    e.preventDefault()
                    void insertKatex()
                  }
                }}
                rows={2}
                spellCheck={false}
                className="w-full resize-none rounded-md border border-slate-300 bg-white p-2 font-mono text-sm text-slate-900 placeholder:text-slate-400 outline-none focus:border-[#B83227]"
                placeholder="Gõ thẳng công thức: H2SO4, Fe + 2HCl -> FeCl2 + H2 ^, hoặc LaTeX \frac{n}{V}..."
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Tự nhận diện công thức hóa học (không cần gõ <code>\ce</code>). Nhấn <strong>Ctrl + Enter</strong> để
                chèn nhanh lên bảng.
              </p>

              <div className="mt-3 flex min-h-24 items-center justify-center overflow-x-auto rounded-md border border-dashed border-slate-300 bg-white p-3 text-3xl text-slate-900">
                <div dangerouslySetInnerHTML={{ __html: html }} />
              </div>

              {error && <p className="mt-2 text-xs text-red-600">{error}</p>}

              <div className="mt-3.5 flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={copyUnicode}
                  disabled={!unicode}
                  title="Sao chép dạng văn bản Unicode (vd: H₂SO₄)"
                  className="mr-auto flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                >
                  {copied ? <Check size={14} className="text-emerald-600" /> : <Clipboard size={14} />}
                  Sao chép chữ ({unicode.slice(0, 14)}{unicode.length > 14 ? '…' : ''})
                </button>
                <button
                  type="button"
                  onClick={insertUnicodeText}
                  disabled={!unicode}
                  title="Chèn trực tiếp dạng chữ văn bản (sửa được chữ trên Excalidraw)"
                  className="flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100 disabled:opacity-50"
                >
                  <Type size={14} /> Chèn dạng chữ
                </button>
                <button
                  type="button"
                  onClick={() => void insertKatex()}
                  disabled={busy || !input.trim()}
                  className="flex items-center gap-1.5 rounded-md bg-[#B83227] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#99261D] disabled:opacity-50"
                >
                  <PenLine size={14} /> {busy ? 'Đang chèn...' : 'Chèn công thức lên bảng'}
                </button>
              </div>
            </>
          ) : (
            <div className="flex-1 space-y-3 overflow-y-auto pr-1">
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                Bấm vào bất kỳ mẫu nào bên dưới để nạp thẳng vào ô soạn công thức và chỉnh sửa theo ý muốn.
              </div>
              {KATEX_GUIDE.map((group) => (
                <div key={group.title} className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
                  <div className="mb-2 text-xs font-semibold text-slate-800">{group.title}</div>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {group.items.map((item) => (
                      <button
                        key={item.code}
                        type="button"
                        onClick={() => useGuideSample(item.code)}
                        className="flex flex-col items-start rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-left transition hover:border-[#B83227] hover:bg-red-50/40"
                      >
                        <span className="text-[11px] font-medium text-slate-700">{item.label}</span>
                        <code className="mt-0.5 break-all font-mono text-[11px] text-[#B83227]">{item.code}</code>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

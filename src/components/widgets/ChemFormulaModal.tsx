import { useEffect, useMemo, useState } from 'react'
import { BookOpen, Check, Clipboard, PenLine, X } from 'lucide-react'
import { insertImage, insertText, inkColor } from '../canvas/boardApi'
import { useAppStore } from '../../store/useAppStore'
import { toUnicodeFormula } from './chemText'
import { ensureKatexStyle, renderFormulaImage, renderHtml } from './katexImage'

type Tab = 'katex' | 'unicode' | 'guide'

interface GuideItem {
  label: string
  code: string
}

interface GuideGroup {
  title: string
  items: GuideItem[]
}

const KATEX_GUIDE: GuideGroup[] = [
  {
    title: '1. Công thức, Ion, Phức chất & Đồng vị (\\ce{...})',
    items: [
      { label: 'Công thức thường & ngoặc', code: '\\ce{Al2(SO4)3}' },
      { label: 'Muối ngậm nước (dấu chấm)', code: '\\ce{CuSO4.5H2O}' },
      { label: 'Ion & điện tích', code: '\\ce{Fe^2+ + 2OH- -> Fe(OH)2 v}' },
      { label: 'Phức chất bát diện', code: '\\ce{[Cu(H2O)6]^2+}' },
      { label: 'Ký hiệu đồng vị (Z, A)', code: '\\ce{^{235}_{92}U + ^1_0n}' },
      { label: 'Số oxi hóa trên đầu', code: '\\ce{\\overset{+2}{Fe} -> \\overset{+3}{Fe} + e-}' },
    ],
  },
  {
    title: '2. Mũi tên phản ứng, Điều kiện & Trạng thái',
    items: [
      { label: 'Một chiều + điều kiện trên', code: '\\ce{CaCO3 ->[t°] CaO + CO2 ^}' },
      { label: 'Điều kiện trên & dưới', code: '\\ce{C2H5OH ->[H2SO4\\text{ đặc}][170°C] C2H4 ^ + H2O}' },
      { label: 'Phản ứng thuận nghịch', code: '\\ce{N2(g) + 3H2(g) <=>[xt, t°, p] 2NH3(g)}' },
      { label: 'Trạng thái (s), (l), (g), (aq)', code: '\\ce{2Na(s) + 2H2O(l) -> 2NaOH(aq) + H2(g)}' },
      { label: 'Liên kết đơn (-), đôi (=), ba (#)', code: '\\ce{CH3-CH=CH-CH3, HC#CH}' },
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

export default function ChemFormulaModal({ initialTab }: { initialTab: Tab }) {
  const closeWidget = useAppStore((s) => s.closeWidget)
  const [tab, setTab] = useState<Tab>(initialTab)
  const [tex, setTex] = useState('\\ce{Fe + 2HCl -> FeCl2 + H2}')
  const [raw, setRaw] = useState('Al2(SO4)3 + 6NaOH -> 2Al(OH)3 + 3Na2SO4')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)

  useEffect(ensureKatexStyle, [])
  useEffect(() => setTab(initialTab), [initialTab])

  const html = useMemo(() => renderHtml(tex), [tex])
  const unicode = useMemo(() => toUnicodeFormula(raw), [raw])

  const insertKatex = async () => {
    setBusy(true)
    setError('')
    try {
      const img = await renderFormulaImage(tex, inkColor())
      if (insertImage(img.dataURL, img.mimeType, img.width, img.height)) closeWidget()
    } catch (e) {
      setError(`Không chèn được công thức: ${(e as Error).message}`)
    } finally {
      setBusy(false)
    }
  }

  const insertUnicode = () => {
    if (unicode && insertText(unicode)) closeWidget()
  }

  const copyUnicode = async () => {
    await navigator.clipboard.writeText(unicode)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  const useGuideSample = (code: string) => {
    setTex(code)
    setTab('katex')
  }

  const tabCls = (t: Tab) =>
    `flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition ${
      tab === t ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-100'
    }`

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4"
      onMouseDown={(e) => e.target === e.currentTarget && closeWidget()}
    >
      <div className="flex max-h-[88vh] w-full max-w-3xl flex-col rounded-xl bg-white p-5 text-slate-900 shadow-2xl">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <h2 className="mr-2 text-lg font-semibold text-slate-800">Công thức hóa học</h2>
          <button className={tabCls('katex')} onClick={() => setTab('katex')}>
            KaTeX \ce
          </button>
          <button className={tabCls('unicode')} onClick={() => setTab('unicode')}>
            Gõ nhanh (H₂SO₄)
          </button>
          <button className={tabCls('guide')} onClick={() => setTab('guide')}>
            <BookOpen size={15} /> Hướng dẫn KaTeX
          </button>
          <button
            onClick={closeWidget}
            className="ml-auto rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            title="Đóng (Esc)"
          >
            <X size={20} />
          </button>
        </div>

        {tab === 'katex' ? (
          <>
            <textarea
              autoFocus
              value={tex}
              onChange={(e) => setTex(e.target.value)}
              rows={2}
              spellCheck={false}
              className="w-full resize-none rounded-md border border-slate-300 bg-white p-2 font-mono text-sm text-slate-900 placeholder:text-slate-400 outline-none focus:border-indigo-500"
              placeholder="\ce{Fe + 2HCl -> FeCl2 + H2}"
            />
            <p className="mt-1 text-xs text-slate-500">
              Gõ <code>\ce{'{...}'}</code> cho phương trình hóa học hoặc gõ trực tiếp công thức Toán–Hóa KaTeX (vd:{' '}
              <code>\Delta_r H^\circ</code>, <code>\frac{'{a}{b}'}</code>). Bấm tab{' '}
              <button
                type="button"
                onClick={() => setTab('guide')}
                className="font-medium text-indigo-600 hover:underline"
              >
                Hướng dẫn KaTeX
              </button>{' '}
              để xem bảng mẫu &amp; bấm chọn nhanh.
            </p>
            <div className="mt-3 flex min-h-24 items-center justify-center overflow-x-auto rounded-md border border-dashed border-slate-300 bg-white p-3 text-3xl text-slate-900">
              <div dangerouslySetInnerHTML={{ __html: html }} />
            </div>
            {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
            <div className="mt-4 flex justify-end">
              <button
                onClick={insertKatex}
                disabled={busy || !tex.trim()}
                className="flex items-center gap-1.5 rounded-md bg-indigo-600 px-4 py-2 text-sm text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                <PenLine size={16} /> {busy ? 'Đang chèn...' : 'Chèn lên bảng'}
              </button>
            </div>
          </>
        ) : tab === 'unicode' ? (
          <>
            <input
              autoFocus
              value={raw}
              onChange={(e) => setRaw(e.target.value)}
              spellCheck={false}
              className="w-full rounded-md border border-slate-300 bg-white p-2 font-mono text-sm text-slate-900 placeholder:text-slate-400 outline-none focus:border-indigo-500"
              placeholder="H2SO4, Al2(SO4)3, Ca(OH)2"
            />
            <p className="mt-1 text-xs text-slate-500">
              Số sau chữ cái/dấu ngoặc đóng thành chỉ số dưới. Điện tích: <code>SO4^2-</code> → SO₄²⁻. Mũi tên:{' '}
              <code>-&gt;</code> → →, <code>&lt;=&gt;</code> → ⇌.
            </p>
            <div
              className="mt-3 min-h-16 rounded-md border border-dashed border-slate-300 bg-white p-3 text-2xl text-slate-900"
              style={{ fontFamily: '"Times New Roman", Times, serif' }}
            >
              {unicode || <span className="text-base text-slate-400">Kết quả hiện ở đây</span>}
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                onClick={copyUnicode}
                disabled={!unicode}
                className="flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-4 py-2 text-sm text-slate-800 hover:bg-slate-100 disabled:opacity-50"
              >
                {copied ? <Check size={16} className="text-emerald-600" /> : <Clipboard size={16} />} Sao chép
              </button>
              <button
                onClick={insertUnicode}
                disabled={!unicode}
                className="flex items-center gap-1.5 rounded-md bg-indigo-600 px-4 py-2 text-sm text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                <PenLine size={16} /> Chèn lên bảng
              </button>
            </div>
          </>
        ) : (
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1">
            <p className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs text-indigo-900">
              <strong>Mẹo dùng nhanh:</strong> Bấm vào <strong>bất kỳ dòng mẫu nào</strong> bên dưới để tự động điền
              sẵn vào ô nhập <strong>KaTeX \ce</strong> và chỉnh sửa ngay.
            </p>
            {KATEX_GUIDE.map((group) => (
              <div key={group.title} className="space-y-1.5">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600">{group.title}</h3>
                <div className="divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200">
                  {group.items.map((item) => (
                    <button
                      key={item.code}
                      type="button"
                      onClick={() => useGuideSample(item.code)}
                      title="Bấm để chèn mẫu này vào ô nhập KaTeX"
                      className="grid w-full grid-cols-[170px_1fr_auto] items-center gap-3 bg-white px-3 py-2 text-left transition hover:bg-indigo-50/70"
                    >
                      <span className="text-xs font-medium text-slate-700">{item.label}</span>
                      <code className="truncate rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-800">
                        {item.code}
                      </code>
                      <span
                        className="text-base text-slate-900"
                        dangerouslySetInnerHTML={{ __html: renderHtml(item.code) }}
                      />
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

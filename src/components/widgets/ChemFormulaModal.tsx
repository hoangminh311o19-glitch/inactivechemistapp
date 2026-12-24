import { useEffect, useMemo, useState } from 'react'
import { Check, Clipboard, PenLine, X } from 'lucide-react'
import { insertImage, insertText, inkColor } from '../canvas/boardApi'
import { useAppStore } from '../../store/useAppStore'
import { toUnicodeFormula } from './chemText'
import { ensureKatexStyle, renderFormulaImage, renderHtml } from './katexImage'

type Tab = 'katex' | 'unicode'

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

  const tabCls = (t: Tab) =>
    `rounded-md px-3 py-1.5 text-sm ${tab === t ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4"
      onMouseDown={(e) => e.target === e.currentTarget && closeWidget()}
    >
      <div className="w-full max-w-2xl rounded-xl bg-white p-5 text-slate-900 shadow-2xl">
        <div className="mb-3 flex items-center gap-2">
          <h2 className="mr-3 text-lg font-semibold text-slate-800">Công thức hóa học</h2>
          <button className={tabCls('katex')} onClick={() => setTab('katex')}>
            KaTeX \ce
          </button>
          <button className={tabCls('unicode')} onClick={() => setTab('unicode')}>
            Gõ nhanh (H₂SO₄)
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
              Gõ <code>\ce{'{...}'}</code> (hoặc chỉ gõ phương trình, app tự bọc <code>\ce</code>). Ví dụ:{' '}
              <code>\ce{'{SO4^2-}'}</code>, <code>\ce{'{A <=> B}'}</code>, <code>\ce{'{CaCO3 ->[t°] CaO + CO2 ^}'}</code>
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
        ) : (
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
        )}
      </div>
    </div>
  )
}

import { useEffect, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Check,
  Copy,
  ExternalLink,
  FileDown,
  FileText,
  FileUp,
  Image as ImageIcon,
  KeyRound,
  ListChecks,
  Loader2,
  Pencil,
  Plus,
  ScanText,
  Settings,
  Trash2,
  X,
} from 'lucide-react'
import { useAppStore } from '../../store/useAppStore'
import type { ExtractedAnswers } from '../widgets/wordClipboard'
import { renderPageToPngDataUrl } from './exportPagePng'

export default function Sidebar() {
  const notebooks = useAppStore((s) => s.notebooks)
  const activeNotebookId = useAppStore((s) => s.activeNotebookId)
  const pages = useAppStore((s) => s.pages)
  const currentPageId = useAppStore((s) => s.currentPageId)
  const geminiApiKey = useAppStore((s) => s.geminiApiKey)
  const geminiModel = useAppStore((s) => s.geminiModel)
  const createNotebook = useAppStore((s) => s.createNotebook)
  const selectNotebook = useAppStore((s) => s.selectNotebook)
  const renameNotebook = useAppStore((s) => s.renameNotebook)
  const deleteNotebook = useAppStore((s) => s.deleteNotebook)
  const selectPage = useAppStore((s) => s.selectPage)
  const addPage = useAppStore((s) => s.addPage)
  const renamePage = useAppStore((s) => s.renamePage)
  const deletePage = useAppStore((s) => s.deletePage)
  const addImportedPages = useAppStore((s) => s.addImportedPages)
  const setGeminiApiKey = useAppStore((s) => s.setGeminiApiKey)
  const setGeminiModel = useAppStore((s) => s.setGeminiModel)

  const activeNotebook = notebooks.find((nb) => nb.id === activeNotebookId) ?? notebooks[0]
  const [editingNotebook, setEditingNotebook] = useState(false)
  const [notebookDraft, setNotebookDraft] = useState('')
  const [confirmDeleteNb, setConfirmDeleteNb] = useState(false)
  const [editingPageId, setEditingPageId] = useState<string | null>(null)
  const [pageDraft, setPageDraft] = useState('')

  const [busy, setBusy] = useState<'pdf' | 'ocr' | 'ans' | 'export-ans' | 'export-pdf' | null>(null)
  const [statusMsg, setStatusMsg] = useState<{ kind: 'ok' | 'err'; text: string; filePath?: string; openLabel?: string } | null>(null)
  const [answerPrompt, setAnswerPrompt] = useState<{
    answers: ExtractedAnswers
    fileName: string
    showDetails: boolean
  } | null>(null)
  const [answersCopied, setAnswersCopied] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const [backendInfo, setBackendInfo] = useState<{ ok: boolean; python: string; missing: string[] } | null>(null)

  // Modal tùy chọn Import PDF (thêm khoảng trắng + bóc đáp án hay không)
  const [importPdfDialog, setImportPdfDialog] = useState<{
    filePath: string
    fileName: string
    addQuestionGaps: boolean
    questionGapPx: number
    extractAnswers: boolean
  } | null>(null)

  // Modal sắp xếp nhiều ảnh trước khi OCR sang 1 file Word (.docx)
  const [ocrQueue, setOcrQueue] = useState<
    { filePath: string; fileName: string; isPdf: boolean; thumbnailDataURL?: string }[] | null
  >(null)
  const [ocrProgress, setOcrProgress] = useState<{ current: number; total: number; label?: string } | null>(null)

  useEffect(() => {
    if (!window.desktop?.onOcrProgress) return
    return window.desktop.onOcrProgress((data) => {
      setOcrProgress(data)
    })
  }, [])
  const [exportPdfDialog, setExportPdfDialog] = useState<{
    scope: 'current' | 'all' | 'custom'
    selectedIds: string[]
    fileName: string
    pageMode: 'fit' | 'a4'
  } | null>(null)

  const handleCheckBackend = async () => {
    if (!window.desktop?.checkBackend) {
      setBackendInfo({ ok: false, python: 'N/A', missing: ['Cần chạy trong Electron Desktop'] })
      return
    }
    try {
      const res = await window.desktop.checkBackend()
      setBackendInfo({ ok: res.ok, python: res.python, missing: res.missing })
    } catch (err) {
      setBackendInfo({ ok: false, python: 'Lỗi', missing: [err instanceof Error ? err.message : String(err)] })
    }
  }

  const handleImportPdf = async () => {
    if (!window.desktop?.importPdf) {
      setStatusMsg({ kind: 'err', text: 'Tính năng Import PDF yêu cầu chạy trong ứng dụng Electron Desktop.' })
      return
    }
    setStatusMsg(null)
    if (window.desktop.pickPdf) {
      const picked = await window.desktop.pickPdf()
      if (picked.canceled || !picked.filePath) return
      setImportPdfDialog({
        filePath: picked.filePath,
        fileName: picked.fileName || 'Đề PDF',
        addQuestionGaps: true,
        questionGapPx: 140,
        extractAnswers: true,
      })
      return
    }
    await runImportPdf({ addQuestionGaps: true, questionGapPx: 140, extractAnswers: true })
  }

  const runImportPdf = async (opts: {
    filePath?: string
    fileName?: string
    addQuestionGaps: boolean
    questionGapPx: number
    extractAnswers: boolean
  }) => {
    if (!window.desktop?.importPdf) return
    setImportPdfDialog(null)
    setBusy('pdf')
    setStatusMsg(null)
    try {
      const gapPx = opts.addQuestionGaps ? Math.max(0, Math.round(opts.questionGapPx)) : 0
      const res = await window.desktop.importPdf({
        inputPath: opts.filePath,
        extractAnswers: opts.extractAnswers,
        useGemini: opts.extractAnswers && Boolean(geminiApiKey.trim()),
        apiKey: opts.extractAnswers ? geminiApiKey.trim() || undefined : undefined,
        model: geminiModel,
        gapPx,
      })
      if (res.canceled) return
      const imported = res.pages ?? []
      const pdfTitle = res.fileName?.trim() || opts.fileName || 'Đề PDF'
      // Luôn ưu tiên đưa toàn bộ nội dung đề thi lên 1 trang canvas duy nhất trước
      if (imported.length > 0) {
        addImportedPages(imported, pdfTitle)
        const modeNote = gapPx > 0 ? `${imported.length} khối giãn ${gapPx}px` : `${imported.length} trang gốc ghép khít`
        setStatusMsg({
          kind: 'ok',
          text: res.warning
            ? `Đã nạp "${pdfTitle}" (${modeNote}). Lưu ý: ${res.warning}`
            : `Đã nạp "${pdfTitle}" (${modeNote}) vào 1 trang bảng.`,
        })
      } else {
        setStatusMsg({ kind: 'err', text: 'Không tìm thấy nội dung trang nào trong PDF.' })
      }
      if (opts.extractAnswers) {
        const ans = res.answers
        if (ans && (ans.mcq.length > 0 || ans.true_false.length > 0 || ans.short_answer.length > 0)) {
          setAnswerPrompt({ answers: ans, fileName: pdfTitle, showDetails: false })
        }
      }
    } catch (err) {
      setStatusMsg({ kind: 'err', text: err instanceof Error ? err.message : String(err) })
    } finally {
      setBusy(null)
    }
  }

  const openExportPdfModal = () => {
    const curPage = pages.find((p) => p.id === currentPageId) ?? pages[0]
    const nbName = activeNotebook?.name ?? 'SoTayHoaHoc'
    setExportPdfDialog({
      scope: 'current',
      selectedIds: pages.map((p) => p.id),
      fileName: curPage ? `${nbName} - ${curPage.title}` : nbName,
      pageMode: 'fit',
    })
  }

  const handleConfirmExportPdf = async () => {
    if (!exportPdfDialog) return
    if (!window.desktop?.exportPagesToPdf) {
      setStatusMsg({ kind: 'err', text: 'Tính năng Xuất PDF yêu cầu chạy trong ứng dụng Electron Desktop.' })
      setExportPdfDialog(null)
      return
    }
    const targetPages =
      exportPdfDialog.scope === 'current'
        ? pages.filter((p) => p.id === currentPageId)
        : exportPdfDialog.scope === 'all'
          ? pages
          : pages.filter((p) => exportPdfDialog.selectedIds.includes(p.id))

    if (targetPages.length === 0) {
      setStatusMsg({ kind: 'err', text: 'Hãy chọn ít nhất 1 trang để xuất PDF.' })
      return
    }

    const { fileName, pageMode } = exportPdfDialog
    setExportPdfDialog(null)
    setBusy('export-pdf')
    setStatusMsg(null)
    try {
      const pngUrls: string[] = []
      for (const pg of targetPages) {
        pngUrls.push(await renderPageToPngDataUrl(pg))
      }
      const res = await window.desktop.exportPagesToPdf({
        images: pngUrls,
        defaultName: fileName.trim() || activeNotebook?.name || 'SoTayHoaHoc',
        pageMode,
      })
      if (res.canceled) return
      setStatusMsg({
        kind: 'ok',
        text: `Đã xuất PDF thành công (${res.pageCount ?? targetPages.length} trang).`,
        filePath: res.outputPath,
        openLabel: 'Mở file PDF',
      })
    } catch (err) {
      setStatusMsg({ kind: 'err', text: err instanceof Error ? err.message : String(err) })
    } finally {
      setBusy(null)
    }
  }

  const runOcrFiles = async (inputPaths?: string[]) => {
    if (!window.desktop?.ocrToWord) return
    setOcrQueue(null)
    setBusy('ocr')
    setOcrProgress(null)
    setStatusMsg(null)
    try {
      const res = await window.desktop.ocrToWord({
        inputPaths,
        apiKey: geminiApiKey.trim(),
        model: geminiModel,
      })
      if (res.canceled) return
      const failNote =
        res.failedPages && res.failedPages.length > 0
          ? ` (${res.failedPages.length} trang lỗi đã ghi chú trong file)`
          : ''
      setStatusMsg({
        kind: 'ok',
        text: `Đã xuất Word (${res.questionCount ?? 0} câu, ${res.figureCount ?? 0} hình)${failNote}.`,
        filePath: res.outputPath,
        openLabel: 'Mở file Word',
      })
    } catch (err) {
      setStatusMsg({ kind: 'err', text: err instanceof Error ? err.message : String(err) })
    } finally {
      setBusy(null)
      setOcrProgress(null)
    }
  }

  const handleOcrToWord = async () => {
    if (!window.desktop?.ocrToWord) {
      setStatusMsg({ kind: 'err', text: 'Tính năng OCR to Word yêu cầu chạy trong ứng dụng Electron Desktop.' })
      return
    }
    if (!geminiApiKey.trim()) {
      setShowSettings(true)
      setStatusMsg({ kind: 'err', text: 'Vui lòng nhập GEMINI_API_KEY trong Cài đặt trước khi OCR.' })
      return
    }
    if (window.desktop.pickOcrFiles) {
      const picked = await window.desktop.pickOcrFiles()
      if (picked.canceled || picked.files.length === 0) return
      if (picked.files.length === 1) {
        await runOcrFiles([picked.files[0].filePath])
      } else {
        setOcrQueue(picked.files)
      }
      return
    }
    await runOcrFiles()
  }

  const handleAddMoreOcrFiles = async () => {
    if (!window.desktop?.pickOcrFiles) return
    const picked = await window.desktop.pickOcrFiles()
    if (picked.canceled || picked.files.length === 0) return
    setOcrQueue((prev) => [...(prev ?? []), ...picked.files])
  }

  const moveOcrItem = (idx: number, delta: -1 | 1) => {
    setOcrQueue((prev) => {
      if (!prev) return prev
      const target = idx + delta
      if (target < 0 || target >= prev.length) return prev
      const copy = [...prev]
      const [item] = copy.splice(idx, 1)
      copy.splice(target, 0, item)
      return copy
    })
  }

  const handleExtractAnswers = async () => {
    if (!window.desktop?.extractAnswers) {
      setStatusMsg({ kind: 'err', text: 'Tính năng Bóc tách đáp án yêu cầu chạy trong ứng dụng Electron Desktop.' })
      return
    }
    setBusy('ans')
    setStatusMsg(null)
    try {
      const res = await window.desktop.extractAnswers({
        useGemini: Boolean(geminiApiKey.trim()),
        apiKey: geminiApiKey.trim() || undefined,
        model: geminiModel,
      })
      if (res.canceled) return
      if (res.answers) {
        const total =
          res.answers.mcq.length + res.answers.true_false.length + res.answers.short_answer.length
        if (total > 0) {
          setAnswerPrompt({
            answers: res.answers,
            fileName: res.fileName?.trim() || 'DeThi',
            showDetails: true,
          })
          setStatusMsg({ kind: 'ok', text: `Đã bóc tách ${total} mục đáp án.` })
        } else {
          setStatusMsg({ kind: 'err', text: 'Không tìm thấy bảng đáp án trong tài liệu này.' })
        }
      }
    } catch (err) {
      setStatusMsg({ kind: 'err', text: err instanceof Error ? err.message : String(err) })
    } finally {
      setBusy(null)
    }
  }

  const handleExportAnswersDocx = async () => {
    if (!answerPrompt || !window.desktop?.exportAnswersDocx) return
    setBusy('export-ans')
    try {
      const res = await window.desktop.exportAnswersDocx({
        answers: answerPrompt.answers,
        defaultName: answerPrompt.fileName,
      })
      if (res.canceled) return
      setAnswerPrompt(null)
      setStatusMsg({
        kind: 'ok',
        text: `Đã xuất file Word đáp án (${res.totalAnswers ?? 0} mục).`,
        filePath: res.outputPath,
      })
    } catch (err) {
      setStatusMsg({ kind: 'err', text: err instanceof Error ? err.message : String(err) })
    } finally {
      setBusy(null)
    }
  }

  const handleCopyAnswers = async () => {
    const answers = answerPrompt?.answers
    if (!answers) return
    const lines: string[] = []
    if (answers.mcq.length > 0) {
      lines.push('PHẦN I (Trắc nghiệm):')
      lines.push(answers.mcq.map((m) => `${m.question}: ${m.answer}`).join('  |  '))
    }
    if (answers.true_false.length > 0) {
      lines.push('PHẦN II (Đúng/Sai):')
      for (const tf of answers.true_false) {
        lines.push(`${tf.question}: a-${tf.a}, b-${tf.b}, c-${tf.c}, d-${tf.d}`)
      }
    }
    if (answers.short_answer.length > 0) {
      lines.push('PHẦN III (Trả lời ngắn):')
      lines.push(answers.short_answer.map((s) => `${s.question}: ${s.answer}`).join('  |  '))
    }
    await navigator.clipboard.writeText(lines.join('\n'))
    setAnswersCopied(true)
    setTimeout(() => setAnswersCopied(false), 1600)
  }

  return (
    <aside className="flex w-60 shrink-0 flex-col border-r border-slate-200 bg-slate-50">
      {/* Khu vực quản lý nhiều Notebook (Sổ tay) */}
      <div className="border-b border-slate-200 px-3 py-2.5">
        <div className="mb-1.5 flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <BookOpen size={13} /> Sổ tay ({notebooks.length})
          </span>
          <div className="flex items-center gap-0.5">
            <button
              onClick={() => {
                createNotebook()
                setConfirmDeleteNb(false)
              }}
              title="Tạo sổ tay mới"
              className="rounded p-1 text-slate-500 hover:bg-slate-200 hover:text-indigo-700"
            >
              <Plus size={14} />
            </button>
            <button
              onClick={() => {
                setNotebookDraft(activeNotebook?.name ?? '')
                setEditingNotebook(true)
                setConfirmDeleteNb(false)
              }}
              title="Đổi tên sổ tay"
              className="rounded p-1 text-slate-500 hover:bg-slate-200 hover:text-slate-800"
            >
              <Pencil size={13} />
            </button>
            <button
              onClick={() => setConfirmDeleteNb((v) => !v)}
              title={notebooks.length <= 1 ? 'Làm mới sổ tay hiện tại' : 'Xóa sổ tay đang mở'}
              className="rounded p-1 text-slate-500 hover:bg-red-100 hover:text-red-600"
            >
              <Trash2 size={13} />
            </button>
            <button
              onClick={openExportPdfModal}
              disabled={busy !== null}
              title="Xuất trang hiện tại hoặc sổ tay ra file PDF"
              className="rounded p-1 text-slate-500 hover:bg-indigo-100 hover:text-indigo-700 disabled:opacity-50"
            >
              {busy === 'export-pdf' ? <Loader2 size={13} className="animate-spin" /> : <FileDown size={13} />}
            </button>
            <button
              onClick={() => {
                setShowSettings(true)
                void handleCheckBackend()
              }}
              title="Cài đặt Gemini API Key & kiểm tra Python backend"
              className="rounded p-1 text-slate-500 hover:bg-slate-200 hover:text-slate-800"
            >
              <Settings size={14} />
            </button>
          </div>
        </div>

        {editingNotebook ? (
          <div className="flex items-center gap-1">
            <input
              autoFocus
              value={notebookDraft}
              onChange={(e) => setNotebookDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  if (activeNotebook) renameNotebook(activeNotebook.id, notebookDraft)
                  setEditingNotebook(false)
                } else if (e.key === 'Escape') {
                  setEditingNotebook(false)
                }
              }}
              onBlur={() => {
                if (activeNotebook && notebookDraft.trim()) renameNotebook(activeNotebook.id, notebookDraft)
                setEditingNotebook(false)
              }}
              className="w-full rounded border border-indigo-400 bg-white px-2 py-1 text-xs outline-none"
            />
          </div>
        ) : (
          <select
            value={activeNotebookId}
            onChange={(e) => {
              selectNotebook(e.target.value)
              setConfirmDeleteNb(false)
            }}
            className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs font-medium text-slate-800 outline-none focus:border-indigo-500"
          >
            {notebooks.map((nb) => (
              <option key={nb.id} value={nb.id}>
                {nb.name} ({nb.pages.length} trang)
              </option>
            ))}
          </select>
        )}

        {confirmDeleteNb && activeNotebook && (
          <div className="mt-1.5 flex items-center justify-between gap-1 rounded border border-red-200 bg-red-50 px-2 py-1 text-[11px] text-red-700">
            <span className="truncate">
              {notebooks.length <= 1 ? 'Xóa sạch sổ tay?' : `Xóa "${activeNotebook.name}"?`}
            </span>
            <div className="flex shrink-0 items-center gap-1">
              <button
                onClick={() => {
                  deleteNotebook(activeNotebook.id)
                  setConfirmDeleteNb(false)
                }}
                className="rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-medium text-white hover:bg-red-700"
              >
                Xóa
              </button>
              <button
                onClick={() => setConfirmDeleteNb(false)}
                className="rounded border border-red-200 bg-white px-1.5 py-0.5 text-[10px] text-slate-600 hover:bg-slate-100"
              >
                Hủy
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="px-4 py-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
        Trang / Bài học ({pages.length})
      </div>

      <ul className="flex-1 space-y-1 overflow-y-auto px-2">
        {pages.map((p) => (
          <li key={p.id} className="group flex items-center gap-0.5">
            {editingPageId === p.id ? (
              <input
                autoFocus
                value={pageDraft}
                onChange={(e) => setPageDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    renamePage(p.id, pageDraft)
                    setEditingPageId(null)
                  } else if (e.key === 'Escape') {
                    setEditingPageId(null)
                  }
                }}
                onBlur={() => {
                  if (pageDraft.trim()) renamePage(p.id, pageDraft)
                  setEditingPageId(null)
                }}
                className="w-full rounded border border-indigo-400 bg-white px-2.5 py-1.5 text-sm outline-none"
              />
            ) : (
              <>
                <button
                  onClick={() => selectPage(p.id)}
                  onDoubleClick={() => {
                    setEditingPageId(p.id)
                    setPageDraft(p.title)
                  }}
                  title="Click để mở · Double-click để đổi tên trang"
                  className={`flex min-w-0 flex-1 items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-sm ${
                    p.id === currentPageId
                      ? 'bg-indigo-100 font-medium text-indigo-700'
                      : 'text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <FileText size={15} className="shrink-0" />
                  <span className="truncate">{p.title}</span>
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation()
                    deletePage(p.id)
                  }}
                  title={pages.length <= 1 ? 'Làm trắng trang hiện tại' : `Xóa ${p.title}`}
                  className="rounded p-1 text-slate-400 opacity-0 transition hover:bg-red-100 hover:text-red-600 group-hover:opacity-100"
                >
                  <Trash2 size={13} />
                </button>
              </>
            )}
          </li>
        ))}
      </ul>

      {statusMsg && (
        <div
          className={`mx-3 mb-2 rounded-md border px-2.5 py-2 text-[11px] ${
            statusMsg.kind === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-red-200 bg-red-50 text-red-700'
          }`}
        >
          <div className="flex items-start justify-between gap-1">
            <span>{statusMsg.text}</span>
            <button onClick={() => setStatusMsg(null)} className="shrink-0 opacity-60 hover:opacity-100">
              <X size={12} />
            </button>
          </div>
          {statusMsg.filePath && (
            <button
              onClick={() => void window.desktop?.openFile?.(statusMsg.filePath!)}
              className="mt-1.5 inline-flex items-center gap-1 rounded bg-emerald-600 px-2 py-0.5 text-[11px] font-medium text-white hover:bg-emerald-700"
            >
              <ExternalLink size={11} /> {statusMsg.openLabel ?? 'Mở file Word'}
            </button>
          )}
        </div>
      )}

      <div className="space-y-2 border-t border-slate-200 p-3">
        <button
          onClick={addPage}
          className="flex w-full items-center justify-center gap-2 rounded-md bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-700"
        >
          <Plus size={16} /> Thêm trang mới
        </button>
        <button
          onClick={() => void handleImportPdf()}
          disabled={busy !== null}
          title="Cắt từng câu hỏi từ PDF bằng PyMuPDF + chừa khoảng trắng giảng bài"
          className="flex w-full items-center justify-center gap-2 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
        >
          {busy === 'pdf' ? <Loader2 size={16} className="animate-spin" /> : <FileUp size={16} />}
          Import PDF
        </button>
        <button
          onClick={() => void handleOcrToWord()}
          disabled={busy !== null}
          title="OCR 1 file PDF hoặc nhiều ảnh sang 1 file Word (.docx) chuẩn Times New Roman 12pt + OMML"
          className="flex w-full items-center justify-center gap-2 rounded-md border border-indigo-300 bg-indigo-50 px-3 py-2 text-sm font-medium text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
        >
          {busy === 'ocr' ? <Loader2 size={16} className="animate-spin" /> : <ScanText size={16} />}
          {busy === 'ocr' && ocrProgress
            ? `Đang OCR ${ocrProgress.current}/${ocrProgress.total}...`
            : 'OCR to Word (.docx)'}
        </button>
        <button
          onClick={() => void handleExtractAnswers()}
          disabled={busy !== null}
          title="Bóc tách bảng đáp án (A/B/C/D, Đúng/Sai a-b-c-d, Trả lời ngắn)"
          className="flex w-full items-center justify-center gap-2 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 disabled:opacity-50"
        >
          {busy === 'ans' ? <Loader2 size={14} className="animate-spin" /> : <ListChecks size={14} />}
          Bóc tách đáp án
        </button>
      </div>

      {/* Modal sắp xếp nhiều ảnh trước khi OCR gộp vào 1 file Word (.docx) */}
      {ocrQueue && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="flex max-h-[82vh] w-full max-w-md flex-col rounded-xl border border-slate-200 bg-white p-4 shadow-2xl">
            <div className="mb-2.5 flex items-center justify-between border-b border-slate-100 pb-2">
              <span className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                <ScanText size={16} className="text-indigo-600" /> Sắp xếp ảnh OCR ({ocrQueue.length} file)
              </span>
              <button onClick={() => setOcrQueue(null)} className="rounded p-1 hover:bg-slate-100">
                <X size={16} />
              </button>
            </div>

            <p className="mb-2 text-[11px] text-slate-500">
              Các ảnh sẽ được OCR tuần tự theo thứ tự từ trên xuống dưới và gộp chung vào <strong>1 file Word (.docx)</strong> duy nhất.
            </p>

            <div className="flex-1 space-y-1.5 overflow-y-auto pr-1">
              {ocrQueue.map((item, idx) => (
                <div
                  key={`${item.filePath}_${idx}`}
                  className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-1.5"
                >
                  <span className="w-5 text-center font-mono text-[11px] font-semibold text-slate-500">
                    {idx + 1}
                  </span>
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded border border-slate-200 bg-white">
                    {item.thumbnailDataURL ? (
                      <img src={item.thumbnailDataURL} alt={item.fileName} className="h-full w-full object-cover" />
                    ) : (
                      <ImageIcon size={16} className="text-slate-400" />
                    )}
                  </div>
                  <span className="min-w-0 flex-1 truncate text-xs font-medium text-slate-700" title={item.fileName}>
                    {item.fileName}
                  </span>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveOcrItem(idx, -1)}
                      title="Đưa lên"
                      className="rounded p-1 text-slate-500 hover:bg-white hover:text-indigo-600 disabled:opacity-30"
                    >
                      <ArrowUp size={13} />
                    </button>
                    <button
                      type="button"
                      disabled={idx === ocrQueue.length - 1}
                      onClick={() => moveOcrItem(idx, 1)}
                      title="Đưa xuống"
                      className="rounded p-1 text-slate-500 hover:bg-white hover:text-indigo-600 disabled:opacity-30"
                    >
                      <ArrowDown size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setOcrQueue((prev) => {
                          const next = (prev ?? []).filter((_, i) => i !== idx)
                          return next.length > 0 ? next : null
                        })
                      }
                      title="Xóa khỏi danh sách"
                      className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
              <button
                type="button"
                onClick={() => void handleAddMoreOcrFiles()}
                className="flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                <Plus size={13} /> Thêm ảnh
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setOcrQueue(null)}
                  className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  onClick={() => void runOcrFiles(ocrQueue.map((i) => i.filePath))}
                  disabled={ocrQueue.length === 0}
                  className="rounded-md bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  Bắt đầu OCR ({ocrQueue.length} ảnh)
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal tùy chọn Import PDF */}
      {importPdfDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-4 shadow-2xl">
            <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-2">
              <span className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                <FileUp size={16} className="text-indigo-600" /> Tùy chọn Import PDF
              </span>
              <button onClick={() => setImportPdfDialog(null)} className="rounded p-1 hover:bg-slate-100">
                <X size={16} />
              </button>
            </div>

            <div className="mb-3 truncate rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700">
              File: <strong>{importPdfDialog.fileName}.pdf</strong>
            </div>

            <div className="space-y-3 text-xs text-slate-700">
              <label className="flex cursor-pointer items-start gap-2">
                <input
                  type="checkbox"
                  checked={importPdfDialog.addQuestionGaps}
                  onChange={(e) =>
                    setImportPdfDialog((prev) => (prev ? { ...prev, addQuestionGaps: e.target.checked } : null))
                  }
                  className="mt-0.5 h-3.5 w-3.5 accent-indigo-600"
                />
                <span>
                  <strong className="block text-slate-800">Tự động thêm khoảng trắng giữa các câu hỏi</strong>
                  <span className="text-[11px] text-slate-500">
                    Cắt theo từng câu để chừa khoảng trống viết lời giải tay. Tắt để ghép khít nguyên trang gốc.
                  </span>
                </span>
              </label>

              {importPdfDialog.addQuestionGaps && (
                <div className="ml-5 flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2">
                  <span className="text-[11px] text-slate-600">Khoảng trắng (px):</span>
                  <div className="flex items-center gap-1">
                    {[100, 140, 200].map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() =>
                          setImportPdfDialog((prev) => (prev ? { ...prev, questionGapPx: v } : null))
                        }
                        className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                          importPdfDialog.questionGapPx === v
                            ? 'bg-indigo-600 text-white'
                            : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                  <input
                    type="number"
                    min={0}
                    max={600}
                    step={10}
                    value={importPdfDialog.questionGapPx}
                    onChange={(e) =>
                      setImportPdfDialog((prev) =>
                        prev ? { ...prev, questionGapPx: Math.max(0, Number(e.target.value) || 0) } : null,
                      )
                    }
                    className="ml-auto w-16 rounded border border-slate-300 bg-white px-2 py-0.5 text-right text-xs outline-none focus:border-indigo-500"
                  />
                </div>
              )}

              <label className="flex cursor-pointer items-start gap-2">
                <input
                  type="checkbox"
                  checked={importPdfDialog.extractAnswers}
                  onChange={(e) =>
                    setImportPdfDialog((prev) => (prev ? { ...prev, extractAnswers: e.target.checked } : null))
                  }
                  className="mt-0.5 h-3.5 w-3.5 accent-indigo-600"
                />
                <span>
                  <strong className="block text-slate-800">Tự động bóc tách &amp; hỏi xuất đáp án (.docx)</strong>
                  <span className="text-[11px] text-slate-500">
                    {importPdfDialog.extractAnswers
                      ? 'Nếu đề có bảng đáp án sẽ hỏi xác nhận trước khi xuất file Word riêng.'
                      : 'Tắt bước gọi Gemini — import siêu nhanh và 100% offline.'}
                  </span>
                </span>
              </label>
            </div>

            <div className="mt-4 flex justify-end gap-2 border-t border-slate-100 pt-2.5">
              <button
                onClick={() => setImportPdfDialog(null)}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                Hủy
              </button>
              <button
                onClick={() => void runImportPdf(importPdfDialog)}
                className="rounded-md bg-indigo-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
              >
                Bắt đầu Import
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Xuất 1 / nhiều / toàn bộ trang Notebook sang PDF */}
      {exportPdfDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="flex max-h-[82vh] w-full max-w-md flex-col rounded-xl border border-slate-200 bg-white p-4 shadow-2xl">
            <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-2">
              <span className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                <FileDown size={16} className="text-indigo-600" /> Xuất Notebook sang PDF
              </span>
              <button onClick={() => setExportPdfDialog(null)} className="rounded p-1 hover:bg-slate-100">
                <X size={16} />
              </button>
            </div>

            <div className="space-y-3 overflow-y-auto text-xs text-slate-700">
              <div className="space-y-1.5">
                <div className="font-semibold text-slate-700">Phạm vi xuất:</div>
                {[
                  { id: 'current' as const, label: 'Trang hiện tại (1 trang đang mở)' },
                  { id: 'all' as const, label: `Toàn bộ sổ tay "${activeNotebook?.name ?? ''}" (${pages.length} trang)` },
                  { id: 'custom' as const, label: 'Chọn nhiều trang tùy ý' },
                ].map((opt) => (
                  <label key={opt.id} className="flex cursor-pointer items-center gap-2">
                    <input
                      type="radio"
                      name="export-pdf-scope"
                      checked={exportPdfDialog.scope === opt.id}
                      onChange={() => {
                        const nbName = activeNotebook?.name ?? 'SoTayHoaHoc'
                        const curPage = pages.find((p) => p.id === currentPageId) ?? pages[0]
                        setExportPdfDialog((prev) =>
                          prev
                            ? {
                                ...prev,
                                scope: opt.id,
                                fileName: opt.id === 'current' && curPage ? `${nbName} - ${curPage.title}` : nbName,
                              }
                            : null,
                        )
                      }}
                      className="accent-indigo-600"
                    />
                    <span>{opt.label}</span>
                  </label>
                ))}
              </div>

              {exportPdfDialog.scope === 'custom' && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-2">
                  <div className="mb-1.5 flex items-center justify-between text-[11px]">
                    <span className="font-medium text-slate-600">
                      Đã chọn {exportPdfDialog.selectedIds.length}/{pages.length} trang
                    </span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setExportPdfDialog((prev) => (prev ? { ...prev, selectedIds: pages.map((p) => p.id) } : null))
                        }
                        className="text-indigo-600 hover:underline"
                      >
                        Chọn tất cả
                      </button>
                      <button
                        type="button"
                        onClick={() => setExportPdfDialog((prev) => (prev ? { ...prev, selectedIds: [] } : null))}
                        className="text-slate-500 hover:underline"
                      >
                        Bỏ chọn
                      </button>
                    </div>
                  </div>
                  <div className="max-h-36 space-y-1 overflow-y-auto">
                    {pages.map((pg, idx) => {
                      const checked = exportPdfDialog.selectedIds.includes(pg.id)
                      return (
                        <label
                          key={pg.id}
                          className="flex cursor-pointer items-center gap-2 rounded bg-white px-2 py-1 hover:bg-indigo-50"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setExportPdfDialog((prev) => {
                                if (!prev) return null
                                const nextIds = e.target.checked
                                  ? [...prev.selectedIds, pg.id]
                                  : prev.selectedIds.filter((id) => id !== pg.id)
                                return { ...prev, selectedIds: nextIds }
                              })
                            }
                            className="accent-indigo-600"
                          />
                          <span className="truncate">
                            {idx + 1}. {pg.title}
                          </span>
                        </label>
                      )
                    })}
                  </div>
                </div>
              )}

              <div>
                <div className="mb-1 font-semibold text-slate-700">Kiểu trang PDF:</div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setExportPdfDialog((prev) => (prev ? { ...prev, pageMode: 'fit' } : null))}
                    className={`rounded-md border px-2.5 py-1.5 text-left text-[11px] ${
                      exportPdfDialog.pageMode === 'fit'
                        ? 'border-indigo-500 bg-indigo-50 font-medium text-indigo-700'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    Vừa nội dung (cuộn dọc)
                  </button>
                  <button
                    type="button"
                    onClick={() => setExportPdfDialog((prev) => (prev ? { ...prev, pageMode: 'a4' } : null))}
                    className={`rounded-md border px-2.5 py-1.5 text-left text-[11px] ${
                      exportPdfDialog.pageMode === 'a4'
                        ? 'border-indigo-500 bg-indigo-50 font-medium text-indigo-700'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    Chia trang in A4 chuẩn
                  </button>
                </div>
              </div>

              <div>
                <label className="mb-1 block font-semibold text-slate-700">Tên file mặc định:</label>
                <input
                  value={exportPdfDialog.fileName}
                  onChange={(e) =>
                    setExportPdfDialog((prev) => (prev ? { ...prev, fileName: e.target.value } : null))
                  }
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            <div className="mt-4 flex justify-end gap-2 border-t border-slate-100 pt-2.5">
              <button
                onClick={() => setExportPdfDialog(null)}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                Hủy
              </button>
              <button
                onClick={() => void handleConfirmExportPdf()}
                disabled={exportPdfDialog.scope === 'custom' && exportPdfDialog.selectedIds.length === 0}
                className="rounded-md bg-indigo-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                Xuất PDF
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Cài đặt Gemini API Key & Trạng thái Python Backend */}
      {showSettings && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-4 shadow-2xl">
            <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-2">
              <span className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                <KeyRound size={16} className="text-indigo-600" /> Cài đặt Backend Python &amp; Gemini API
              </span>
              <button onClick={() => setShowSettings(false)} className="rounded p-1 hover:bg-slate-100">
                <X size={16} />
              </button>
            </div>
            <label className="block text-xs font-medium text-slate-700">Gemini API Key (chỉ lưu local trên máy)</label>
            <input
              type="password"
              value={geminiApiKey}
              onChange={(e) => setGeminiApiKey(e.target.value)}
              placeholder="AIza..."
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
            />
            <label className="mt-3 block text-xs font-medium text-slate-700">Model Gemini ưu tiên (OCR &amp; Bóc đáp án)</label>
            <select
              value={geminiModel}
              onChange={(e) => setGeminiModel(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-800 outline-none focus:border-indigo-500"
            >
              <option value="gemini-4-carbon">Gemini 4 Carbon (Ưu tiên #1)</option>
              <option value="gemini-helium">Gemini Helium (Ưu tiên #2)</option>
              <option value="gemini-hydrogen">Gemini Hydrogen (Ưu tiên #3)</option>
              <option value="gemini-3.5-flash-lite">Gemini 3.5 Flash-Lite (Dự phòng / Tiết kiệm)</option>
            </select>
            <p className="mt-1 text-[11px] text-slate-500">
              Khi model chính quá tải (503/429) hoặc rớt mạng, app tự động retry và fallback lần lượt qua{' '}
              <code>gemini-4-carbon → gemini-helium → gemini-hydrogen → gemini-3.5-flash-lite</code>. Import PDF cắt câu
              chạy 100% offline không cần key.
            </p>

            {backendInfo && (
              <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs">
                <div className="font-medium text-slate-700">
                  Python: <span className="font-mono">{backendInfo.python}</span>{' '}
                  {backendInfo.ok ? (
                    <span className="text-emerald-600">· Đủ thư viện</span>
                  ) : (
                    <span className="text-amber-600">· Thiếu thư viện</span>
                  )}
                </div>
                {backendInfo.missing.length > 0 && (
                  <div className="mt-1 text-[11px] text-slate-600">
                    Thiếu: <span className="font-mono">{backendInfo.missing.join(', ')}</span>
                    <div className="mt-1 rounded bg-slate-800 px-2 py-1 font-mono text-[10px] text-slate-100">
                      pip install -r python-backend/requirements.txt
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="mt-4 flex justify-end gap-2">
              <button
                onClick={() => void handleCheckBackend()}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                Kiểm tra lại Python
              </button>
              <button
                onClick={() => setShowSettings(false)}
                className="rounded-md bg-indigo-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
              >
                Lưu &amp; Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Hộp thoại xác nhận xuất file Word đáp án riêng (CHỈ xuất .docx khi người dùng bấm đồng ý) */}
      {answerPrompt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="flex max-h-[80vh] w-full max-w-md flex-col rounded-xl border border-slate-200 bg-white p-4 shadow-2xl">
            <div className="mb-2 flex items-center justify-between border-b border-slate-100 pb-2">
              <span className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                <ListChecks size={16} className="text-indigo-600" /> Phát hiện bảng đáp án
              </span>
              <button onClick={() => setAnswerPrompt(null)} className="rounded p-1 hover:bg-slate-100">
                <X size={16} />
              </button>
            </div>

            <p className="text-xs leading-relaxed text-slate-700">
              Đã tìm thấy bảng đáp án cho đề này (
              <strong>
                {answerPrompt.answers.mcq.length +
                  answerPrompt.answers.true_false.length +
                  answerPrompt.answers.short_answer.length}
              </strong>{' '}
              mục). Bạn có muốn xuất đáp án ra một file Word (<code>.docx</code>) riêng không?
            </p>

            <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
              <span>
                P.I: {answerPrompt.answers.mcq.length} · P.II: {answerPrompt.answers.true_false.length} · P.III:{' '}
                {answerPrompt.answers.short_answer.length}
              </span>
              <button
                onClick={() =>
                  setAnswerPrompt((prev) => (prev ? { ...prev, showDetails: !prev.showDetails } : null))
                }
                className="font-medium text-indigo-600 hover:underline"
              >
                {answerPrompt.showDetails ? 'Ẩn xem nhanh' : 'Xem nhanh đáp án'}
              </button>
            </div>

            {answerPrompt.showDetails && (
              <div className="mt-2 flex-1 space-y-2.5 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs">
                {answerPrompt.answers.mcq.length > 0 && (
                  <div>
                    <div className="mb-1 font-semibold text-slate-700">
                      Phần I — Trắc nghiệm ({answerPrompt.answers.mcq.length} câu)
                    </div>
                    <div className="grid grid-cols-4 gap-1">
                      {answerPrompt.answers.mcq.map((m, i) => (
                        <div key={i} className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-center">
                          <span className="text-slate-500">{m.question}: </span>
                          <strong className="text-indigo-700">{m.answer}</strong>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {answerPrompt.answers.true_false.length > 0 && (
                  <div>
                    <div className="mb-1 font-semibold text-slate-700">
                      Phần II — Đúng / Sai ({answerPrompt.answers.true_false.length} câu)
                    </div>
                    <div className="space-y-1">
                      {answerPrompt.answers.true_false.map((tf, i) => (
                        <div
                          key={i}
                          className="flex items-center justify-between rounded border border-slate-200 bg-white px-2 py-0.5"
                        >
                          <strong className="text-slate-700">{tf.question}</strong>
                          <span className="font-mono text-slate-700">
                            a:{tf.a} · b:{tf.b} · c:{tf.c} · d:{tf.d}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {answerPrompt.answers.short_answer.length > 0 && (
                  <div>
                    <div className="mb-1 font-semibold text-slate-700">
                      Phần III — Trả lời ngắn ({answerPrompt.answers.short_answer.length} câu)
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      {answerPrompt.answers.short_answer.map((s, i) => (
                        <div key={i} className="rounded border border-slate-200 bg-white px-2 py-0.5">
                          <span className="text-slate-500">{s.question}: </span>
                          <strong className="text-emerald-700">{s.answer}</strong>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="mt-4 flex items-center justify-end gap-2 border-t border-slate-100 pt-2.5">
              <button
                onClick={() => void handleCopyAnswers()}
                className="mr-auto flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                {answersCopied ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                Copy
              </button>
              <button
                onClick={() => setAnswerPrompt(null)}
                disabled={busy === 'export-ans'}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
              >
                Để sau / Đóng
              </button>
              <button
                onClick={() => void handleExportAnswersDocx()}
                disabled={busy === 'export-ans'}
                className="flex items-center gap-1.5 rounded-md bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {busy === 'export-ans' && <Loader2 size={13} className="animate-spin" />}
                Xuất đáp án (.docx)
              </button>
            </div>
          </div>
        </div>
      )}
    </aside>
  )
}

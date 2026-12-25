import { useEffect, useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Camera,
  Check,
  ChevronLeft,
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
  RotateCcw,
  ScanText,
  Settings,
  Trash2,
  X,
} from 'lucide-react'
import { useAppStore } from '../../store/useAppStore'
import DraggableModal from '../widgets/DraggableModal'
import type { ExtractedAnswers } from '../widgets/wordClipboard'
import { renderPageToPngDataUrl, renderPdfAnnotationOverlays } from './exportPagePng'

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
  const toggleSidebar = useAppStore((s) => s.toggleSidebar)
  const profileName = useAppStore((s) => s.profileName)
  const profileSubtitle = useAppStore((s) => s.profileSubtitle)
  const profileAvatar = useAppStore((s) => s.profileAvatar)
  const setProfile = useAppStore((s) => s.setProfile)
  const resetProfile = useAppStore((s) => s.resetProfile)
  const pendingAction = useAppStore((s) => s.pendingAction)
  const clearAppAction = useAppStore((s) => s.clearAppAction)

  const avatarInputRef = useRef<HTMLInputElement>(null)
  const [editingProfile, setEditingProfile] = useState(false)
  const [nameDraft, setNameDraft] = useState('')
  const [subDraft, setSubDraft] = useState('')

  const activeNotebook = notebooks.find((nb) => nb.id === activeNotebookId) ?? notebooks[0]
  const [editingNotebook, setEditingNotebook] = useState(false)
  const [notebookDraft, setNotebookDraft] = useState('')
  const [confirmDeleteNb, setConfirmDeleteNb] = useState(false)
  const [editingPageId, setEditingPageId] = useState<string | null>(null)
  const [pageDraft, setPageDraft] = useState('')

  const [busy, setBusy] = useState<'pdf' | 'ocr' | 'ans' | 'export-ans' | 'export-pdf' | null>(null)
  const [statusMsg, setStatusMsg] = useState<{
    kind: 'ok' | 'err'
    text: string
    filePath?: string
    openLabel?: string
    solveAiTarget?: { filePath: string; fileName: string }
  } | null>(null)
  const [answerPrompt, setAnswerPrompt] = useState<{
    answers: ExtractedAnswers
    fileName: string
    showDetails: boolean
    solvedByAi?: boolean
  } | null>(null)
  const [answersCopied, setAnswersCopied] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const [backendInfo, setBackendInfo] = useState<{ ok: boolean; python: string; missing: string[] } | null>(null)
  const [appVersion, setAppVersion] = useState('1.3.2')
  const [updateBannerDismissed, setUpdateBannerDismissed] = useState(false)
  const [updateState, setUpdateState] = useState<{
    state: 'idle' | 'checking' | 'available' | 'not-available' | 'downloading' | 'downloaded' | 'error'
    version?: string
    percent?: number
    message?: string
  }>({ state: 'idle' })

  useEffect(() => {
    if (window.desktop?.getAppVersion) {
      void window.desktop.getAppVersion().then((v) => {
        if (v) setAppVersion(v)
      })
    }
    if (!window.desktop?.onUpdaterStatus) return
    return window.desktop.onUpdaterStatus((data) => {
      setUpdateState(data)
      if (data.state === 'available' || data.state === 'downloaded') {
        setUpdateBannerDismissed(false)
      }
    })
  }, [])

  // Modal tùy chọn Import PDF (Full Resolution, tự nhận diện PDF thường vs đề thi, thêm khoảng trắng chung/từng phần + bóc đáp án)
  const [importPdfDialog, setImportPdfDialog] = useState<{
    filePath: string
    fileName: string
    fullResolution: boolean
    autoDetect: boolean
    addQuestionGaps: boolean
    questionGapPx: number
    customPerPartGaps: boolean
    gapPart1Px: number
    gapPart2Px: number
    gapPart3Px: number
    extractAnswers: boolean
  } | null>(null)

  // Modal sắp xếp nhiều ảnh trước khi OCR sang 1 file Word (.docx)
  const [ocrQueue, setOcrQueue] = useState<
    { filePath: string; fileName: string; isPdf: boolean; thumbnailDataURL?: string }[] | null
  >(null)
  const [ocrProgress, setOcrProgress] = useState<{ current: number; total: number; label?: string } | null>(null)
  const [answersProgress, setAnswersProgress] = useState<{ current: number; total: number; label?: string } | null>(null)

  useEffect(() => {
    if (!window.desktop?.onOcrProgress) return
    return window.desktop.onOcrProgress((data) => {
      setOcrProgress(data)
    })
  }, [])

  useEffect(() => {
    if (!window.desktop?.onAnswersProgress) return
    return window.desktop.onAnswersProgress((data) => {
      setAnswersProgress(data)
      if (data.label) {
        setStatusMsg({ kind: 'ok', text: data.label })
      }
    })
  }, [])

  // Lắng nghe các lệnh gọi từ <MainMenu> tùy biến của Excalidraw
  useEffect(() => {
    if (!pendingAction) return
    const actionType = pendingAction.type
    clearAppAction()
    if (actionType === 'import-pdf') void handleImportPdf()
    else if (actionType === 'ocr-word') void handleOcrToWord()
    else if (actionType === 'overwrite-pdf') void handleOverwriteOriginalPdf()
    else if (actionType === 'export-pdf') openExportPdfModal()
    else if (actionType === 'settings') {
      setShowSettings(true)
      void handleCheckBackend()
    }
  }, [pendingAction]) // eslint-disable-line react-hooks/exhaustive-deps
  const [exportPdfDialog, setExportPdfDialog] = useState<{
    scope: 'current' | 'all' | 'custom'
    selectedIds: string[]
    fileName: string
    pageMode: 'fit' | 'a4' | 'fullres'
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
        fileName: picked.fileName || 'Tài liệu PDF',
        fullResolution: false,
        autoDetect: true,
        addQuestionGaps: true,
        questionGapPx: 140,
        customPerPartGaps: false,
        gapPart1Px: 120,
        gapPart2Px: 220,
        gapPart3Px: 280,
        extractAnswers: true,
      })
      return
    }
    await runImportPdf({
      fullResolution: false,
      autoDetect: true,
      addQuestionGaps: true,
      questionGapPx: 140,
      customPerPartGaps: false,
      gapPart1Px: 120,
      gapPart2Px: 220,
      gapPart3Px: 280,
      extractAnswers: true,
    })
  }

  const cleanIpcError = (err: unknown): string => {
    const raw = err instanceof Error ? err.message : String(err)
    return raw
      .replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/i, '')
      .replace(/^PYTHON_UNAVAILABLE:\s*/i, '')
      .trim()
  }

  const runImportPdf = async (opts: {
    filePath?: string
    fileName?: string
    fullResolution: boolean
    autoDetect: boolean
    addQuestionGaps: boolean
    questionGapPx: number
    customPerPartGaps?: boolean
    gapPart1Px?: number
    gapPart2Px?: number
    gapPart3Px?: number
    extractAnswers: boolean
  }) => {
    if (!window.desktop?.importPdf) return
    setImportPdfDialog(null)
    setBusy('pdf')
    setStatusMsg(null)
    const isFullRes = Boolean(opts.fullResolution)
    const gapPx = isFullRes ? 0 : opts.addQuestionGaps ? Math.max(0, Math.round(opts.questionGapPx)) : 0
    const usePerPart = !isFullRes && opts.addQuestionGaps && Boolean(opts.customPerPartGaps)
    const fallbackTitle = opts.fileName || 'Tài liệu PDF'
    try {
      const res = await window.desktop.importPdf({
        inputPath: opts.filePath,
        extractAnswers: isFullRes ? false : opts.extractAnswers,
        useGemini: !isFullRes && opts.extractAnswers && Boolean(geminiApiKey.trim()),
        apiKey: !isFullRes && opts.extractAnswers ? geminiApiKey.trim() || undefined : undefined,
        model: geminiModel,
        gapPx,
        gapPart1Px: usePerPart ? Math.max(0, Math.round(opts.gapPart1Px ?? gapPx)) : undefined,
        gapPart2Px: usePerPart ? Math.max(0, Math.round(opts.gapPart2Px ?? gapPx)) : undefined,
        gapPart3Px: usePerPart ? Math.max(0, Math.round(opts.gapPart3Px ?? gapPx)) : undefined,
        autoDetect: isFullRes ? false : opts.autoDetect,
        fullResolution: isFullRes,
      })
      if (res.canceled) return
      const imported = res.pages ?? []
      const pdfTitle = res.fileName?.trim() || fallbackTitle
      const isPlainDoc = res.isExam === false
      const effectiveHasMargin = !isFullRes && !isPlainDoc && gapPx > 0
      // Luôn ưu tiên đưa toàn bộ nội dung lên 1 trang canvas duy nhất trước
      if (imported.length > 0) {
        addImportedPages(imported, pdfTitle, {
          sourcePdfPath: opts.filePath,
          hasWhiteMargin: effectiveHasMargin,
          fullResolution: isFullRes,
        })
        const modeNote = isFullRes
          ? `Full Resolution (${imported.length} trang A4 — khóa gọn trong trang)`
          : isPlainDoc
            ? `PDF tài liệu thường (${imported.length} trang nguyên bản — không giãn dòng/đáp án)`
            : effectiveHasMargin
              ? `${imported.length} khối đề giãn ${gapPx}px`
              : `${imported.length} trang gốc nguyên bản (có thể Lưu đè vào PDF gốc)`
        setStatusMsg({
          kind: 'ok',
          text: res.warning
            ? `Đã nạp "${pdfTitle}" (${modeNote}). Lưu ý: ${res.warning}`
            : `Đã nạp "${pdfTitle}" (${modeNote}).`,
        })
      } else {
        setStatusMsg({ kind: 'err', text: 'Không tìm thấy nội dung trang nào trong PDF.' })
      }
      if (!isFullRes && opts.extractAnswers && !isPlainDoc) {
        const ans = res.answers
        if (ans && (ans.mcq.length > 0 || ans.true_false.length > 0 || ans.short_answer.length > 0)) {
          setAnswerPrompt({ answers: ans, fileName: pdfTitle, showDetails: false })
        } else if (opts.filePath) {
          setStatusMsg((prev) => ({
            kind: 'ok',
            text: `${prev?.text ? `${prev.text} ` : ''}Đề chưa có bảng đáp án sẵn ở cuối file.`,
            solveAiTarget: { filePath: opts.filePath!, fileName: pdfTitle },
          }))
        }
      }
    } catch (pyErr) {
      // Dự phòng tự động 100% offline bằng pdfjs-dist khi máy chưa cài Python/PyMuPDF hoặc file PDF có cấu trúc lạ
      if (opts.filePath && window.desktop?.readFileBytes) {
        try {
          const bytes = await window.desktop.readFileBytes(opts.filePath)
          const { renderPdfBytesLocally } = await import('./localPdfRender')
          const localPages = await renderPdfBytesLocally(bytes, { fullResolution: isFullRes })
          if (localPages.length > 0) {
            addImportedPages(localPages, fallbackTitle, {
              sourcePdfPath: opts.filePath,
              hasWhiteMargin: false,
              fullResolution: isFullRes,
            })
            const pyReason = cleanIpcError(pyErr)
            const noPy = /python|pymupdf|thư viện/i.test(pyReason)
            setStatusMsg({
              kind: 'ok',
              text: isFullRes
                ? `Đã nạp "${fallbackTitle}" (${localPages.length} trang A4 Full Resolution).`
                : noPy
                  ? `Đã nạp "${fallbackTitle}" (${localPages.length} trang bằng trình đọc PDF tích hợp — không cần Python).`
                  : `Đã nạp "${fallbackTitle}" (${localPages.length} trang bằng trình đọc PDF tích hợp).`,
            })
            return
          }
        } catch {
          // Nếu trình đọc tích hợp cũng không mở được thì hiển thị thông báo lỗi sạch bên dưới
        }
      }
      setStatusMsg({ kind: 'err', text: cleanIpcError(pyErr) })
    } finally {
      setBusy(null)
    }
  }

  const openExportPdfModal = () => {
    const curPage = pages.find((p) => p.id === currentPageId) ?? pages[0]
    const nbName = activeNotebook?.name ?? 'SoTayHoaHoc'
    const canFullRes = Boolean(
      curPage?.sourcePdfPath && curPage.hasWhiteMargin === false && (curPage.sourcePdfPages?.length ?? 0) > 0,
    )
    setExportPdfDialog({
      scope: 'current',
      selectedIds: pages.map((p) => p.id),
      fileName: curPage ? `${nbName} - ${curPage.title}` : nbName,
      pageMode: curPage?.fullResolution && canFullRes ? 'fullres' : 'fit',
    })
  }

  const handleOverwriteOriginalPdf = async () => {
    const curPage = pages.find((p) => p.id === currentPageId)
    if (!curPage?.sourcePdfPath || !window.desktop?.overwritePdf) return
    setExportPdfDialog(null)
    setBusy('export-pdf')
    setStatusMsg(null)
    try {
      const overlays = await renderPdfAnnotationOverlays(curPage)
      if (overlays.length === 0) {
        setStatusMsg({ kind: 'err', text: 'Chưa có nét vẽ hoặc ghi chú mới nào để lưu vào file PDF gốc.' })
        return
      }
      const res = await window.desktop.overwritePdf({
        sourcePdfPath: curPage.sourcePdfPath,
        overlays,
      })
      setStatusMsg({
        kind: 'ok',
        text: `Đã lưu đè thành công vào file PDF gốc (${res.updatedPages ?? overlays.length} trang).`,
        filePath: res.outputPath ?? curPage.sourcePdfPath,
        openLabel: 'Mở file PDF',
      })
    } catch (err) {
      setStatusMsg({ kind: 'err', text: err instanceof Error ? err.message : String(err) })
    } finally {
      setBusy(null)
    }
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
      // Chế độ Full Resolution cho trang xuất phát từ file PDF gốc: giữ nguyên 100% vector PDF gốc + ghép nét viết tay 3x
      const firstPg = targetPages[0]
      if (
        pageMode === 'fullres' &&
        targetPages.length === 1 &&
        firstPg?.sourcePdfPath &&
        firstPg.hasWhiteMargin === false &&
        (firstPg.sourcePdfPages?.length ?? 0) > 0 &&
        window.desktop?.exportPdfFullResolution
      ) {
        const overlays = await renderPdfAnnotationOverlays(firstPg, 3)
        const res = await window.desktop.exportPdfFullResolution({
          sourcePdfPath: firstPg.sourcePdfPath,
          overlays,
          defaultName: fileName.trim() || firstPg.title,
        })
        if (res.canceled) return
        setStatusMsg({
          kind: 'ok',
          text: `Đã xuất PDF Full Resolution (${res.pageCount ?? firstPg.sourcePdfPages?.length ?? 1} trang A4 gốc sắc nét).`,
          filePath: res.outputPath,
          openLabel: 'Mở file PDF',
        })
        return
      }

      const pngUrls: string[] = []
      const scale = pageMode === 'fullres' ? 3 : 2
      for (const pg of targetPages) {
        pngUrls.push(await renderPageToPngDataUrl(pg, scale))
      }
      const res = await window.desktop.exportPagesToPdf({
        images: pngUrls,
        defaultName: fileName.trim() || activeNotebook?.name || 'SoTayHoaHoc',
        pageMode: pageMode === 'fullres' ? 'a4' : pageMode,
      })
      if (res.canceled) return
      setStatusMsg({
        kind: 'ok',
        text: `Đã xuất PDF thành công (${res.pageCount ?? targetPages.length} trang).`,
        filePath: res.outputPath,
        openLabel: 'Mở file PDF',
      })
    } catch (err) {
      setStatusMsg({ kind: 'err', text: cleanIpcError(err) })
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

  const handleSolveExamWithAi = async (target: { filePath: string; fileName: string }) => {
    if (!window.desktop?.extractAnswers) return
    if (!geminiApiKey.trim()) {
      setShowSettings(true)
      setStatusMsg({ kind: 'err', text: 'Vui lòng nhập GEMINI_API_KEY trong Cài đặt (⚙) để nhờ Gemini AI tự giải đề.' })
      return
    }
    setBusy('ans')
    setAnswersProgress(null)
    setStatusMsg({ kind: 'ok', text: `Gemini AI đang đọc và giải toàn bộ đề "${target.fileName}"...` })
    try {
      const res = await window.desktop.extractAnswers({
        inputPath: target.filePath,
        useGemini: true,
        solveWithAi: true,
        apiKey: geminiApiKey.trim(),
        model: geminiModel,
      })
      if (res.canceled) return
      if (res.answers) {
        const total =
          res.answers.mcq.length + res.answers.true_false.length + res.answers.short_answer.length
        if (total > 0) {
          setAnswerPrompt({
            answers: res.answers,
            fileName: res.fileName?.trim() || target.fileName,
            showDetails: true,
            solvedByAi: true,
          })
          const warnNote = res.warning ? ` (${res.warning})` : ''
          setStatusMsg({
            kind: 'ok',
            text: `Gemini AI đã giải xong ${total} câu (P.I: ${res.answers.mcq.length}, P.II: ${res.answers.true_false.length}, P.III: ${res.answers.short_answer.length}).${warnNote}`,
          })
        } else {
          setStatusMsg({ kind: 'err', text: 'Gemini AI không trích xuất được câu hỏi nào từ tài liệu này.' })
        }
      }
    } catch (err) {
      setStatusMsg({ kind: 'err', text: cleanIpcError(err) })
    } finally {
      setBusy(null)
      setAnswersProgress(null)
    }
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
            solvedByAi: false,
          })
          setStatusMsg({ kind: 'ok', text: `Đã bóc tách ${total} mục đáp án.` })
        } else {
          setStatusMsg({
            kind: 'err',
            text: 'Không tìm thấy bảng đáp án sẵn trong đề này.',
            solveAiTarget: res.filePath
              ? { filePath: res.filePath, fileName: res.fileName?.trim() || 'DeThi' }
              : undefined,
          })
        }
      }
    } catch (err) {
      setStatusMsg({ kind: 'err', text: cleanIpcError(err) })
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

  const getTfStatementKeys = (tf: Record<string, string>): string[] => {
    const keys = Object.keys(tf)
      .filter((k) => k.length === 1 && k >= 'a' && k <= 'z' && Boolean(tf[k]))
      .sort()
    return keys.length > 0 ? keys : ['a', 'b', 'c', 'd']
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
        const items = getTfStatementKeys(tf)
          .map((k) => `${k}-${tf[k] ?? ''}`)
          .join(', ')
        lines.push(`${tf.question}: ${items}`)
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

  const handlePickAvatar = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      const img = new Image()
      img.onload = () => {
        const size = 256
        const c = document.createElement('canvas')
        c.width = size
        c.height = size
        const ctx = c.getContext('2d')
        if (ctx) {
          const minSide = Math.min(img.width, img.height)
          const sx = (img.width - minSide) / 2
          const sy = (img.height - minSide) / 2
          ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size)
          setProfile({ profileAvatar: c.toDataURL('image/jpeg', 0.88) })
        }
      }
      img.src = String(reader.result || '')
    }
    reader.readAsDataURL(file)
  }

  return (
    <aside className="flex w-64 shrink-0 flex-col border-r border-[#3E4A44] bg-[#2D3732] text-[#F5F3EE]">
      {/* Góc thương hiệu / Hồ sơ giáo viên (click ảnh hoặc tên để tùy chỉnh) + nút ẩn thanh bên trái */}
      <div className="border-b border-[#3E4A44] bg-[#232B27]/60 px-2.5 py-2.5">
        <div className="flex items-center gap-2">
          <input
            ref={avatarInputRef}
            type="file"
            accept="image/*"
            onChange={handlePickAvatar}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => avatarInputRef.current?.click()}
            title="Bấm để đổi ảnh đại diện"
            className="group relative h-9 w-9 shrink-0 overflow-hidden rounded-full border-2 border-[#C8925A] shadow-sm"
          >
            <img
              src={profileAvatar || './brand-cat.png'}
              alt={profileName}
              className="h-full w-full object-cover"
            />
            <span className="absolute inset-0 flex items-center justify-center bg-black/50 opacity-0 transition group-hover:opacity-100">
              <Camera size={14} className="text-[#F5F3EE]" />
            </span>
          </button>

          {editingProfile ? (
            <div className="min-w-0 flex-1 space-y-1">
              <input
                autoFocus
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    setProfile({
                      profileName: nameDraft.trim() || 'Inactive Chemist',
                      profileSubtitle: subDraft.trim(),
                    })
                    setEditingProfile(false)
                  } else if (e.key === 'Escape') {
                    setEditingProfile(false)
                  }
                }}
                placeholder="Tên hiển thị..."
                className="w-full rounded border border-[#C8925A] bg-[#232B27] px-1.5 py-0.5 text-xs font-semibold text-[#F5F3EE] outline-none"
              />
              <div className="flex items-center gap-1">
                <input
                  value={subDraft}
                  onChange={(e) => setSubDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      setProfile({
                        profileName: nameDraft.trim() || 'Inactive Chemist',
                        profileSubtitle: subDraft.trim(),
                      })
                      setEditingProfile(false)
                    } else if (e.key === 'Escape') {
                      setEditingProfile(false)
                    }
                  }}
                  placeholder="Dòng phụ..."
                  className="min-w-0 flex-1 rounded border border-[#3E4A44] bg-[#232B27] px-1.5 py-0.5 text-[10px] text-[#C8925A] outline-none focus:border-[#C8925A]"
                />
                <button
                  type="button"
                  onClick={() => {
                    setProfile({
                      profileName: nameDraft.trim() || 'Inactive Chemist',
                      profileSubtitle: subDraft.trim(),
                    })
                    setEditingProfile(false)
                  }}
                  title="Lưu tên"
                  className="rounded bg-[#4E9A6F] p-0.5 text-[#F5F3EE]"
                >
                  <Check size={12} />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    resetProfile()
                    setEditingProfile(false)
                  }}
                  title="Khôi phục ảnh & tên mặc định"
                  className="rounded p-0.5 text-[#B9C0BC] hover:bg-[#3E4A44]"
                >
                  <RotateCcw size={11} />
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                setNameDraft(profileName)
                setSubDraft(profileSubtitle)
                setEditingProfile(true)
              }}
              title="Bấm để đổi tên hiển thị"
              className="group min-w-0 flex-1 text-left"
            >
              <div className="flex items-center gap-1 truncate text-sm font-bold tracking-tight text-[#F5F3EE]">
                <span className="truncate">{profileName}</span>
                <Pencil size={10} className="shrink-0 text-[#B9C0BC] opacity-0 transition group-hover:opacity-100" />
              </div>
              {profileSubtitle && (
                <div className="truncate text-[10px] text-[#C8925A]">{profileSubtitle}</div>
              )}
            </button>
          )}

          <div className="flex shrink-0 items-center gap-0.5">
            <button
              onClick={() => {
                setShowSettings(true)
                void handleCheckBackend()
              }}
              title="Cài đặt Model Gemini & Hệ thống Python"
              className="rounded-lg p-1.5 text-[#B9C0BC] transition hover:bg-[#3E4A44] hover:text-[#F5F3EE]"
            >
              <Settings size={14} />
            </button>
            <button
              type="button"
              onClick={toggleSidebar}
              title="Thu gọn thanh bên trái"
              className="rounded-lg p-1.5 text-[#B9C0BC] transition hover:bg-[#3E4A44] hover:text-[#C8925A]"
            >
              <ChevronLeft size={15} />
            </button>
          </div>
        </div>
      </div>

      {/* Khu vực quản lý nhiều Notebook (Sổ tay) */}
      <div className="border-b border-[#3E4A44] px-3 py-2.5">
        <div className="mb-1.5 flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#B9C0BC]">
            <BookOpen size={13} className="text-[#C8925A]" /> Sổ tay ({notebooks.length})
          </span>
          <div className="flex items-center gap-0.5">
            <button
              onClick={() => {
                createNotebook()
                setConfirmDeleteNb(false)
              }}
              title="Tạo sổ tay mới"
              className="rounded p-1 text-[#B9C0BC] hover:bg-[#3E4A44] hover:text-[#F5F3EE]"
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
              className="rounded p-1 text-[#B9C0BC] hover:bg-[#3E4A44] hover:text-[#F5F3EE]"
            >
              <Pencil size={13} />
            </button>
            <button
              onClick={() => setConfirmDeleteNb((v) => !v)}
              title={notebooks.length <= 1 ? 'Làm mới sổ tay hiện tại' : 'Xóa sổ tay đang mở'}
              className="rounded p-1 text-[#B9C0BC] hover:bg-[#B83227]/30 hover:text-[#F5F3EE]"
            >
              <Trash2 size={13} />
            </button>
            <button
              onClick={openExportPdfModal}
              disabled={busy !== null}
              title="Xuất trang hiện tại hoặc sổ tay ra file PDF"
              className="rounded p-1 text-[#B9C0BC] hover:bg-[#3E4A44] hover:text-[#C8925A] disabled:opacity-50"
            >
              {busy === 'export-pdf' ? <Loader2 size={13} className="animate-spin" /> : <FileDown size={13} />}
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
              className="w-full rounded border border-[#C8925A] bg-[#232B27] px-2 py-1 text-xs text-[#F5F3EE] outline-none"
            />
          </div>
        ) : (
          <select
            value={activeNotebookId}
            onChange={(e) => {
              selectNotebook(e.target.value)
              setConfirmDeleteNb(false)
            }}
            className="w-full rounded-md border border-[#3E4A44] bg-[#232B27] px-2 py-1.5 text-xs font-medium text-[#F5F3EE] outline-none focus:border-[#C8925A]"
          >
            {notebooks.map((nb) => (
              <option key={nb.id} value={nb.id}>
                {nb.name} ({nb.pages.length} trang)
              </option>
            ))}
          </select>
        )}

        {confirmDeleteNb && activeNotebook && (
          <div className="mt-1.5 flex items-center justify-between gap-1 rounded border border-[#B83227]/60 bg-[#B83227]/20 px-2 py-1 text-[11px] text-[#F5F3EE]">
            <span className="truncate">
              {notebooks.length <= 1 ? 'Xóa sạch sổ tay?' : `Xóa "${activeNotebook.name}"?`}
            </span>
            <div className="flex shrink-0 items-center gap-1">
              <button
                onClick={() => {
                  deleteNotebook(activeNotebook.id)
                  setConfirmDeleteNb(false)
                }}
                className="rounded bg-[#B83227] px-1.5 py-0.5 text-[10px] font-medium text-[#F5F3EE] hover:bg-[#99261D]"
              >
                Xóa
              </button>
              <button
                onClick={() => setConfirmDeleteNb(false)}
                className="rounded border border-[#3E4A44] bg-[#232B27] px-1.5 py-0.5 text-[10px] text-[#B9C0BC] hover:text-[#F5F3EE]"
              >
                Hủy
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="px-4 py-2 text-[11px] font-semibold uppercase tracking-wide text-[#B9C0BC]">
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
                className="w-full rounded border border-[#C8925A] bg-[#232B27] px-2.5 py-1.5 text-sm text-[#F5F3EE] outline-none"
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
                  className={`flex min-w-0 flex-1 items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-sm transition ${
                    p.id === currentPageId
                      ? 'bg-[#3E4A44] font-medium text-[#F5F3EE] ring-1 ring-[#C8925A]/50'
                      : 'text-[#B9C0BC] hover:bg-[#3E4A44]/60 hover:text-[#F5F3EE]'
                  }`}
                >
                  <FileText size={15} className={`shrink-0 ${p.id === currentPageId ? 'text-[#C8925A]' : ''}`} />
                  <span className="truncate">{p.title}</span>
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation()
                    deletePage(p.id)
                  }}
                  title={pages.length <= 1 ? 'Làm trắng trang hiện tại' : `Xóa ${p.title}`}
                  className="rounded p-1 text-[#B9C0BC] opacity-0 transition hover:bg-[#B83227]/30 hover:text-[#F5F3EE] group-hover:opacity-100"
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
          className={`mx-3 mb-2 rounded-lg border px-2.5 py-2 text-[11px] ${
            statusMsg.kind === 'ok'
              ? 'border-[#4E9A6F]/50 bg-[#4E9A6F]/15 text-[#F5F3EE]'
              : 'border-[#B83227]/60 bg-[#B83227]/20 text-[#F5F3EE]'
          }`}
        >
          <div className="flex items-start justify-between gap-1">
            <span>{statusMsg.text}</span>
            <button onClick={() => setStatusMsg(null)} className="shrink-0 opacity-70 hover:opacity-100">
              <X size={12} />
            </button>
          </div>
          {statusMsg.filePath && (
            <button
              onClick={() => void window.desktop?.openFile?.(statusMsg.filePath!)}
              className="mt-1.5 inline-flex items-center gap-1 rounded bg-[#4E9A6F] px-2 py-0.5 text-[11px] font-medium text-[#F5F3EE] hover:bg-[#41825d]"
            >
              <ExternalLink size={11} /> {statusMsg.openLabel ?? 'Mở file Word'}
            </button>
          )}
          {statusMsg.solveAiTarget && (
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void handleSolveExamWithAi(statusMsg.solveAiTarget!)}
              className="mt-1.5 flex w-full items-center justify-center gap-1 rounded bg-[#B83227] px-2 py-1 text-[11px] font-medium text-[#F5F3EE] transition hover:bg-[#99261D] disabled:opacity-50"
            >
              {busy === 'ans' ? <Loader2 size={11} className="animate-spin" /> : <ListChecks size={11} />}
              Nhờ Gemini AI tự giải &amp; tạo đáp án
            </button>
          )}
        </div>
      )}

      <div className="space-y-2 border-t border-[#3E4A44] p-3">
        <button
          onClick={addPage}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#3E4A44] bg-[#232B27] px-3 py-2 text-sm font-medium text-[#F5F3EE] transition hover:border-[#C8925A] hover:bg-[#3E4A44]"
        >
          <Plus size={16} className="text-[#C8925A]" /> Thêm trang mới
        </button>
        <button
          onClick={() => void handleImportPdf()}
          disabled={busy !== null}
          title="Cắt từng câu hỏi từ PDF bằng PyMuPDF + chừa khoảng trắng giảng bài"
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#3E4A44] bg-[#232B27] px-3 py-2 text-sm font-medium text-[#F5F3EE] transition hover:border-[#C8925A] hover:bg-[#3E4A44] disabled:opacity-50"
        >
          {busy === 'pdf' ? <Loader2 size={16} className="animate-spin" /> : <FileUp size={16} className="text-[#C8925A]" />}
          Import PDF
        </button>
        <button
          onClick={() => void handleOcrToWord()}
          disabled={busy !== null}
          title="OCR 1 file PDF hoặc nhiều ảnh sang 1 file Word (.docx) chuẩn Times New Roman 12pt + OMML"
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#B83227] px-3 py-2 text-sm font-medium text-[#F5F3EE] shadow-sm transition hover:bg-[#99261D] active:bg-[#7F1F18] disabled:opacity-50"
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
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#3E4A44] bg-transparent px-3 py-1.5 text-xs font-medium text-[#B9C0BC] transition hover:bg-[#3E4A44] hover:text-[#F5F3EE] disabled:opacity-50"
        >
          {busy === 'ans' ? <Loader2 size={14} className="animate-spin" /> : <ListChecks size={14} />}
          {busy === 'ans' && answersProgress
            ? `Đang giải ${answersProgress.current}/${answersProgress.total}...`
            : 'Bóc tách đáp án'}
        </button>

        {/* Hiển thị rõ phiên bản hiện tại ở chân Sidebar — bấm để mở Cài đặt & Kiểm tra cập nhật */}
        <button
          type="button"
          onClick={() => {
            setShowSettings(true)
            void handleCheckBackend()
          }}
          title="Xem phiên bản hiện tại & kiểm tra bản cập nhật mới"
          className="flex w-full items-center justify-between rounded-md border border-[#3E4A44]/60 bg-[#232B27]/70 px-2.5 py-1 text-[11px] text-[#B9C0BC] transition hover:border-[#C8925A]/70 hover:text-[#F5F3EE]"
        >
          <span>
            Phiên bản <strong className="font-mono text-[#C8925A]">v{appVersion}</strong>
          </span>
          <span className="text-[10px] text-[#4E9A6F]">
            {updateState.state === 'available'
              ? `Có v${updateState.version}`
              : updateState.state === 'downloaded'
                ? 'Sẵn sàng cài'
                : 'Cập nhật ⚙'}
          </span>
        </button>
      </div>

      {/* Modal sắp xếp nhiều ảnh trước khi OCR gộp vào 1 file Word (.docx) */}
      {ocrQueue && (
        <DraggableModal
          onClose={() => setOcrQueue(null)}
          title={
            <>
              <ScanText size={16} className="shrink-0 text-[#C8925A]" />
              <span>Sắp xếp ảnh OCR ({ocrQueue.length} file)</span>
            </>
          }
        >

            <p className="mb-2 text-[11px] text-[#B9C0BC]">
              Các ảnh sẽ được OCR tuần tự theo thứ tự từ trên xuống dưới và gộp chung vào <strong className="text-[#F5F3EE]">1 file Word (.docx)</strong> duy nhất.
            </p>

            <div className="flex-1 space-y-1.5 overflow-y-auto pr-1">
              {ocrQueue.map((item, idx) => (
                <div
                  key={`${item.filePath}_${idx}`}
                  className="flex items-center gap-2 rounded-lg border border-[#3E4A44] bg-[#232B27] p-1.5"
                >
                  <span className="w-5 text-center font-mono text-[11px] font-semibold text-[#C8925A]">
                    {idx + 1}
                  </span>
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded border border-[#3E4A44] bg-white">
                    {item.thumbnailDataURL ? (
                      <img src={item.thumbnailDataURL} alt={item.fileName} className="h-full w-full object-cover" />
                    ) : (
                      <ImageIcon size={16} className="text-slate-400" />
                    )}
                  </div>
                  <span className="min-w-0 flex-1 truncate text-xs font-medium text-[#F5F3EE]" title={item.fileName}>
                    {item.fileName}
                  </span>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveOcrItem(idx, -1)}
                      title="Đưa lên"
                      className="rounded p-1 text-[#B9C0BC] hover:bg-[#3E4A44] hover:text-[#F5F3EE] disabled:opacity-30"
                    >
                      <ArrowUp size={13} />
                    </button>
                    <button
                      type="button"
                      disabled={idx === ocrQueue.length - 1}
                      onClick={() => moveOcrItem(idx, 1)}
                      title="Đưa xuống"
                      className="rounded p-1 text-[#B9C0BC] hover:bg-[#3E4A44] hover:text-[#F5F3EE] disabled:opacity-30"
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
                      className="rounded p-1 text-[#B9C0BC] hover:bg-[#B83227]/30 hover:text-[#F5F3EE]"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#3E4A44] pt-2.5">
              <button
                type="button"
                onClick={() => void handleAddMoreOcrFiles()}
                className="flex items-center gap-1 rounded-md border border-[#3E4A44] bg-[#232B27] px-2.5 py-1.5 text-xs font-medium text-[#F5F3EE] hover:bg-[#3E4A44]"
              >
                <Plus size={13} /> Thêm ảnh
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setOcrQueue(null)}
                  className="rounded-md border border-[#3E4A44] px-3 py-1.5 text-xs font-medium text-[#B9C0BC] hover:bg-[#3E4A44] hover:text-[#F5F3EE]"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  onClick={() => void runOcrFiles(ocrQueue.map((i) => i.filePath))}
                  disabled={ocrQueue.length === 0}
                  className="rounded-md bg-[#B83227] px-3.5 py-1.5 text-xs font-medium text-[#F5F3EE] hover:bg-[#99261D] active:bg-[#7F1F18] disabled:opacity-50"
                >
                  Bắt đầu OCR ({ocrQueue.length} ảnh)
                </button>
              </div>
            </div>
        </DraggableModal>
      )}

      {/* Modal tùy chọn Import PDF (có thể kéo di chuyển tự do) */}
      {importPdfDialog && (
        <DraggableModal
          onClose={() => setImportPdfDialog(null)}
          title={
            <>
              <FileUp size={16} className="shrink-0 text-[#C8925A]" />
              <span>Tùy chọn Nhập PDF</span>
            </>
          }
        >
            <div className="mb-3 truncate rounded-md border border-[#3E4A44] bg-[#232B27] px-2.5 py-1.5 text-xs text-[#B9C0BC]">
              File: <strong className="text-[#F5F3EE]">{importPdfDialog.fileName}.pdf</strong>
            </div>

            <div className="space-y-3 overflow-y-auto text-xs text-[#F5F3EE]">
              <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-[#C8925A]/60 bg-[#232B27] p-2">
                <input
                  type="checkbox"
                  checked={importPdfDialog.fullResolution}
                  onChange={(e) =>
                    setImportPdfDialog((prev) =>
                      prev
                        ? {
                            ...prev,
                            fullResolution: e.target.checked,
                            addQuestionGaps: e.target.checked ? false : prev.addQuestionGaps,
                          }
                        : null,
                    )
                  }
                  className="mt-0.5 h-3.5 w-3.5 accent-[#B83227]"
                />
                <span>
                  <strong className="block text-[#C8925A]">Chế độ PDF Full Resolution (khóa gọn trong trang A4)</strong>
                  <span className="text-[11px] text-[#B9C0BC]">
                    Hiển thị nguyên bản độ phân giải cao. Chỉ viết và vẽ trực tiếp bên trong các trang PDF A4, <strong>không mở rộng khoảng bảng xung quanh</strong>.
                  </span>
                </span>
              </label>

              {!importPdfDialog.fullResolution && (
                <>
                  <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-[#3E4A44] bg-[#232B27] p-2">
                    <input
                      type="checkbox"
                      checked={importPdfDialog.autoDetect}
                      onChange={(e) =>
                        setImportPdfDialog((prev) => (prev ? { ...prev, autoDetect: e.target.checked } : null))
                      }
                      className="mt-0.5 h-3.5 w-3.5 accent-[#B83227]"
                    />
                    <span>
                      <strong className="block text-[#F5F3EE]">Tự động nhận diện PDF tài liệu thường</strong>
                      <span className="text-[11px] text-[#B9C0BC]">
                        Nếu là PDF sách, bài giảng, Google / Cốc Cốc / WPS PDF (không phải đề thi có Câu 1, Câu 2...) sẽ tự nhập nguyên bản, <strong>không thêm khoảng trắng</strong> và <strong>không bóc đáp án</strong>.
                      </span>
                    </span>
                  </label>

                  <label className="flex cursor-pointer items-start gap-2">
                    <input
                      type="checkbox"
                      checked={importPdfDialog.addQuestionGaps}
                      onChange={(e) =>
                        setImportPdfDialog((prev) => (prev ? { ...prev, addQuestionGaps: e.target.checked } : null))
                      }
                      className="mt-0.5 h-3.5 w-3.5 accent-[#B83227]"
                    />
                    <span>
                      <strong className="block text-[#F5F3EE]">Tự động thêm khoảng trắng giữa các câu hỏi</strong>
                      <span className="text-[11px] text-[#B9C0BC]">
                        Cắt theo từng câu để chừa khoảng trống viết lời giải tay. Tắt để ghép khít nguyên trang gốc.
                      </span>
                    </span>
                  </label>

                  {importPdfDialog.addQuestionGaps && (
                    <div className="ml-5 space-y-2 rounded-lg border border-[#3E4A44] bg-[#232B27] px-2.5 py-2">
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] text-[#B9C0BC]">Mặc định (px):</span>
                        <div className="flex items-center gap-1">
                          {[100, 140, 200, 320].map((v) => (
                            <button
                              key={v}
                              type="button"
                              onClick={() =>
                                setImportPdfDialog((prev) => (prev ? { ...prev, questionGapPx: v } : null))
                              }
                              className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${
                                importPdfDialog.questionGapPx === v
                                  ? 'bg-[#B83227] text-[#F5F3EE]'
                                  : 'border border-[#3E4A44] bg-[#2D3732] text-[#B9C0BC] hover:bg-[#3E4A44] hover:text-[#F5F3EE]'
                              }`}
                            >
                              {v}
                            </button>
                          ))}
                        </div>
                        <input
                          type="number"
                          min={0}
                          step={20}
                          value={importPdfDialog.questionGapPx}
                          onChange={(e) =>
                            setImportPdfDialog((prev) =>
                              prev ? { ...prev, questionGapPx: Math.max(0, Number(e.target.value) || 0) } : null,
                            )
                          }
                          title="Nhập số pixel tùy ý (không giới hạn)"
                          className="ml-auto w-16 rounded border border-[#3E4A44] bg-[#2D3732] px-2 py-0.5 text-right text-xs text-[#F5F3EE] outline-none focus:border-[#C8925A]"
                        />
                      </div>

                      <label className="flex cursor-pointer items-center gap-2 border-t border-[#3E4A44]/70 pt-1.5 text-[11px]">
                        <input
                          type="checkbox"
                          checked={importPdfDialog.customPerPartGaps}
                          onChange={(e) =>
                            setImportPdfDialog((prev) =>
                              prev ? { ...prev, customPerPartGaps: e.target.checked } : null,
                            )
                          }
                          className="h-3.5 w-3.5 accent-[#B83227]"
                        />
                        <span className="font-medium text-[#C8925A]">
                          Tùy chỉnh riêng cho đề 3 phần (Phần I / II / III)
                        </span>
                      </label>

                      {importPdfDialog.customPerPartGaps && (
                        <div className="grid grid-cols-3 gap-1.5 pt-0.5">
                          <label className="block">
                            <span className="mb-0.5 block text-[10px] text-[#B9C0BC]">Phần I (TN)</span>
                            <input
                              type="number"
                              min={0}
                              step={20}
                              value={importPdfDialog.gapPart1Px}
                              onChange={(e) =>
                                setImportPdfDialog((prev) =>
                                  prev ? { ...prev, gapPart1Px: Math.max(0, Number(e.target.value) || 0) } : null,
                                )
                              }
                              className="w-full rounded border border-[#3E4A44] bg-[#2D3732] px-2 py-1 text-right text-xs text-[#F5F3EE] outline-none focus:border-[#C8925A]"
                            />
                          </label>
                          <label className="block">
                            <span className="mb-0.5 block text-[10px] text-[#B9C0BC]">Phần II (Đ/S)</span>
                            <input
                              type="number"
                              min={0}
                              step={20}
                              value={importPdfDialog.gapPart2Px}
                              onChange={(e) =>
                                setImportPdfDialog((prev) =>
                                  prev ? { ...prev, gapPart2Px: Math.max(0, Number(e.target.value) || 0) } : null,
                                )
                              }
                              className="w-full rounded border border-[#3E4A44] bg-[#2D3732] px-2 py-1 text-right text-xs text-[#F5F3EE] outline-none focus:border-[#C8925A]"
                            />
                          </label>
                          <label className="block">
                            <span className="mb-0.5 block text-[10px] text-[#B9C0BC]">Phần III (TLN)</span>
                            <input
                              type="number"
                              min={0}
                              step={20}
                              value={importPdfDialog.gapPart3Px}
                              onChange={(e) =>
                                setImportPdfDialog((prev) =>
                                  prev ? { ...prev, gapPart3Px: Math.max(0, Number(e.target.value) || 0) } : null,
                                )
                              }
                              className="w-full rounded border border-[#3E4A44] bg-[#2D3732] px-2 py-1 text-right text-xs text-[#F5F3EE] outline-none focus:border-[#C8925A]"
                            />
                          </label>
                        </div>
                      )}
                    </div>
                  )}

                  <label className="flex cursor-pointer items-start gap-2">
                    <input
                      type="checkbox"
                      checked={importPdfDialog.extractAnswers}
                      onChange={(e) =>
                        setImportPdfDialog((prev) => (prev ? { ...prev, extractAnswers: e.target.checked } : null))
                      }
                      className="mt-0.5 h-3.5 w-3.5 accent-[#B83227]"
                    />
                    <span>
                      <strong className="block text-[#F5F3EE]">Tự động bóc tách &amp; hỏi xuất đáp án (.docx)</strong>
                      <span className="text-[11px] text-[#B9C0BC]">
                        {importPdfDialog.extractAnswers
                          ? 'Nếu đề có bảng đáp án sẽ hỏi xác nhận trước khi xuất file Word riêng.'
                          : 'Tắt bước gọi Gemini — import siêu nhanh và 100% offline.'}
                      </span>
                    </span>
                  </label>
                </>
              )}
            </div>

            <div className="mt-4 flex justify-end gap-2 border-t border-[#3E4A44] pt-2.5">
              <button
                onClick={() => setImportPdfDialog(null)}
                className="rounded-md border border-[#3E4A44] px-3 py-1.5 text-xs font-medium text-[#B9C0BC] hover:bg-[#3E4A44] hover:text-[#F5F3EE]"
              >
                Hủy
              </button>
              <button
                onClick={() => void runImportPdf(importPdfDialog)}
                className="rounded-md bg-[#B83227] px-4 py-1.5 text-xs font-medium text-[#F5F3EE] hover:bg-[#99261D] active:bg-[#7F1F18]"
              >
                Bắt đầu nhập PDF
              </button>
            </div>
        </DraggableModal>
      )}

      {/* Modal Xuất 1 / nhiều / toàn bộ trang Notebook sang PDF (có thể kéo di chuyển) */}
      {exportPdfDialog && (
        <DraggableModal
          onClose={() => setExportPdfDialog(null)}
          title={
            <>
              <FileDown size={16} className="shrink-0 text-[#C8925A]" />
              <span>Xuất Sổ tay sang PDF</span>
            </>
          }
        >

            <div className="space-y-3 overflow-y-auto text-xs text-[#F5F3EE]">
              {(() => {
                const curPage = pages.find((p) => p.id === currentPageId)
                const canOverwrite = Boolean(
                  curPage?.sourcePdfPath &&
                    curPage.hasWhiteMargin === false &&
                    (curPage.sourcePdfPages?.length ?? 0) > 0,
                )
                if (!canOverwrite) return null
                return (
                  <div className="rounded-lg border border-[#C8925A]/60 bg-[#232B27] p-2.5">
                    <div className="mb-1 text-[11px] font-semibold text-[#C8925A]">
                      Trang này được Import nguyên bản từ PDF gốc
                    </div>
                    <p className="mb-2 truncate text-[11px] text-[#B9C0BC]" title={curPage?.sourcePdfPath}>
                      {curPage?.sourcePdfPath}
                    </p>
                    <button
                      type="button"
                      onClick={() => void handleOverwriteOriginalPdf()}
                      className="w-full rounded-md bg-[#B83227] px-3 py-1.5 text-xs font-medium text-[#F5F3EE] transition hover:bg-[#99261D]"
                    >
                      Lưu đè trực tiếp vào file PDF gốc
                    </button>
                  </div>
                )
              })()}

              <div className="space-y-1.5">
                <div className="font-semibold text-[#C8925A]">Hoặc xuất ra file PDF mới:</div>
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
                      className="accent-[#B83227]"
                    />
                    <span>{opt.label}</span>
                  </label>
                ))}
              </div>

              {exportPdfDialog.scope === 'custom' && (
                <div className="rounded-lg border border-[#3E4A44] bg-[#232B27] p-2">
                  <div className="mb-1.5 flex items-center justify-between text-[11px]">
                    <span className="font-medium text-[#B9C0BC]">
                      Đã chọn {exportPdfDialog.selectedIds.length}/{pages.length} trang
                    </span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setExportPdfDialog((prev) => (prev ? { ...prev, selectedIds: pages.map((p) => p.id) } : null))
                        }
                        className="text-[#C8925A] hover:underline"
                      >
                        Chọn tất cả
                      </button>
                      <button
                        type="button"
                        onClick={() => setExportPdfDialog((prev) => (prev ? { ...prev, selectedIds: [] } : null))}
                        className="text-[#B9C0BC] hover:underline"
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
                          className="flex cursor-pointer items-center gap-2 rounded bg-[#2D3732] px-2 py-1 hover:bg-[#3E4A44]"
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
                            className="accent-[#B83227]"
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
                <div className="mb-1 font-semibold text-[#C8925A]">Kiểu trang PDF:</div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setExportPdfDialog((prev) => (prev ? { ...prev, pageMode: 'fit' } : null))}
                    className={`rounded-md border px-2.5 py-1.5 text-left text-[11px] ${
                      exportPdfDialog.pageMode === 'fit'
                        ? 'border-[#B83227] bg-[#B83227]/25 font-medium text-[#F5F3EE]'
                        : 'border-[#3E4A44] bg-[#232B27] text-[#B9C0BC] hover:bg-[#3E4A44]'
                    }`}
                  >
                    Vừa nội dung (cuộn dọc)
                  </button>
                  <button
                    type="button"
                    onClick={() => setExportPdfDialog((prev) => (prev ? { ...prev, pageMode: 'a4' } : null))}
                    className={`rounded-md border px-2.5 py-1.5 text-left text-[11px] ${
                      exportPdfDialog.pageMode === 'a4'
                        ? 'border-[#B83227] bg-[#B83227]/25 font-medium text-[#F5F3EE]'
                        : 'border-[#3E4A44] bg-[#232B27] text-[#B9C0BC] hover:bg-[#3E4A44]'
                    }`}
                  >
                    Chia trang in A4 chuẩn
                  </button>
                  <button
                    type="button"
                    onClick={() => setExportPdfDialog((prev) => (prev ? { ...prev, pageMode: 'fullres' } : null))}
                    className={`col-span-2 rounded-md border px-2.5 py-1.5 text-left text-[11px] ${
                      exportPdfDialog.pageMode === 'fullres'
                        ? 'border-[#C8925A] bg-[#B83227]/30 font-medium text-[#F5F3EE]'
                        : 'border-[#3E4A44] bg-[#232B27] text-[#B9C0BC] hover:bg-[#3E4A44]'
                    }`}
                  >
                    <span className="block font-semibold text-[#C8925A]">Full Resolution (Giữ nguyên chất lượng PDF gốc)</span>
                    <span className="text-[10px] text-[#B9C0BC]">
                      Giữ nguyên 100% độ phân giải &amp; kích thước trang A4 gốc của file PDF, ghép nét viết tay sắc nét 3×.
                    </span>
                  </button>
                </div>
              </div>

              <div>
                <label className="mb-1 block font-semibold text-[#C8925A]">Tên file mặc định:</label>
                <input
                  value={exportPdfDialog.fileName}
                  onChange={(e) =>
                    setExportPdfDialog((prev) => (prev ? { ...prev, fileName: e.target.value } : null))
                  }
                  className="w-full rounded-md border border-[#3E4A44] bg-[#232B27] px-2.5 py-1.5 text-xs text-[#F5F3EE] outline-none focus:border-[#C8925A]"
                />
              </div>
            </div>

            <div className="mt-4 flex justify-end gap-2 border-t border-[#3E4A44] pt-2.5">
              <button
                onClick={() => setExportPdfDialog(null)}
                className="rounded-md border border-[#3E4A44] px-3 py-1.5 text-xs font-medium text-[#B9C0BC] hover:bg-[#3E4A44] hover:text-[#F5F3EE]"
              >
                Hủy
              </button>
              <button
                onClick={() => void handleConfirmExportPdf()}
                disabled={exportPdfDialog.scope === 'custom' && exportPdfDialog.selectedIds.length === 0}
                className="rounded-md bg-[#B83227] px-4 py-1.5 text-xs font-medium text-[#F5F3EE] hover:bg-[#99261D] active:bg-[#7F1F18] disabled:opacity-50"
              >
                Xuất PDF
              </button>
            </div>
        </DraggableModal>
      )}

      {/* Modal Cài đặt Gemini API Key & Trạng thái Python Backend (có thể kéo di chuyển) */}
      {showSettings && (
        <DraggableModal
          onClose={() => setShowSettings(false)}
          title={
            <>
              <KeyRound size={16} className="shrink-0 text-[#C8925A]" />
              <span>Cài đặt Hệ thống Python &amp; Gemini API</span>
            </>
          }
        >
            <label className="block text-xs font-medium text-[#F5F3EE]">Gemini API Key (chỉ lưu local trên máy)</label>
            <input
              type="password"
              value={geminiApiKey}
              onChange={(e) => setGeminiApiKey(e.target.value)}
              placeholder="AIza..."
              className="mt-1 w-full rounded-md border border-[#3E4A44] bg-[#232B27] px-3 py-2 text-sm text-[#F5F3EE] placeholder:text-[#B9C0BC]/60 outline-none focus:border-[#C8925A]"
            />
            <label className="mt-3 block text-xs font-medium text-[#F5F3EE]">Model Gemini ưu tiên (OCR &amp; Bóc đáp án)</label>
            <select
              value={geminiModel}
              onChange={(e) => setGeminiModel(e.target.value)}
              className="mt-1 w-full rounded-md border border-[#3E4A44] bg-[#232B27] px-2.5 py-2 text-xs font-medium text-[#F5F3EE] outline-none focus:border-[#C8925A]"
            >
              <option value="gemini-4-carbon">Gemini 4 Carbon (Ưu tiên #1)</option>
              <option value="gemini-helium">Gemini Helium (Ưu tiên #2)</option>
              <option value="gemini-hydrogen">Gemini Hydrogen (Ưu tiên #3)</option>
              <option value="gemini-3.5-flash-lite">Gemini 3.5 Flash-Lite (Dự phòng / Tiết kiệm)</option>
            </select>
            <p className="mt-1 text-[11px] text-[#B9C0BC]">
              Khi model chính quá tải (503/429) hoặc rớt mạng, app tự động retry và fallback lần lượt qua{' '}
              <code className="text-[#C8925A]">gemini-4-carbon → gemini-helium → gemini-hydrogen → gemini-3.5-flash-lite</code>. Import PDF cắt câu
              chạy 100% offline không cần key.
            </p>

            {backendInfo && (
              <div className="mt-3 rounded-lg border border-[#3E4A44] bg-[#232B27] p-2.5 text-xs">
                <div className="font-medium text-[#F5F3EE]">
                  Python: <span className="font-mono text-[#C8925A]">{backendInfo.python}</span>{' '}
                  {backendInfo.ok ? (
                    <span className="text-[#4E9A6F]">· Đủ thư viện</span>
                  ) : (
                    <span className="text-[#C8925A]">· Thiếu thư viện</span>
                  )}
                </div>
                {backendInfo.missing.length > 0 && (
                  <div className="mt-1 text-[11px] text-[#B9C0BC]">
                    Thiếu: <span className="font-mono text-[#F5F3EE]">{backendInfo.missing.join(', ')}</span>
                    <div className="mt-1 rounded bg-[#1A201D] px-2 py-1 font-mono text-[10px] text-[#F5F3EE]">
                      pip install -r python-backend/requirements.txt
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Tự động cập nhật phần mềm qua GitHub Releases */}
            <div className="mt-3 rounded-lg border border-[#3E4A44] bg-[#232B27] p-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="font-medium text-[#F5F3EE]">
                    Phiên bản hiện tại: <span className="font-mono text-[#C8925A]">v{appVersion}</span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#B9C0BC]">
                    {updateState.state === 'checking' && 'Đang kiểm tra bản cập nhật mới...'}
                    {updateState.state === 'not-available' && 'Bạn đang dùng phiên bản mới nhất.'}
                    {updateState.state === 'available' && (
                      <span className="text-[#4E9A6F]">Có bản cập nhật mới v{updateState.version}!</span>
                    )}
                    {updateState.state === 'downloading' &&
                      `Đang tải bản cập nhật (${updateState.percent ?? 0}%)...`}
                    {updateState.state === 'downloaded' && (
                      <span className="text-[#4E9A6F]">
                        Đã tải xong v{updateState.version} — sẵn sàng cài đặt!
                      </span>
                    )}
                    {updateState.state === 'error' && (
                      <span className="text-[#E07A70]">Không kiểm tra được (máy offline hoặc chưa có bản Release).</span>
                    )}
                    {updateState.state === 'idle' && 'Tự động tải gói vá nhỏ (.blockmap) không cần gỡ bản cũ.'}
                  </div>
                </div>
                {updateState.state === 'available' ? (
                  <button
                    type="button"
                    onClick={() => void window.desktop?.downloadUpdate?.()}
                    className="shrink-0 rounded-md bg-[#4E9A6F] px-2.5 py-1.5 text-[11px] font-medium text-[#F5F3EE] hover:bg-[#3f825c]"
                  >
                    Tải về ngay
                  </button>
                ) : updateState.state === 'downloaded' ? (
                  <button
                    type="button"
                    onClick={() => void window.desktop?.installUpdate?.()}
                    className="shrink-0 rounded-md bg-[#B83227] px-2.5 py-1.5 text-[11px] font-medium text-[#F5F3EE] hover:bg-[#99261D]"
                  >
                    Cài &amp; Mở lại
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={updateState.state === 'checking' || updateState.state === 'downloading'}
                    onClick={() => void window.desktop?.checkForUpdates?.()}
                    className="shrink-0 rounded-md border border-[#3E4A44] px-2.5 py-1.5 text-[11px] font-medium text-[#F5F3EE] hover:bg-[#3E4A44] disabled:opacity-50"
                  >
                    Kiểm tra cập nhật
                  </button>
                )}
              </div>
              {updateState.state === 'downloading' && (
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#1A201D]">
                  <div
                    className="h-full bg-[#4E9A6F] transition-all"
                    style={{ width: `${Math.max(4, updateState.percent ?? 0)}%` }}
                  />
                </div>
              )}
            </div>

            <div className="mt-4 flex items-center justify-between gap-2">
              <span className="text-[11px] text-[#B9C0BC]">Inactive Chemist v{appVersion}</span>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => void handleCheckBackend()}
                  className="rounded-md border border-[#3E4A44] px-3 py-1.5 text-xs font-medium text-[#B9C0BC] hover:bg-[#3E4A44] hover:text-[#F5F3EE]"
                >
                  Kiểm tra lại Python
                </button>
                <button
                  onClick={() => setShowSettings(false)}
                  className="rounded-md bg-[#B83227] px-4 py-1.5 text-xs font-medium text-[#F5F3EE] hover:bg-[#99261D] active:bg-[#7F1F18]"
                >
                  Lưu &amp; Đóng
                </button>
              </div>
            </div>
        </DraggableModal>
      )}

      {/* Hộp thoại xác nhận xuất file Word đáp án riêng (có thể kéo di chuyển) */}
      {answerPrompt && (
        <DraggableModal
          onClose={() => setAnswerPrompt(null)}
          title={
            <>
              <ListChecks size={16} className="shrink-0 text-[#C8925A]" />
              <span>{answerPrompt.solvedByAi ? 'Bảng đáp án do Gemini AI giải' : 'Phát hiện bảng đáp án'}</span>
            </>
          }
        >

            <p className="text-xs leading-relaxed text-[#B9C0BC]">
              Đã tìm thấy bảng đáp án cho đề này (
              <strong className="text-[#F5F3EE]">
                {answerPrompt.answers.mcq.length +
                  answerPrompt.answers.true_false.length +
                  answerPrompt.answers.short_answer.length}
              </strong>{' '}
              mục). Bạn có muốn xuất đáp án ra một file Word (<code className="text-[#C8925A]">.docx</code>) riêng không?
            </p>

            <div className="mt-2 flex items-center justify-between text-[11px] text-[#B9C0BC]">
              <span>
                P.I: {answerPrompt.answers.mcq.length} · P.II: {answerPrompt.answers.true_false.length} · P.III:{' '}
                {answerPrompt.answers.short_answer.length}
              </span>
              <button
                onClick={() =>
                  setAnswerPrompt((prev) => (prev ? { ...prev, showDetails: !prev.showDetails } : null))
                }
                className="font-medium text-[#C8925A] hover:underline"
              >
                {answerPrompt.showDetails ? 'Ẩn xem nhanh' : 'Xem nhanh đáp án'}
              </button>
            </div>

            {answerPrompt.showDetails && (
              <div className="mt-2 flex-1 space-y-2.5 overflow-y-auto rounded-lg border border-[#3E4A44] bg-[#232B27] p-2.5 text-xs">
                {answerPrompt.answers.mcq.length > 0 && (
                  <div>
                    <div className="mb-1 font-semibold text-[#C8925A]">
                      Phần I — Trắc nghiệm ({answerPrompt.answers.mcq.length} câu)
                    </div>
                    <div className="grid grid-cols-4 gap-1">
                      {answerPrompt.answers.mcq.map((m, i) => (
                        <div key={i} className="rounded border border-[#3E4A44] bg-[#2D3732] px-1.5 py-0.5 text-center">
                          <span className="text-[#B9C0BC]">{m.question}: </span>
                          <strong className="text-[#F5F3EE]">{m.answer}</strong>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {answerPrompt.answers.true_false.length > 0 && (
                  <div>
                    <div className="mb-1 font-semibold text-[#C8925A]">
                      Phần II — Đúng / Sai ({answerPrompt.answers.true_false.length} câu)
                    </div>
                    <div className="space-y-1">
                      {answerPrompt.answers.true_false.map((tf, i) => {
                        const keys = getTfStatementKeys(tf)
                        return (
                          <div
                            key={i}
                            className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 rounded border border-[#3E4A44] bg-[#2D3732] px-2 py-1"
                          >
                            <strong className="shrink-0 text-[#F5F3EE]">{tf.question}</strong>
                            <span className="font-mono text-[11px] text-[#B9C0BC]">
                              {keys.map((k) => `${k}:${tf[k] ?? ''}`).join(' · ')}
                            </span>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )}

                {answerPrompt.answers.short_answer.length > 0 && (
                  <div>
                    <div className="mb-1 font-semibold text-[#C8925A]">
                      Phần III — Trả lời ngắn ({answerPrompt.answers.short_answer.length} câu)
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      {answerPrompt.answers.short_answer.map((s, i) => (
                        <div key={i} className="rounded border border-[#3E4A44] bg-[#2D3732] px-2 py-0.5">
                          <span className="text-[#B9C0BC]">{s.question}: </span>
                          <strong className="text-[#4E9A6F]">{s.answer}</strong>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="mt-4 flex items-center justify-end gap-2 border-t border-[#3E4A44] pt-2.5">
              <button
                onClick={() => void handleCopyAnswers()}
                className="mr-auto flex items-center gap-1 rounded-md border border-[#3E4A44] bg-[#232B27] px-2.5 py-1.5 text-xs font-medium text-[#F5F3EE] hover:bg-[#3E4A44]"
              >
                {answersCopied ? <Check size={13} className="text-[#4E9A6F]" /> : <Copy size={13} />}
                Sao chép
              </button>
              <button
                onClick={() => setAnswerPrompt(null)}
                disabled={busy === 'export-ans'}
                className="rounded-md border border-[#3E4A44] px-3 py-1.5 text-xs font-medium text-[#B9C0BC] hover:bg-[#3E4A44] hover:text-[#F5F3EE] disabled:opacity-50"
              >
                Để sau / Đóng
              </button>
              <button
                onClick={() => void handleExportAnswersDocx()}
                disabled={busy === 'export-ans'}
                className="flex items-center gap-1.5 rounded-md bg-[#B83227] px-3.5 py-1.5 text-xs font-medium text-[#F5F3EE] hover:bg-[#99261D] active:bg-[#7F1F18] disabled:opacity-50"
              >
                {busy === 'export-ans' && <Loader2 size={13} className="animate-spin" />}
                Xuất đáp án (.docx)
              </button>
            </div>
        </DraggableModal>
      )}

      {/* Banner thông báo cập nhật gọn góc dưới phải khi phát hiện bản mới trên GitHub Releases */}
      {!updateBannerDismissed &&
        (updateState.state === 'available' ||
          updateState.state === 'downloading' ||
          updateState.state === 'downloaded') && (
          <div className="fixed right-4 bottom-4 z-[80] w-72 rounded-xl border border-[#C8925A]/70 bg-[#2D3732] p-3 text-xs text-[#F5F3EE] shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <div className="font-semibold text-[#C8925A]">
                {updateState.state === 'downloaded'
                  ? `Sẵn sàng nâng cấp v${updateState.version}`
                  : updateState.state === 'downloading'
                    ? `Đang tải bản cập nhật (${updateState.percent ?? 0}%)`
                    : `Có bản mới: v${updateState.version}`}
              </div>
              <button
                type="button"
                onClick={() => setUpdateBannerDismissed(true)}
                className="text-[#B9C0BC] hover:text-[#F5F3EE]"
                title="Ẩn thông báo"
              >
                <X size={13} />
              </button>
            </div>
            {updateState.state === 'downloading' ? (
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#232B27]">
                <div
                  className="h-full bg-[#4E9A6F] transition-all"
                  style={{ width: `${Math.max(4, updateState.percent ?? 0)}%` }}
                />
              </div>
            ) : (
              <div className="mt-2 flex items-center justify-end gap-2">
                {updateState.state === 'available' && (
                  <button
                    type="button"
                    onClick={() => void window.desktop?.downloadUpdate?.()}
                    className="rounded-md bg-[#4E9A6F] px-3 py-1 text-[11px] font-medium text-[#F5F3EE] hover:bg-[#3f825c]"
                  >
                    Tải bản cập nhật
                  </button>
                )}
                {updateState.state === 'downloaded' && (
                  <button
                    type="button"
                    onClick={() => void window.desktop?.installUpdate?.()}
                    className="rounded-md bg-[#B83227] px-3 py-1 text-[11px] font-medium text-[#F5F3EE] hover:bg-[#99261D]"
                  >
                    Nâng cấp &amp; Khởi động lại
                  </button>
                )}
              </div>
            )}
          </div>
        )}
    </aside>
  )
}

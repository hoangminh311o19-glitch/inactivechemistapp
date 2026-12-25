import { contextBridge, ipcRenderer } from 'electron'

export interface ImportedBoardPage {
  title: string
  kind?: 'header' | 'section' | 'question' | 'continuation' | 'page'
  pageNumber: number
  dataURL: string
  width: number
  height: number
  displayWidth?: number
  displayHeight?: number
  y?: number
}

export interface ExtractedAnswers {
  mcq: { question: string; answer: string }[]
  true_false: { question: string; a: string; b: string; c: string; d: string }[]
  short_answer: { question: string; answer: string }[]
}

// Cầu nối an toàn main <-> renderer (Word Clipboard + Python Backend Import PDF / OCR to Word / Bóc tách đáp án).
contextBridge.exposeInMainWorld('desktop', {
  platform: process.platform,
  writeChemWord: (payload: { pngBytes: Uint8Array; svgText: string; html: string }): Promise<boolean> =>
    ipcRenderer.invoke('chem-clipboard:write-word', payload),
  readChemClipboard: (): Promise<{ pngList: Uint8Array[]; svgList: string[]; text: string }> =>
    ipcRenderer.invoke('chem-clipboard:read'),
  checkBackend: (): Promise<{ ok: boolean; python: string; packages: Record<string, boolean>; missing: string[] }> =>
    ipcRenderer.invoke('backend:check'),
  pickPdf: (): Promise<{ canceled?: boolean; filePath?: string; fileName?: string }> =>
    ipcRenderer.invoke('backend:pick-pdf'),
  readFileBytes: (filePath: string): Promise<Uint8Array> =>
    ipcRenderer.invoke('backend:read-file-bytes', filePath),
  importPdf: (opts?: {
    inputPath?: string
    extractAnswers?: boolean
    useGemini?: boolean
    apiKey?: string
    model?: string
    gapPx?: number
    gapPart1Px?: number
    gapPart2Px?: number
    gapPart3Px?: number
    autoDetect?: boolean
    fullResolution?: boolean
  }): Promise<{
    canceled?: boolean
    ok?: boolean
    fileName?: string
    isExam?: boolean
    pages?: ImportedBoardPage[]
    answers?: ExtractedAnswers
    answerKey?: ExtractedAnswers | null
    warning?: string
  }> => ipcRenderer.invoke('backend:import-pdf', opts),
  exportPagesToPdf: (opts: {
    images: string[]
    defaultName?: string
    pageMode?: 'fit' | 'a4'
  }): Promise<{
    canceled?: boolean
    ok?: boolean
    outputPath?: string
    pageCount?: number
  }> => ipcRenderer.invoke('backend:export-pdf', opts),
  overwritePdf: (opts: {
    sourcePdfPath: string
    overlays: { pageIndex: number; dataURL: string }[]
  }): Promise<{
    ok?: boolean
    outputPath?: string
    updatedPages?: number
  }> => ipcRenderer.invoke('backend:overwrite-pdf', opts),
  exportPdfFullResolution: (opts: {
    sourcePdfPath: string
    overlays: { pageIndex: number; dataURL: string }[]
    defaultName?: string
  }): Promise<{
    canceled?: boolean
    ok?: boolean
    outputPath?: string
    pageCount?: number
  }> => ipcRenderer.invoke('backend:export-pdf-fullres', opts),
  pickOcrFiles: (): Promise<{
    canceled?: boolean
    files: { filePath: string; fileName: string; isPdf: boolean; thumbnailDataURL?: string }[]
  }> => ipcRenderer.invoke('backend:pick-ocr-files'),
  ocrToWord: (opts?: { inputPaths?: string[]; apiKey?: string; model?: string }): Promise<{
    canceled?: boolean
    ok?: boolean
    outputPath?: string
    questionCount?: number
    figureCount?: number
    totalInputs?: number
    failedPages?: string[]
  }> => ipcRenderer.invoke('backend:ocr-word', opts),
  onOcrProgress: (cb: (data: { current: number; total: number; label?: string }) => void): (() => void) => {
    const handler = (_ev: unknown, data: { current: number; total: number; label?: string }) => cb(data)
    ipcRenderer.on('ocr:progress', handler)
    return () => ipcRenderer.removeListener('ocr:progress', handler)
  },
  onAnswersProgress: (cb: (data: { current: number; total: number; label?: string }) => void): (() => void) => {
    const handler = (_ev: unknown, data: { current: number; total: number; label?: string }) => cb(data)
    ipcRenderer.on('answers:progress', handler)
    return () => ipcRenderer.removeListener('answers:progress', handler)
  },
  extractAnswers: (opts?: {
    inputPath?: string
    useGemini?: boolean
    solveWithAi?: boolean
    apiKey?: string
    model?: string
  }): Promise<{
    canceled?: boolean
    ok?: boolean
    filePath?: string
    fileName?: string
    solvedByAi?: boolean
    warning?: string
    answers?: ExtractedAnswers
  }> => ipcRenderer.invoke('backend:extract-answers', opts),
  exportAnswersDocx: (opts: { answers: ExtractedAnswers; defaultName?: string }): Promise<{
    canceled?: boolean
    ok?: boolean
    outputPath?: string
    totalAnswers?: number
  }> => ipcRenderer.invoke('backend:export-answers-docx', opts),
  openFile: (filePath: string): Promise<string> => ipcRenderer.invoke('backend:open-file', filePath),
  listLabware: (): Promise<{
    reshiki: { id: string; name: string; category: string; mimeType: string; width: number; height: number; dataURL: string }[]
    chemdraw: { id: string; name: string; category: string; mimeType: string; width: number; height: number; dataURL: string }[]
  }> => ipcRenderer.invoke('labware:list'),
  importReshikiFolder: (): Promise<{
    canceled?: boolean
    added?: number
    items?: { id: string; name: string; category: string; mimeType: string; width: number; height: number; dataURL: string }[]
  }> => ipcRenderer.invoke('labware:import-reshiki-folder'),
  importChemDrawCtp: (): Promise<{
    canceled?: boolean
    added?: number
    items?: { id: string; name: string; category: string; mimeType: string; width: number; height: number; dataURL: string }[]
  }> => ipcRenderer.invoke('labware:import-chemdraw-ctp'),
  deleteLabwareItem: (opts: { pack: 'reshiki' | 'chemdraw'; id: string }): Promise<{
    ok: boolean
    items: { id: string; name: string; category: string; mimeType: string; width: number; height: number; dataURL: string }[]
  }> => ipcRenderer.invoke('labware:delete-item', opts),
  updateTemplateItem: (opts: {
    pack: 'reshiki' | 'chemdraw'
    id: string
    name?: string
    category?: string
  }): Promise<{
    ok: boolean
    items: { id: string; name: string; category: string; mimeType: string; width: number; height: number; dataURL: string }[]
  }> => ipcRenderer.invoke('templates:update-item', opts),
  renameTemplateCategory: (opts: {
    pack: 'reshiki' | 'chemdraw'
    oldCategory: string
    newCategory: string
  }): Promise<{
    ok: boolean
    items: { id: string; name: string; category: string; mimeType: string; width: number; height: number; dataURL: string }[]
  }> => ipcRenderer.invoke('templates:rename-category', opts),
  deleteTemplateCategory: (opts: {
    pack: 'reshiki' | 'chemdraw'
    category: string
  }): Promise<{
    ok: boolean
    items: { id: string; name: string; category: string; mimeType: string; width: number; height: number; dataURL: string }[]
  }> => ipcRenderer.invoke('templates:delete-category', opts),
  getAppVersion: (): Promise<string> => ipcRenderer.invoke('updater:get-version'),
  checkForUpdates: (): Promise<{ ok: boolean; dev?: boolean; version?: string; error?: string }> =>
    ipcRenderer.invoke('updater:check'),
  downloadUpdate: (): Promise<{ ok: boolean; error?: string }> => ipcRenderer.invoke('updater:download'),
  installUpdate: (): Promise<{ ok: boolean }> => ipcRenderer.invoke('updater:install'),
  onUpdaterStatus: (
    cb: (data: {
      state: 'idle' | 'checking' | 'available' | 'not-available' | 'downloading' | 'downloaded' | 'error'
      version?: string
      percent?: number
      message?: string
    }) => void,
  ): (() => void) => {
    const handler = (_ev: unknown, data: Parameters<typeof cb>[0]) => cb(data)
    ipcRenderer.on('updater:status', handler)
    return () => ipcRenderer.removeListener('updater:status', handler)
  },
})

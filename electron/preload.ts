import { contextBridge, ipcRenderer } from 'electron'

export interface ImportedBoardPage {
  title: string
  kind?: 'header' | 'section' | 'question' | 'page'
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
  importPdf: (opts?: {
    inputPath?: string
    extractAnswers?: boolean
    useGemini?: boolean
    apiKey?: string
    gapPx?: number
  }): Promise<{
    canceled?: boolean
    ok?: boolean
    fileName?: string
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
  ocrToWord: (opts?: { apiKey?: string }): Promise<{
    canceled?: boolean
    ok?: boolean
    outputPath?: string
    questionCount?: number
    figureCount?: number
  }> => ipcRenderer.invoke('backend:ocr-word', opts),
  extractAnswers: (opts?: { useGemini?: boolean; apiKey?: string }): Promise<{
    canceled?: boolean
    ok?: boolean
    fileName?: string
    answers?: ExtractedAnswers
  }> => ipcRenderer.invoke('backend:extract-answers', opts),
  exportAnswersDocx: (opts: { answers: ExtractedAnswers; defaultName?: string }): Promise<{
    canceled?: boolean
    ok?: boolean
    outputPath?: string
    totalAnswers?: number
  }> => ipcRenderer.invoke('backend:export-answers-docx', opts),
  openFile: (filePath: string): Promise<string> => ipcRenderer.invoke('backend:open-file', filePath),
})

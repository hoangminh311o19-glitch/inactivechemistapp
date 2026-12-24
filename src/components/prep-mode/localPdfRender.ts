import { GlobalWorkerOptions, getDocument } from 'pdfjs-dist'
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import type { ImportedBoardPage } from '../widgets/wordClipboard'

GlobalWorkerOptions.workerSrc = pdfWorkerUrl

/**
 * Trình đọc PDF thuần JavaScript (chạy 100% offline, KHÔNG cần Python):
 * Dùng làm phương án dự phòng tự động khi máy người dùng chưa cài Python/PyMuPDF
 * hoặc khi file PDF có cấu trúc lạ (Google PDF, Cốc Cốc PDF, WPS PDF...).
 */
export async function renderPdfBytesLocally(
  bytes: Uint8Array,
  opts?: { fullResolution?: boolean },
): Promise<ImportedBoardPage[]> {
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)

  const loadingTask = getDocument({ data: copy, useSystemFonts: true })
  const pdf = await loadingTask.promise
  const pages: ImportedBoardPage[] = []
  const TARGET_DISPLAY_W = 860
  const maxPx = opts?.fullResolution ? 2200 : 1600
  const maxScale = opts?.fullResolution ? 2.8 : 2

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum)
    const baseVp = page.getViewport({ scale: 1 })
    const scale = Math.min(maxScale, Math.max(1.25, maxPx / Math.max(1, baseVp.width)))
    const viewport = page.getViewport({ scale })

    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(viewport.width))
    canvas.height = Math.max(1, Math.round(viewport.height))
    const ctx = canvas.getContext('2d')
    if (!ctx) continue

    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)

    await page.render({ canvasContext: ctx, viewport, canvas }).promise
    const dataURL = canvas.toDataURL('image/png')
    const displayWidth = TARGET_DISPLAY_W
    const displayHeight = Math.max(1, Math.round((canvas.height / Math.max(1, canvas.width)) * displayWidth))

    pages.push({
      title: `Trang ${pageNum}`,
      kind: 'page',
      pageNumber: pageNum,
      dataURL,
      width: canvas.width,
      height: canvas.height,
      displayWidth,
      displayHeight,
    })

    // Giải phóng bộ nhớ canvas ngay sau khi xuất PNG
    canvas.width = 0
    canvas.height = 0
  }

  await loadingTask.destroy()
  return pages
}

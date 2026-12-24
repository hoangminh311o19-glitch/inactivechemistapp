import { exportToBlob } from '@excalidraw/excalidraw'
import type { Page } from '../../store/useAppStore'

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(new Error('Không thể đọc dữ liệu ảnh PNG từ canvas.'))
    reader.readAsDataURL(blob)
  })
}

function createBlankPagePng(): string {
  const canvas = document.createElement('canvas')
  canvas.width = 1190
  canvas.height = 1684
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
  }
  return canvas.toDataURL('image/png')
}

/**
 * Render 1 trang Notebook (ảnh nền đề thi + nét viết tay Excalidraw) thành ảnh PNG sắc nét nền trắng.
 */
export async function renderPageToPngDataUrl(page: Page): Promise<string> {
  const rawElements = (page.scene?.elements ?? []) as Array<{ isDeleted?: boolean }>
  const visibleElements = rawElements.filter((el) => !el?.isDeleted)
  if (visibleElements.length === 0) {
    return createBlankPagePng()
  }

  const blob = await exportToBlob({
    elements: visibleElements as Parameters<typeof exportToBlob>[0]['elements'],
    files: (page.scene?.files ?? {}) as Parameters<typeof exportToBlob>[0]['files'],
    appState: {
      exportBackground: true,
      viewBackgroundColor: '#ffffff',
      exportWithDarkMode: false,
      exportScale: 2,
    },
    mimeType: 'image/png',
    exportPadding: 24,
  })
  return blobToDataUrl(blob)
}

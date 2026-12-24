import { exportToBlob, exportToCanvas, getCommonBounds } from '@excalidraw/excalidraw'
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

interface LooseElement {
  id: string
  type?: string
  x: number
  y: number
  width: number
  height: number
  points?: readonly [number, number][]
  isDeleted?: boolean
}

function getElementBBox(el: LooseElement): { minX: number; minY: number; maxX: number; maxY: number } {
  if (Array.isArray(el.points) && el.points.length > 0) {
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    for (const pt of el.points) {
      const px = el.x + pt[0]
      const py = el.y + pt[1]
      if (px < minX) minX = px
      if (py < minY) minY = py
      if (px > maxX) maxX = px
      if (py > maxY) maxY = py
    }
    return { minX, minY, maxX, maxY }
  }
  const x1 = el.x
  const y1 = el.y
  const x2 = el.x + (el.width || 0)
  const y2 = el.y + (el.height || 0)
  return {
    minX: Math.min(x1, x2),
    minY: Math.min(y1, y2),
    maxX: Math.max(x1, x2),
    maxY: Math.max(y1, y2),
  }
}

/**
 * Render 1 trang Notebook (ảnh nền đề thi + nét viết tay Excalidraw) thành ảnh PNG sắc nét nền trắng.
 */
export async function renderPageToPngDataUrl(page: Page, exportScale = 2): Promise<string> {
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
      exportScale,
    },
    mimeType: 'image/png',
    exportPadding: exportScale >= 3 ? 8 : 24,
  })
  return blobToDataUrl(blob)
}

/**
 * Xuất riêng các nét vẽ tay, ghi chú, hình/dụng cụ người dùng thêm vào (bỏ qua ảnh nền PDF gốc đã khóa)
 * thành lớp ảnh PNG trong suốt khớp chính xác tọa độ từng trang PDF gốc để ghi đè / xuất PDF Full Resolution bằng PyMuPDF.
 */
export async function renderPdfAnnotationOverlays(
  page: Page,
  scale = 2,
): Promise<{ pageIndex: number; dataURL: string }[]> {
  const pdfPages = page.sourcePdfPages ?? []
  if (pdfPages.length === 0) return []

  const bgIds = new Set(pdfPages.map((p) => p.elementId))
  const allVisible = ((page.scene?.elements ?? []) as LooseElement[]).filter(
    (el) => el && !el.isDeleted && !bgIds.has(el.id),
  )
  if (allVisible.length === 0) return []

  const SCALE = scale
  const overlays: { pageIndex: number; dataURL: string }[] = []

  for (const sp of pdfPages) {
    const spRight = sp.x + sp.width
    const spBottom = sp.y + sp.height

    // Chỉ lấy các phần tử ghi chú giao với trang PDF này
    const pageEls = allVisible.filter((el) => {
      const b = getElementBBox(el)
      return b.maxX >= sp.x - 4 && b.minX <= spRight + 4 && b.maxY >= sp.y - 4 && b.minY <= spBottom + 4
    })
    if (pageEls.length === 0) continue

    // Dùng chính `getCommonBounds` của Excalidraw để xác định chính xác gốc (elMinX, elMinY) và kích thước thực (elMaxX - elMinX, elMaxY - elMinY).
    // Truyền `getDimensions` tường minh để `exportToCanvas` render đúng tỷ lệ `SCALE` sắc nét, không phụ thuộc `window.devicePixelRatio`.
    const [elMinX, elMinY, elMaxX, elMaxY] = getCommonBounds(
      pageEls as unknown as Parameters<typeof getCommonBounds>[0],
    )

    const rendered = await exportToCanvas({
      elements: pageEls as Parameters<typeof exportToCanvas>[0]['elements'],
      files: (page.scene?.files ?? {}) as Parameters<typeof exportToCanvas>[0]['files'],
      appState: {
        exportBackground: false,
        viewBackgroundColor: 'transparent',
        exportWithDarkMode: false,
        exportScale: SCALE,
      },
      getDimensions: (width: number, height: number) => ({
        width: Math.max(1, Math.round(width * SCALE)),
        height: Math.max(1, Math.round(height * SCALE)),
        scale: SCALE,
      }),
      exportPadding: 0,
    })

    // Đặt ảnh nét vẽ/chữ vào đúng tọa độ và đúng kích thước 1:1 trên trang PDF [sp.x, sp.y, sp.width, sp.height]
    const outW = Math.max(1, Math.round(sp.width * SCALE))
    const outH = Math.max(1, Math.round(sp.height * SCALE))
    const outCanvas = document.createElement('canvas')
    outCanvas.width = outW
    outCanvas.height = outH
    const ctx = outCanvas.getContext('2d')
    if (ctx) {
      const offsetX = Math.round((elMinX - sp.x) * SCALE)
      const offsetY = Math.round((elMinY - sp.y) * SCALE)
      const drawW = Math.max(1, Math.round((elMaxX - elMinX) * SCALE))
      const drawH = Math.max(1, Math.round((elMaxY - elMinY) * SCALE))
      ctx.drawImage(rendered, offsetX, offsetY, drawW, drawH)
    }
    overlays.push({
      pageIndex: sp.pageIndex,
      dataURL: outCanvas.toDataURL('image/png'),
    })
  }

  return overlays
}

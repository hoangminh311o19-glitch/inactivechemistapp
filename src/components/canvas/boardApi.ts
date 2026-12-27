import { CaptureUpdateAction, convertToExcalidrawElements } from '@excalidraw/excalidraw'
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types'
import { useAppStore, type PenPreset } from '../../store/useAppStore'
import { renderLabwareSvg, type LabwareState } from '../widgets/labwareEngine'

/**
 * Cầu nối để widget chèn nội dung lên bảng Excalidraw mà không đụng vào logic lưu trữ:
 * mọi thay đổi đi qua updateScene => onChange của DrawingCanvas tự lưu như nét vẽ thường.
 */
let api: ExcalidrawImperativeAPI | null = null

/** Cầu nối WebView2 cho bản Native WinUI 3 (InactiveChemist.Ink) — chỉ kích hoạt khi không có Excalidraw api. */
function getNativeWebView(): { postMessage: (msg: unknown) => void } | null {
  const w = window as unknown as { chrome?: { webview?: { postMessage: (msg: unknown) => void } } }
  return w.chrome?.webview ?? null
}

function sendImageToNative(dataURL: string, mimeType: string, width: number, height: number, kind = 'image', meta?: unknown): boolean {
  const host = getNativeWebView()
  if (!host) return false
  const emitPng = (pngDataUrl: string) => {
    const comma = pngDataUrl.indexOf(',')
    const pngBase64 = comma >= 0 ? pngDataUrl.slice(comma + 1) : pngDataUrl
    host.postMessage({ type: 'insert-image', pngBase64, width, height, kind, meta })
  }
  if (mimeType === 'image/png' && dataURL.startsWith('data:image/png')) {
    emitPng(dataURL)
    return true
  }
  // Rasterize SVG/other dataURL at 2x DPI so WinUI BitmapImage renders razor-sharp
  const img = new Image()
  img.onload = () => {
    const scale = 2
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(width * scale))
    canvas.height = Math.max(1, Math.round(height * scale))
    const ctx = canvas.getContext('2d')
    if (ctx) {
      ctx.scale(scale, scale)
      ctx.drawImage(img, 0, 0, width, height)
      emitPng(canvas.toDataURL('image/png'))
    }
  }
  img.src = dataURL
  return true
}

/* ==================== UNIFIED CROSS-MODE UNDO / REDO STACK ==================== */
interface BoardHistoryEntry {
  sig: number
  len: number
  elements: unknown[]
}

const MAX_BOARD_HISTORY = 50
let historyPageId: string | null = null
let undoStack: BoardHistoryEntry[] = []
let redoStack: BoardHistoryEntry[] = []
let lastHistoryEntry: BoardHistoryEntry | null = null
let isApplyingHistory = false

function cloneElements(elements: readonly unknown[]): unknown[] {
  return elements.map((el) => {
    if (!el || typeof el !== 'object') return el
    const copy: Record<string, unknown> = { ...(el as Record<string, unknown>) }
    if (Array.isArray(copy.points)) {
      copy.points = (copy.points as [number, number][]).map((pt) => [pt[0], pt[1]])
    }
    if (Array.isArray(copy.pressures)) {
      copy.pressures = [...(copy.pressures as number[])]
    }
    return copy
  })
}

/** Băm số 32-bit không cấp phát chuỗi (0 allocation) để phát hiện thay đổi scene cực nhanh. */
function computeSceneSig(elements: readonly unknown[]): number {
  let h = (2166136261 ^ elements.length) >>> 0
  for (let i = 0; i < elements.length; i++) {
    const el = elements[i] as {
      version?: number
      versionNonce?: number
      isDeleted?: boolean
    } | null
    if (!el) continue
    h = Math.imul(h ^ ((el.version ?? 0) + (el.isDeleted ? 131071 : 0)), 16777619) >>> 0
    h = Math.imul(h ^ (el.versionNonce ?? 0), 16777619) >>> 0
  }
  return h
}

/** Khởi tạo (hoặc giữ nguyên) ngăn xếp Undo/Redo khi nạp 1 trang bảng mới. */
export function initBoardHistory(pageId: string, elements: readonly unknown[]): void {
  if (historyPageId === pageId && lastHistoryEntry !== null) return
  historyPageId = pageId
  undoStack = []
  redoStack = []
  lastHistoryEntry = { sig: computeSceneSig(elements), len: elements.length, elements: cloneElements(elements) }
}

/** Ghi nhận 1 trạng thái mới sau thao tác người dùng (Excalidraw native hoặc programmatic). */
export function recordBoardHistory(elements: readonly unknown[]): void {
  if (isApplyingHistory) return
  const sig = computeSceneSig(elements)
  if (lastHistoryEntry && lastHistoryEntry.len === elements.length && lastHistoryEntry.sig === sig) return
  if (lastHistoryEntry) {
    undoStack.push(lastHistoryEntry)
    if (undoStack.length > MAX_BOARD_HISTORY) undoStack.shift()
    redoStack = []
  }
  lastHistoryEntry = { sig, len: elements.length, elements: cloneElements(elements) }
}

function snapshotBeforeProgrammaticChange(): void {
  if (!api || isApplyingHistory) return
  const cur = api.getSceneElements()
  const sig = computeSceneSig(cur)
  if (!lastHistoryEntry || lastHistoryEntry.len !== cur.length || lastHistoryEntry.sig !== sig) {
    lastHistoryEntry = { sig, len: cur.length, elements: cloneElements(cur) }
  }
}

function commitAfterProgrammaticChange(nextElements: readonly unknown[]): void {
  if (isApplyingHistory) return
  recordBoardHistory(nextElements)
}

export const setBoardApi = (next: ExcalidrawImperativeAPI | null) => {
  if (next) api = next
}

/** Màu nét mặc định theo nền hiện tại (chữ trắng trên bảng đen, đen trên nền trắng). */
export const inkColor = () =>
  useAppStore.getState().background === 'chalkboard' ? '#f5f5f0' : '#1e1e1e'

export interface BoardViewport {
  scrollX: number
  scrollY: number
  zoom: number
  width: number
  height: number
}

/** Lấy góc nhìn hiện tại (pan/zoom/kích thước) của Excalidraw để đồng bộ lớp overlay vẽ hữu cơ. */
export function getViewport(): BoardViewport {
  const fallbackW = typeof window !== 'undefined' && window.innerWidth > 0 ? window.innerWidth : 1200
  const fallbackH = typeof window !== 'undefined' && window.innerHeight > 0 ? window.innerHeight : 800
  if (!api) return { scrollX: 0, scrollY: 0, zoom: 1, width: fallbackW, height: fallbackH }
  const s = api.getAppState()
  const zoom = Number.isFinite(s.zoom?.value) && s.zoom.value > 0 ? s.zoom.value : 1
  const scrollX = Number.isFinite(s.scrollX) ? s.scrollX : 0
  const scrollY = Number.isFinite(s.scrollY) ? s.scrollY : 0
  const width = Number.isFinite(s.width) && s.width > 0 ? s.width : fallbackW
  const height = Number.isFinite(s.height) && s.height > 0 ? s.height : fallbackH
  return { scrollX, scrollY, zoom, width, height }
}

function viewCenter() {
  const s = api!.getAppState()
  const z = s.zoom.value
  return { x: s.width / 2 / z - s.scrollX, y: s.height / 2 / z - s.scrollY }
}

function append(skeleton: unknown[]) {
  snapshotBeforeProgrammaticChange()
  const created = convertToExcalidrawElements(skeleton as never)
  const nextElements = [...api!.getSceneElements(), ...created]
  api!.updateScene({
    elements: nextElements,
    appState: { selectedElementIds: Object.fromEntries(created.map((e) => [e.id, true])) },
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  })
  commitAfterProgrammaticChange(nextElements)
}

export function insertText(text: string): boolean {
  if (!api) {
    const host = getNativeWebView()
    if (host) {
      host.postMessage({ type: 'insert-text', text })
      return true
    }
    return false
  }
  const { x, y } = viewCenter()
  append([
    {
      type: 'text',
      x: x - text.length * 8,
      y: y - 14,
      text,
      fontSize: 28,
      fontFamily: 2, // Helvetica: có đủ ký tự chỉ số dưới/trên Unicode
      strokeColor: inkColor(),
    },
  ])
  return true
}

export function insertImage(dataURL: string, mimeType: string, width: number, height: number): boolean {
  if (!api) return sendImageToNative(dataURL, mimeType, width, height, 'image')
  const { x, y } = viewCenter()
  return insertImageAt(dataURL, mimeType, x - width / 2, y - height / 2, width, height) !== null
}

/** Chèn ảnh SVG/PNG vào đúng tọa độ thực (x, y) trên scene Excalidraw; trả về fileId nếu thành công. */
export function insertImageAt(
  dataURL: string,
  mimeType: string,
  x: number,
  y: number,
  width: number,
  height: number,
): string | null {
  if (!api) {
    return sendImageToNative(dataURL, mimeType, width, height, 'image') ? 'native-webview' : null
  }
  const fileId = crypto.randomUUID()
  api.addFiles([{ id: fileId, dataURL, mimeType, created: Date.now() }] as never)
  append([
    {
      type: 'image',
      fileId,
      status: 'saved',
      x,
      y,
      width,
      height,
      locked: false,
    },
  ])
  return fileId
}

/** Chèn 1 dụng cụ thí nghiệm parametric kiểu ReShiki vào giữa viewport kèm `customData.labware` để chỉnh mực nước động. */
export function insertLabwareImage(state: LabwareState): string | null {
  if (!api) {
    const dark = useAppStore.getState().background === 'chalkboard'
    const { dataURL, width, height } = renderLabwareSvg(state, dark)
    return sendImageToNative(dataURL, 'image/svg+xml', width, height, 'labware', state) ? 'native-webview' : null
  }
  const dark = useAppStore.getState().background === 'chalkboard'
  const { dataURL, width, height } = renderLabwareSvg(state, dark)
  const { x, y } = viewCenter()
  const fileId = crypto.randomUUID()
  api.addFiles([{ id: fileId, dataURL, mimeType: 'image/svg+xml', created: Date.now() }] as never)
  const created = convertToExcalidrawElements([
    {
      type: 'image',
      fileId,
      status: 'saved',
      x: x - width / 2,
      y: y - height / 2,
      width,
      height,
      locked: false,
      customData: { labware: state },
    },
  ] as never)
  snapshotBeforeProgrammaticChange()
  const nextElements = [...api.getSceneElements(), ...created]
  api.updateScene({
    elements: nextElements,
    appState: { selectedElementIds: Object.fromEntries(created.map((e) => [e.id, true])) },
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  })
  commitAfterProgrammaticChange(nextElements)
  return created[0]?.id ?? null
}

/** Cập nhật thời gian thực mực nước / màu dung dịch / trạng thái cho 1 dụng cụ đang chọn trên bảng Excalidraw. */
export function updateLabwareElement(elementId: string, nextState: LabwareState): boolean {
  if (!api) return false
  const dark = useAppStore.getState().background === 'chalkboard'
  const { dataURL } = renderLabwareSvg(nextState, dark)
  const fileId = crypto.randomUUID()
  api.addFiles([{ id: fileId, dataURL, mimeType: 'image/svg+xml', created: Date.now() }] as never)
  const nextElements = api.getSceneElements().map((el) => {
    if (el.id !== elementId) return el
    return {
      ...el,
      fileId,
      version: (el.version ?? 1) + 1,
      versionNonce: Math.floor(Math.random() * 1e9),
      updated: Date.now(),
      customData: { ...(el.customData ?? {}), labware: nextState },
    }
  })
  snapshotBeforeProgrammaticChange()
  api.updateScene({
    elements: nextElements as never,
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  })
  commitAfterProgrammaticChange(nextElements)
  return true
}

/** Đổi màu nét vẽ / chữ hiện tại của Excalidraw (và áp dụng lên các phần tử đang chọn nếu có). */
export function setBoardStrokeColor(color: string): boolean {
  if (!api) return false
  const selMap = api.getAppState().selectedElementIds ?? {}
  const hasSel = Object.values(selMap).some(Boolean)
  const nextElements = hasSel
    ? api.getSceneElements().map((el) =>
        selMap[el.id]
          ? {
              ...el,
              strokeColor: color,
              version: (el.version ?? 1) + 1,
              versionNonce: Math.floor(Math.random() * 1e9),
              updated: Date.now(),
            }
          : el,
      )
    : undefined
  api.updateScene({
    ...(nextElements ? { elements: nextElements as never } : {}),
    appState: { currentItemStrokeColor: color },
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  })
  return true
}

/** Đổi màu nền shape / tô sáng hiện tại của Excalidraw (và áp dụng lên các phần tử đang chọn nếu có). */
export function setBoardFillColor(color: string): boolean {
  if (!api) return false
  const selMap = api.getAppState().selectedElementIds ?? {}
  const hasSel = Object.values(selMap).some(Boolean)
  const nextElements = hasSel
    ? api.getSceneElements().map((el) =>
        selMap[el.id]
          ? {
              ...el,
              backgroundColor: color,
              version: (el.version ?? 1) + 1,
              versionNonce: Math.floor(Math.random() * 1e9),
              updated: Date.now(),
            }
          : el,
      )
    : undefined
  api.updateScene({
    ...(nextElements ? { elements: nextElements as never } : {}),
    appState: { currentItemBackgroundColor: color },
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  })
  return true
}

/**
 * Tự động căn giữa và chỉnh mức zoom vừa vặn (~85% màn hình) vào phần tử đầu tiên (trang 1 PDF)
 * khi vừa import file PDF lên bảng Excalidraw.
 */
export function centerViewportOnRect(rect: { x: number; y: number; width: number; height: number }): boolean {
  if (!api) return false
  const s = api.getAppState()
  const vw = Number.isFinite(s.width) && s.width > 100 ? s.width : window.innerWidth - 260
  const vh = Number.isFinite(s.height) && s.height > 100 ? s.height : window.innerHeight - 60
  const w = Math.max(1, rect.width)
  const h = Math.max(1, rect.height)
  const fitZoom = Math.min((vw * 0.86) / w, (vh * 0.86) / h, 1.35)
  const zoom = Math.max(0.25, Math.min(1.5, Number(fitZoom.toFixed(3))))
  const scrollX = (vw / zoom - w) / 2 - rect.x
  const scrollY = (vh / zoom - h) / 2 - rect.y
  api.updateScene({
    appState: {
      scrollX,
      scrollY,
      zoom: { value: zoom as never },
    },
    captureUpdate: CaptureUpdateAction.NEVER,
  })
  return true
}

export type BoardToolType =
  | 'selection'
  | 'hand'
  | 'freedraw'
  | 'text'
  | 'eraser'
  | 'laser'
  | 'rectangle'
  | 'diamond'
  | 'ellipse'
  | 'arrow'
  | 'line'

/** Chuyển nhanh công cụ đang hoạt động trên bảng Excalidraw (Laser pointer K, Hình học 2-6, Bút 7, Tẩy 0...). */
export function activateBoardTool(type: BoardToolType): boolean {
  if (!api) return false
  api.setActiveTool({ type } as never)
  useAppStore.getState().setActiveBoardTool(type)
  return true
}

/** Áp dụng cấu hình một cây bút kiểu OneNote (màu, độ dày, độ mờ, kiểu nét) lên công cụ Bút vẽ Excalidraw. */
export function applyPenPreset(pen: PenPreset): boolean {
  if (!api) return false
  const strokeColor = pen.autoInk ? inkColor() : pen.color
  api.setActiveTool({ type: 'freedraw' } as never)
  api.updateScene({
    appState: {
      currentItemStrokeColor: strokeColor,
      currentItemStrokeWidth: pen.strokeWidth,
      currentItemOpacity: pen.opacity,
      currentItemStrokeStyle: pen.strokeStyle,
      currentItemRoughness: 0,
    },
    captureUpdate: CaptureUpdateAction.NEVER,
  })
  useAppStore.getState().setActiveBoardTool('freedraw')
  return true
}

/** Xóa sạch toàn bộ nét vẽ/phần tử trên trang hiện tại của bảng Excalidraw. */
export function resetBoardCanvas(): boolean {
  if (!api) return false
  snapshotBeforeProgrammaticChange()
  api.updateScene({
    elements: [],
    appState: { selectedElementIds: {} },
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  })
  commitAfterProgrammaticChange([])
  useAppStore.getState().setSelectedLabware(null)
  return true
}

/** Đọc cấu hình nét vẽ hiện tại (màu, độ dày, độ mờ, kiểu nét) đang hoạt động trên Excalidraw. */
export function getActiveStrokeStyle(): {
  strokeColor: string
  strokeWidth: number
  opacity: number
  strokeStyle: 'solid' | 'dashed' | 'dotted'
} {
  if (api) {
    const s = api.getAppState()
    return {
      strokeColor: s.currentItemStrokeColor || inkColor(),
      strokeWidth: Number.isFinite(s.currentItemStrokeWidth) ? s.currentItemStrokeWidth : 0.5,
      opacity: Number.isFinite(s.currentItemOpacity) ? s.currentItemOpacity : 100,
      strokeStyle: (s.currentItemStrokeStyle as 'solid' | 'dashed' | 'dotted') || 'solid',
    }
  }
  return { strokeColor: inkColor(), strokeWidth: 0.5, opacity: 100, strokeStyle: 'solid' }
}

/**
 * Chốt 1 nét bút vừa vẽ trên DirectInkLayer (240Hz desynchronized canvas) thành phần tử `freedraw`
 * gốc của Excalidraw trong 1 lần update duy nhất (hỗ trợ đầy đủ Undo/Redo, Tẩy, Lưu & Xuất PDF).
 */
export function commitDirectFreedrawStroke(opts: {
  points: { x: number; y: number; p: number }[]
  hasRealPressure: boolean
  strokeColor: string
  strokeWidth: number
  opacity: number
  strokeStyle: 'solid' | 'dashed' | 'dotted'
}): boolean {
  if (!api || opts.points.length === 0) return false

  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const pt of opts.points) {
    if (pt.x < minX) minX = pt.x
    if (pt.y < minY) minY = pt.y
    if (pt.x > maxX) maxX = pt.x
    if (pt.y > maxY) maxY = pt.y
  }

  // Nếu người dùng chấm 1 điểm (dấu chấm, dấu nặng) thì thêm 1 điểm dịch 0.5px để Excalidraw hiển thị rõ
  const relPoints: [number, number][] = opts.points.map((pt) => [pt.x - minX, pt.y - minY])
  const pressures: number[] = opts.hasRealPressure ? opts.points.map((pt) => pt.p) : []
  if (relPoints.length === 1) {
    relPoints.push([0.5, 0.5])
    if (opts.hasRealPressure) pressures.push(opts.points[0].p)
  }

  const now = Date.now()
  const freedrawEl = {
    id: crypto.randomUUID(),
    type: 'freedraw',
    x: minX,
    y: minY,
    width: Math.max(1, maxX - minX),
    height: Math.max(1, maxY - minY),
    angle: 0,
    strokeColor: opts.strokeColor,
    backgroundColor: 'transparent',
    fillStyle: 'solid',
    strokeWidth: opts.strokeWidth,
    strokeStyle: opts.strokeStyle,
    roughness: 0,
    opacity: opts.opacity,
    groupIds: [],
    frameId: null,
    index: null,
    roundness: null,
    seed: Math.floor(Math.random() * 1e9),
    version: 1,
    versionNonce: Math.floor(Math.random() * 1e9),
    isDeleted: false,
    boundElements: null,
    updated: now,
    link: null,
    locked: false,
    points: relPoints,
    pressures,
    simulatePressure: !opts.hasRealPressure,
    lastCommittedPoint: null,
  }

  snapshotBeforeProgrammaticChange()
  const nextElements = [...api.getSceneElements(), freedrawEl]
  api.updateScene({
    elements: nextElements as never,
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  })
  commitAfterProgrammaticChange(nextElements)
  return true
}

/** Kiểm tra trên bảng Excalidraw hiện có đang nhập chữ hay không. */
export function isBoardTextEditing(): boolean {
  if (!api) return false
  return Boolean(api.getAppState().editingTextElement)
}

/** Kiểm tra trên bảng Excalidraw hiện có đang chọn phần tử nào hoặc đang nhập chữ hay không. */
export function isBoardEditingOrSelected(): boolean {
  if (!api) return false
  const s = api.getAppState()
  if (s.editingTextElement) return true
  const sel = s.selectedElementIds ?? {}
  return Object.values(sel).some(Boolean)
}

/** Hoàn tác (Ctrl + Z) xuyên suốt mọi chế độ (nét bút DirectInk, công thức hữu cơ đã chốt, hình vẽ, dụng cụ, tẩy, di chuyển...). */
export function undoBoard(): boolean {
  if (!api) return false
  if (undoStack.length > 0) {
    const prev = undoStack.pop()!
    const cur = api.getSceneElements()
    const curEntry: BoardHistoryEntry = { sig: computeSceneSig(cur), len: cur.length, elements: cloneElements(cur) }
    redoStack.push(curEntry)
    if (redoStack.length > MAX_BOARD_HISTORY) redoStack.shift()

    isApplyingHistory = true
    const restored = cloneElements(prev.elements)
    lastHistoryEntry = { sig: prev.sig, len: prev.len, elements: cloneElements(prev.elements) }
    api.updateScene({
      elements: restored as never,
      appState: { selectedElementIds: {} },
      captureUpdate: CaptureUpdateAction.NEVER,
    })
    requestAnimationFrame(() => {
      isApplyingHistory = false
    })
    return true
  }
  const btns = document.querySelectorAll<HTMLButtonElement>('.excalidraw .undo-redo-buttons button')
  const undoBtn =
    document.querySelector<HTMLButtonElement>(
      '.excalidraw button[aria-label*="Hoàn tác"], .excalidraw button[aria-label*="Undo"], .excalidraw button[data-testid="undo-button"]',
    ) ?? btns[0]
  if (undoBtn && !undoBtn.disabled) {
    undoBtn.click()
    return true
  }
  return false
}

/** Làm lại (Ctrl + Y / Ctrl + Shift + Z) xuyên suốt mọi chế độ trên bảng vẽ. */
export function redoBoard(): boolean {
  if (!api) return false
  if (redoStack.length > 0) {
    const next = redoStack.pop()!
    const cur = api.getSceneElements()
    const curEntry: BoardHistoryEntry = { sig: computeSceneSig(cur), len: cur.length, elements: cloneElements(cur) }
    undoStack.push(curEntry)
    if (undoStack.length > MAX_BOARD_HISTORY) undoStack.shift()

    isApplyingHistory = true
    const restored = cloneElements(next.elements)
    lastHistoryEntry = { sig: next.sig, len: next.len, elements: cloneElements(next.elements) }
    api.updateScene({
      elements: restored as never,
      appState: { selectedElementIds: {} },
      captureUpdate: CaptureUpdateAction.NEVER,
    })
    requestAnimationFrame(() => {
      isApplyingHistory = false
    })
    return true
  }
  const btns = document.querySelectorAll<HTMLButtonElement>('.excalidraw .undo-redo-buttons button')
  const redoBtn =
    document.querySelector<HTMLButtonElement>(
      '.excalidraw button[aria-label*="Làm lại"], .excalidraw button[aria-label*="Redo"], .excalidraw button[data-testid="redo-button"]',
    ) ?? btns[1]
  if (redoBtn && !redoBtn.disabled) {
    redoBtn.click()
    return true
  }
  return false
}

/**
 * Cuộn mặt bảng / trang PDF Excalidraw theo pixel màn hình (`dy > 0` = cuộn xuống dưới, `dy < 0` = cuộn lên trên).
 */
export function scrollBoardBy(dxScreenPx: number, dyScreenPx: number): boolean {
  if (!api) return false
  const s = api.getAppState()
  const zoom = Number.isFinite(s.zoom?.value) && s.zoom.value > 0 ? s.zoom.value : 1
  const scrollX = (Number.isFinite(s.scrollX) ? s.scrollX : 0) - dxScreenPx / zoom
  const scrollY = (Number.isFinite(s.scrollY) ? s.scrollY : 0) - dyScreenPx / zoom
  api.updateScene({
    appState: { scrollX, scrollY },
    captureUpdate: CaptureUpdateAction.NEVER,
  })
  return true
}

/** Đặt trực tiếp tọa độ cuộn `(scrollX, scrollY)` của Excalidraw (dùng để khóa khung cuộn chế độ PDF Full Resolution). */
export function setBoardScroll(scrollX: number, scrollY: number): boolean {
  if (!api) return false
  api.updateScene({
    appState: { scrollX, scrollY },
    captureUpdate: CaptureUpdateAction.NEVER,
  })
  return true
}

/** Khôi phục chính xác vị trí cuộn và mức thu phóng `(scrollX, scrollY, zoom)` đã lưu ở lần đóng app trước. */
export function setBoardViewport(vp: { scrollX: number; scrollY: number; zoom: number }): boolean {
  if (!api) return false
  if (!Number.isFinite(vp.scrollX) || !Number.isFinite(vp.scrollY) || !Number.isFinite(vp.zoom) || vp.zoom <= 0) {
    return false
  }
  const zoom = Math.max(0.1, Math.min(10, vp.zoom))
  api.updateScene({
    appState: {
      scrollX: vp.scrollX,
      scrollY: vp.scrollY,
      zoom: { value: zoom as never },
    },
    captureUpdate: CaptureUpdateAction.NEVER,
  })
  return true
}

/**
 * Chọn toàn bộ các phần tử trên mặt bảng Excalidraw (nét vẽ, chữ, hình, dụng cụ chưa bị khóa)
 * thay vì bôi đen chữ giao diện của ứng dụng khi người dùng bấm Ctrl + A.
 */
export function selectAllBoardElements(): boolean {
  if (!api) return false
  const elements = api.getSceneElements() as readonly { id: string; isDeleted?: boolean; locked?: boolean }[]
  const selectedIds: Record<string, true> = {}
  for (const el of elements) {
    if (el && !el.isDeleted && !el.locked) {
      selectedIds[el.id] = true
    }
  }
  api.setActiveTool({ type: 'selection' } as never)
  api.updateScene({
    appState: { selectedElementIds: selectedIds },
    captureUpdate: CaptureUpdateAction.NEVER,
  })
  useAppStore.getState().setActiveBoardTool('selection')
  return true
}

/**
 * Căn giữa góc nhìn (focus vào giữa trang) khi cửa sổ ứng dụng thay đổi kích thước
 * hoặc khi thanh Sidebar tự động ẩn/hiện:
 * - Giữ nguyên vị trí cuộn dọc đang đọc (nếu trang PDF dài), hoặc căn giữa cả dọc lẫn ngang nếu nội dung gọn.
 * - Nếu cửa sổ hẹp hơn chiều rộng nội dung trang hiện tại, tự thu phóng vừa khít để không bị cắt 2 mép.
 */
export function focusPageCenter(prevSize?: { width: number; height: number }): boolean {
  if (!api) return false
  const before = api.getAppState()
  const oldW = prevSize?.width ?? (Number.isFinite(before.width) && before.width > 0 ? before.width : window.innerWidth)
  const oldH = prevSize?.height ?? (Number.isFinite(before.height) && before.height > 0 ? before.height : window.innerHeight)
  const curZoom = Number.isFinite(before.zoom?.value) && before.zoom.value > 0 ? before.zoom.value : 1
  const curScrollX = Number.isFinite(before.scrollX) ? before.scrollX : 0
  const curScrollY = Number.isFinite(before.scrollY) ? before.scrollY : 0
  const curCenterX = oldW / (2 * curZoom) - curScrollX
  const curCenterY = oldH / (2 * curZoom) - curScrollY

  if (typeof api.refresh === 'function') {
    api.refresh()
  }

  const after = api.getAppState()
  const vw = Number.isFinite(after.width) && after.width > 80 ? after.width : window.innerWidth
  const vh = Number.isFinite(after.height) && after.height > 80 ? after.height : window.innerHeight

  const elements = api.getSceneElements() as readonly {
    x: number
    y: number
    width: number
    height: number
    isDeleted?: boolean
  }[]

  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  let count = 0

  for (const el of elements) {
    if (!el || el.isDeleted) continue
    if (!Number.isFinite(el.x) || !Number.isFinite(el.y)) continue
    const w = Number.isFinite(el.width) ? el.width : 0
    const h = Number.isFinite(el.height) ? el.height : 0
    const x1 = Math.min(el.x, el.x + w)
    const x2 = Math.max(el.x, el.x + w)
    const y1 = Math.min(el.y, el.y + h)
    const y2 = Math.max(el.y, el.y + h)
    if (x1 < minX) minX = x1
    if (x2 > maxX) maxX = x2
    if (y1 < minY) minY = y1
    if (y2 > maxY) maxY = y2
    count++
  }

  if (count === 0) {
    // Trang trắng: giữ đúng tâm cảnh hiện tại ở chính giữa khung nhìn mới
    const scrollX = vw / (2 * curZoom) - curCenterX
    const scrollY = vh / (2 * curZoom) - curCenterY
    api.updateScene({
      appState: { scrollX, scrollY },
      captureUpdate: CaptureUpdateAction.NEVER,
    })
    return true
  }

  const contentW = Math.max(1, maxX - minX)
  const contentH = Math.max(1, maxY - minY)
  const contentCenterX = (minX + maxX) / 2
  const contentCenterY = (minY + maxY) / 2

  // Thu nhỏ zoom vừa vặn chiều ngang nếu cửa sổ bị thu hẹp hơn trang hiện tại
  let nextZoom = curZoom
  if (contentW * curZoom > vw * 0.94) {
    nextZoom = Math.max(0.25, Math.min(curZoom, Number(((vw * 0.94) / contentW).toFixed(3))))
  }

  const scrollX = vw / (2 * nextZoom) - contentCenterX
  const fitsVertically = contentH * nextZoom <= vh * 0.92
  const targetY = fitsVertically
    ? contentCenterY
    : Math.max(minY + vh / (2 * nextZoom) * 0.3, Math.min(maxY - vh / (2 * nextZoom) * 0.3, curCenterY))
  const scrollY = vh / (2 * nextZoom) - (Number.isFinite(targetY) ? targetY : contentCenterY)

  api.updateScene({
    appState: {
      scrollX,
      scrollY,
      zoom: { value: nextZoom as never },
    },
    captureUpdate: CaptureUpdateAction.NEVER,
  })
  return true
}

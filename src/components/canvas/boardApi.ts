import { CaptureUpdateAction, convertToExcalidrawElements } from '@excalidraw/excalidraw'
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types'
import { useAppStore } from '../../store/useAppStore'
import { renderLabwareSvg, type LabwareState } from '../widgets/labwareEngine'

/**
 * Cầu nối để widget chèn nội dung lên bảng Excalidraw mà không đụng vào logic lưu trữ:
 * mọi thay đổi đi qua updateScene => onChange của DrawingCanvas tự lưu như nét vẽ thường.
 */
let api: ExcalidrawImperativeAPI | null = null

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
  const created = convertToExcalidrawElements(skeleton as never)
  api!.updateScene({
    elements: [...api!.getSceneElements(), ...created],
    appState: { selectedElementIds: Object.fromEntries(created.map((e) => [e.id, true])) },
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  })
}

export function insertText(text: string): boolean {
  if (!api) return false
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
  if (!api) return false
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
  if (!api) return null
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
  if (!api) return null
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
  api.updateScene({
    elements: [...api.getSceneElements(), ...created],
    appState: { selectedElementIds: Object.fromEntries(created.map((e) => [e.id, true])) },
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  })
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
  api.updateScene({
    elements: nextElements as never,
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  })
  return true
}

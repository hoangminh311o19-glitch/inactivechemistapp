import { CaptureUpdateAction, convertToExcalidrawElements } from '@excalidraw/excalidraw'
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types'
import { useAppStore } from '../../store/useAppStore'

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
  const fileId = crypto.randomUUID()
  api.addFiles([{ id: fileId, dataURL, mimeType, created: Date.now() }] as never)
  const { x, y } = viewCenter()
  append([
    {
      type: 'image',
      fileId,
      status: 'saved',
      x: x - width / 2,
      y: y - height / 2,
      width,
      height,
    },
  ])
  return true
}

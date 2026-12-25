/**
 * Copy / Paste hình cấu trúc hóa học giữa ứng dụng và Microsoft Word (giống cơ chế ReShiki):
 * - Xuất ảnh PNG sắc nét (3x DPI, mực đen chuẩn ACS 1996, nền trong suốt) kèm chunk PNG `tEXt`
 *   mang mã hóa JSON của `OrgGraph` (từ khóa `ChemTeacherGraph`).
 * - Microsoft Word bảo toàn nguyên vẹn chunk `tEXt` bên trong `.docx`; khi người dùng chọn hình
 *   trong Word bấm `Ctrl+C` rồi dán (`Ctrl+V` / `Ctrl+Shift+V`) lại vào app, toàn bộ đồ thị hóa học
 *   (nguyên tử, liên kết, điện tích, vị trí kéo thả, mũi tên phản ứng...) được khôi phục nguyên bản để sửa tiếp!
 */
import { exportOrganicSvg, type OrgGraph, type OrgRenderOptions } from './organicGraph'
import { parseMolfileToGraph } from './organicReShiki'
import { parseSmilesToGraph } from './smilesParser'

const PNG_SIG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
const CHUNK_KEYWORD = 'ChemTeacherGraph'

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
  true_false: ({ question: string } & Record<string, string>)[]
  short_answer: { question: string; answer: string }[]
}

declare global {
  interface Window {
    desktop?: {
      platform: string
      writeChemWord?: (payload: { pngBytes: Uint8Array; svgText: string; html: string }) => Promise<boolean>
      readChemClipboard?: () => Promise<{ pngList: Uint8Array[]; svgList: string[]; text: string }>
      checkBackend?: () => Promise<{ ok: boolean; python: string; packages: Record<string, boolean>; missing: string[] }>
      pickPdf?: () => Promise<{ canceled?: boolean; filePath?: string; fileName?: string }>
      readFileBytes?: (filePath: string) => Promise<Uint8Array>
      importPdf?: (opts?: {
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
      }) => Promise<{
        canceled?: boolean
        ok?: boolean
        fileName?: string
        isExam?: boolean
        pages?: ImportedBoardPage[]
        answers?: ExtractedAnswers
        answerKey?: ExtractedAnswers | null
        warning?: string
      }>
      exportPagesToPdf?: (opts: {
        images: string[]
        defaultName?: string
        pageMode?: 'fit' | 'a4'
      }) => Promise<{
        canceled?: boolean
        ok?: boolean
        outputPath?: string
        pageCount?: number
      }>
      overwritePdf?: (opts: {
        sourcePdfPath: string
        overlays: { pageIndex: number; dataURL: string }[]
      }) => Promise<{
        ok?: boolean
        outputPath?: string
        updatedPages?: number
      }>
      exportPdfFullResolution?: (opts: {
        sourcePdfPath: string
        overlays: { pageIndex: number; dataURL: string }[]
        defaultName?: string
      }) => Promise<{
        canceled?: boolean
        ok?: boolean
        outputPath?: string
        pageCount?: number
      }>
      pickOcrFiles?: () => Promise<{
        canceled?: boolean
        files: { filePath: string; fileName: string; isPdf: boolean; thumbnailDataURL?: string }[]
      }>
      ocrToWord?: (opts?: { inputPaths?: string[]; apiKey?: string; model?: string }) => Promise<{
        canceled?: boolean
        ok?: boolean
        outputPath?: string
        questionCount?: number
        figureCount?: number
        totalInputs?: number
        failedPages?: string[]
      }>
      onOcrProgress?: (cb: (data: { current: number; total: number; label?: string }) => void) => () => void
      onAnswersProgress?: (cb: (data: { current: number; total: number; label?: string }) => void) => () => void
      extractAnswers?: (opts?: {
        inputPath?: string
        useGemini?: boolean
        solveWithAi?: boolean
        apiKey?: string
        model?: string
      }) => Promise<{
        canceled?: boolean
        ok?: boolean
        filePath?: string
        fileName?: string
        solvedByAi?: boolean
        warning?: string
        answers?: ExtractedAnswers
      }>
      exportAnswersDocx?: (opts: { answers: ExtractedAnswers; defaultName?: string }) => Promise<{
        canceled?: boolean
        ok?: boolean
        outputPath?: string
        totalAnswers?: number
      }>
      openFile?: (filePath: string) => Promise<string>
      listLabware?: () => Promise<{
        reshiki: { id: string; name: string; category: string; mimeType: string; width: number; height: number; dataURL: string }[]
        chemdraw: { id: string; name: string; category: string; mimeType: string; width: number; height: number; dataURL: string }[]
      }>
      importReshikiFolder?: () => Promise<{
        canceled?: boolean
        added?: number
        items?: { id: string; name: string; category: string; mimeType: string; width: number; height: number; dataURL: string }[]
      }>
      importChemDrawCtp?: () => Promise<{
        canceled?: boolean
        added?: number
        items?: { id: string; name: string; category: string; mimeType: string; width: number; height: number; dataURL: string }[]
      }>
      deleteLabwareItem?: (opts: { pack: 'reshiki' | 'chemdraw'; id: string }) => Promise<{
        ok: boolean
        items: { id: string; name: string; category: string; mimeType: string; width: number; height: number; dataURL: string }[]
      }>
      updateTemplateItem?: (opts: {
        pack: 'reshiki' | 'chemdraw'
        id: string
        name?: string
        category?: string
      }) => Promise<{
        ok: boolean
        items: { id: string; name: string; category: string; mimeType: string; width: number; height: number; dataURL: string }[]
      }>
      renameTemplateCategory?: (opts: {
        pack: 'reshiki' | 'chemdraw'
        oldCategory: string
        newCategory: string
      }) => Promise<{
        ok: boolean
        items: { id: string; name: string; category: string; mimeType: string; width: number; height: number; dataURL: string }[]
      }>
      deleteTemplateCategory?: (opts: {
        pack: 'reshiki' | 'chemdraw'
        category: string
      }) => Promise<{
        ok: boolean
        items: { id: string; name: string; category: string; mimeType: string; width: number; height: number; dataURL: string }[]
      }>
      getAppVersion?: () => Promise<string>
      checkForUpdates?: () => Promise<{ ok: boolean; dev?: boolean; version?: string; error?: string }>
      downloadUpdate?: () => Promise<{ ok: boolean; error?: string }>
      installUpdate?: () => Promise<{ ok: boolean }>
      onUpdaterStatus?: (
        cb: (data: {
          state: 'idle' | 'checking' | 'available' | 'not-available' | 'downloading' | 'downloaded' | 'error'
          version?: string
          percent?: number
          message?: string
        }) => void,
      ) => () => void
    }
  }
}

/* ==================== CRC-32 & PNG tEXt CHUNK ==================== */

const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
    t[n] = c >>> 0
  }
  return t
})()

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8)
  }
  return (c ^ 0xffffffff) >>> 0
}

function uint32BE(n: number): Uint8Array {
  return new Uint8Array([(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff])
}

function readUint32BE(buf: Uint8Array, offset: number): number {
  return ((buf[offset] << 24) | (buf[offset + 1] << 16) | (buf[offset + 2] << 8) | buf[offset + 3]) >>> 0
}

function hasPngSignature(buf: Uint8Array): boolean {
  if (buf.length < 8) return false
  for (let i = 0; i < 8; i++) if (buf[i] !== PNG_SIG[i]) return false
  return true
}

function utf8ToBase64(str: string): string {
  const bytes = new TextEncoder().encode(str)
  let bin = ''
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i])
  return btoa(bin)
}

function base64ToUtf8(b64: string): string {
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new TextDecoder().decode(bytes)
}

/** Chèn chunk PNG `tEXt` chứa `OrgGraph` (base64 ASCII) vào ngay trước chunk `IEND`. */
export function embedGraphInPng(pngBytes: Uint8Array, graph: OrgGraph): Uint8Array {
  if (!hasPngSignature(pngBytes)) return pngBytes

  // Tạo payload ASCII: "<KEYWORD>\0<base64(JSON)>"
  const payloadStr = `${CHUNK_KEYWORD}\0${utf8ToBase64(JSON.stringify(graph))}`
  const payload = new Uint8Array(payloadStr.length)
  for (let i = 0; i < payloadStr.length; i++) payload[i] = payloadStr.charCodeAt(i) & 0xff

  const typeAndData = new Uint8Array(4 + payload.length)
  typeAndData.set([0x74, 0x45, 0x58, 0x74], 0) // "tEXt"
  typeAndData.set(payload, 4)

  const chunk = new Uint8Array(4 + typeAndData.length + 4)
  chunk.set(uint32BE(payload.length), 0)
  chunk.set(typeAndData, 4)
  chunk.set(uint32BE(crc32(typeAndData)), 4 + typeAndData.length)

  // Tìm vị trí chunk `IEND` để chèn ngay trước nó
  let offset = 8
  let insertAt = pngBytes.length
  while (offset + 12 <= pngBytes.length) {
    const len = readUint32BE(pngBytes, offset)
    const type = String.fromCharCode(
      pngBytes[offset + 4],
      pngBytes[offset + 5],
      pngBytes[offset + 6],
      pngBytes[offset + 7],
    )
    if (type === 'IEND') {
      insertAt = offset
      break
    }
    offset += 12 + len
  }

  const out = new Uint8Array(pngBytes.length + chunk.length)
  out.set(pngBytes.subarray(0, insertAt), 0)
  out.set(chunk, insertAt)
  out.set(pngBytes.subarray(insertAt), insertAt + chunk.length)
  return out
}

/** Trích xuất lại `OrgGraph` từ chunk `tEXt` (`ChemTeacherGraph`) bên trong ảnh PNG (ví dụ copy ngược từ Word). */
export function extractGraphFromPng(pngBytes: Uint8Array): OrgGraph | null {
  if (!hasPngSignature(pngBytes)) return null

  let offset = 8
  while (offset + 12 <= pngBytes.length) {
    const len = readUint32BE(pngBytes, offset)
    const type = String.fromCharCode(
      pngBytes[offset + 4],
      pngBytes[offset + 5],
      pngBytes[offset + 6],
      pngBytes[offset + 7],
    )
    const dataStart = offset + 8
    const dataEnd = dataStart + len
    if (dataEnd > pngBytes.length) break

    if (type === 'tEXt') {
      let sep = -1
      for (let i = dataStart; i < dataEnd; i++) {
        if (pngBytes[i] === 0) {
          sep = i
          break
        }
      }
      if (sep > dataStart) {
        let key = ''
        for (let i = dataStart; i < sep; i++) key += String.fromCharCode(pngBytes[i])
        if (key === CHUNK_KEYWORD) {
          try {
            let b64 = ''
            for (let i = sep + 1; i < dataEnd; i++) b64 += String.fromCharCode(pngBytes[i])
            const parsed = JSON.parse(base64ToUtf8(b64)) as OrgGraph
            if (parsed && Array.isArray(parsed.atoms) && Array.isArray(parsed.bonds)) {
              return parsed
            }
          } catch {
            return null
          }
        }
      }
    }
    if (type === 'IEND') break
    offset += 12 + len
  }
  return null
}

/** Nhúng `<metadata id="chemteacher-graph">base64(JSON)</metadata>` vào bên trong SVG. */
export function embedGraphInSvg(svgText: string, graph: OrgGraph): string {
  const b64 = utf8ToBase64(JSON.stringify(graph))
  const tag = `<metadata id="chemteacher-graph">${b64}</metadata>`
  const idx = svgText.lastIndexOf('</svg>')
  return idx >= 0 ? svgText.slice(0, idx) + tag + svgText.slice(idx) : svgText + tag
}

/** Trích xuất `OrgGraph` từ `<metadata id="chemteacher-graph">...</metadata>` trong SVG (từ Word 365 / Office). */
export function extractGraphFromSvg(svgText: string): OrgGraph | null {
  const m = svgText.match(/<metadata[^>]*id=["']chemteacher-graph["'][^>]*>([A-Za-z0-9+/=\s]+)<\/metadata>/i)
  if (!m) return null
  try {
    const parsed = JSON.parse(base64ToUtf8(m[1].replace(/\s+/g, ''))) as OrgGraph
    if (parsed && Array.isArray(parsed.atoms) && Array.isArray(parsed.bonds)) return parsed
  } catch {
    return null
  }
  return null
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = ''
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i])
  return btoa(bin)
}

/* ==================== RENDER PNG 3x + SVG & COPY / PASTE WORD ==================== */

/** Render `OrgGraph` ra đồng thời PNG 3x DPI (kèm chunk `tEXt`), SVG (kèm `<metadata>`) và HTML cho Word. */
export async function renderGraphForWord(
  graph: OrgGraph,
  opts?: OrgRenderOptions,
): Promise<{ pngBytes: Uint8Array; svgText: string; html: string } | null> {
  const exported = exportOrganicSvg(graph, '#000000', { ...opts, isDark: false, exportScale: 1 })
  if (!exported) return null

  const rawSvg = decodeURIComponent(exported.dataURL.split(',')[1] ?? '')
  const svgText = embedGraphInSvg(rawSvg, graph)

  const scale = 3
  const w = Math.max(1, Math.round(exported.width * scale))
  const h = Math.max(1, Math.round(exported.height * scale))

  const img = new Image()
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve()
    img.onerror = () => reject(new Error('Không thể render SVG sang PNG'))
    img.src = exported.dataURL
  })

  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.scale(scale, scale)
  ctx.drawImage(img, 0, 0, exported.width, exported.height)

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob) return null
  const rawPng = new Uint8Array(await blob.arrayBuffer())
  const pngBytes = embedGraphInPng(rawPng, graph)
  const html = `<img src="data:image/png;base64,${bytesToBase64(pngBytes)}" width="${Math.round(exported.width)}" height="${Math.round(exported.height)}" alt="ChemTeacher" />`
  return { pngBytes, svgText, html }
}

/** Copy cấu trúc hiện tại lên Clipboard dưới dạng PNG 300 DPI + SVG vector nhúng dữ liệu đồ thị sửa được cho Word. */
export async function copyGraphForWord(graph: OrgGraph, opts?: OrgRenderOptions): Promise<boolean> {
  const built = await renderGraphForWord(graph, opts)
  if (!built) return false

  if (window.desktop?.writeChemWord) {
    return window.desktop.writeChemWord(built)
  }

  // Dự phòng khi chạy trên trình duyệt dev
  if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
    const copyBuf = new Uint8Array(built.pngBytes.length)
    copyBuf.set(built.pngBytes)
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': new Blob([copyBuf], { type: 'image/png' }) })])
    return true
  }
  return false
}

/** Dịch chuyển toàn bộ tọa độ `OrgGraph` để đặt tâm vào `(centerX, centerY)`. */
function recenterGraph(graph: OrgGraph, centerX: number, centerY: number): OrgGraph {
  const xs: number[] = []
  const ys: number[] = []
  for (const a of graph.atoms) {
    xs.push(a.x)
    ys.push(a.y)
  }
  for (const p of graph.plusSigns ?? []) {
    xs.push(p.x)
    ys.push(p.y)
  }
  for (const ra of graph.reactionArrows ?? []) {
    xs.push(ra.x1, ra.x2)
    ys.push(ra.y1, ra.y2)
  }
  if (xs.length === 0) return graph

  const curCx = (Math.min(...xs) + Math.max(...xs)) / 2
  const curCy = (Math.min(...ys) + Math.max(...ys)) / 2
  const dx = Math.round(centerX - curCx)
  const dy = Math.round(centerY - curCy)

  const uid = () => Math.random().toString(36).slice(2, 9)
  const idMap = new Map<string, string>()
  const atoms = graph.atoms.map((a) => {
    const nid = uid()
    idMap.set(a.id, nid)
    return { ...a, id: nid, x: a.x + dx, y: a.y + dy }
  })
  const bonds = graph.bonds
    .filter((b) => idMap.has(b.from) && idMap.has(b.to))
    .map((b) => ({ ...b, id: uid(), from: idMap.get(b.from)!, to: idMap.get(b.to)! }))

  return {
    atoms,
    bonds,
    brackets: graph.brackets?.map((br) => ({
      ...br,
      id: uid(),
      x1: br.x1 + dx,
      y1: br.y1 + dy,
      x2: br.x2 + dx,
      y2: br.y2 + dy,
    })),
    reactionArrows: graph.reactionArrows?.map((ra) => ({
      ...ra,
      id: uid(),
      x1: ra.x1 + dx,
      y1: ra.y1 + dy,
      x2: ra.x2 + dx,
      y2: ra.y2 + dy,
    })),
    plusSigns: graph.plusSigns?.map((p) => ({ ...p, id: uid(), x: p.x + dx, y: p.y + dy })),
    curvedArrows: graph.curvedArrows?.map((ca) => ({
      ...ca,
      id: uid(),
      x1: ca.x1 + dx,
      y1: ca.y1 + dy,
      x2: ca.x2 + dx,
      y2: ca.y2 + dy,
    })),
  }
}

export interface PasteWordResult {
  graph: OrgGraph
  source: 'word-png' | 'molfile' | 'smiles'
}

/**
 * Đọc Clipboard hệ thống: ưu tiên khôi phục đồ thị gốc từ ảnh PNG copy từ Word,
 * sau đó dự phòng đọc Molfile V2000 hoặc SMILES.
 */
export async function pasteGraphFromSystemClipboard(
  centerX: number,
  centerY: number,
): Promise<PasteWordResult | null> {
  const pngList: Uint8Array[] = []
  const svgList: string[] = []
  let text = ''

  if (window.desktop?.readChemClipboard) {
    const res = await window.desktop.readChemClipboard()
    for (const b of res.pngList ?? []) pngList.push(new Uint8Array(b))
    for (const s of res.svgList ?? []) svgList.push(s)
    text = res.text ?? ''
  } else {
    try {
      if (navigator.clipboard?.read) {
        const items = await navigator.clipboard.read()
        for (const item of items) {
          if (item.types.includes('image/png')) {
            const blob = await item.getType('image/png')
            pngList.push(new Uint8Array(await blob.arrayBuffer()))
          }
        }
      }
      if (pngList.length === 0 && navigator.clipboard?.readText) {
        text = await navigator.clipboard.readText()
      }
    } catch {
      return null
    }
  }

  // 1. Ưu tiên đọc từ SVG metadata (Word 365 giữ nguyên vector SVG + <metadata> bên trong GVML!)
  for (const svg of svgList) {
    const extracted = extractGraphFromSvg(svg)
    if (extracted && (extracted.atoms.length > 0 || (extracted.reactionArrows?.length ?? 0) > 0)) {
      return { graph: recenterGraph(extracted, centerX, centerY), source: 'word-png' }
    }
  }

  // 2. Đọc từ PNG `tEXt` chunk (trong raw PNG, Word GVML ZIP `media/*.png`, hoặc HTML)
  for (const png of pngList) {
    const extracted = extractGraphFromPng(png)
    if (extracted && (extracted.atoms.length > 0 || (extracted.reactionArrows?.length ?? 0) > 0)) {
      return { graph: recenterGraph(extracted, centerX, centerY), source: 'word-png' }
    }
  }

  const trimmed = text.trim()
  if (!trimmed) return null
  if (trimmed.includes('V2000')) {
    const parsed = parseMolfileToGraph(trimmed, centerX, centerY)
    if (parsed && parsed.atoms.length > 0) return { graph: parsed, source: 'molfile' }
  }
  if (!/\s/.test(trimmed) && trimmed.length >= 2) {
    const parsed = parseSmilesToGraph(trimmed, centerX, centerY)
    if (parsed && parsed.atoms.length > 0) return { graph: parsed, source: 'smiles' }
  }
  return null
}

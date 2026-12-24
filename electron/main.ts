import { app, BrowserWindow, clipboard, ClipboardItem, ipcMain, net, protocol } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import zlib from 'node:zlib'

// Vite dev server URL (do vite-plugin-electron inject khi chạy `npm run dev`)
const DEV_URL = process.env.VITE_DEV_SERVER_URL
const DIST = path.join(__dirname, '../dist')

// Bản build chạy qua giao thức app:// thay vì file://: file:// coi mỗi file là một origin riêng
// nên font (FontFace/fetch) bị chặn => Excalidraw rơi về CDN và mất font khi offline.
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } },
])

function createWindow() {
  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 960,
    minHeight: 600,
    backgroundColor: '#ffffff',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  if (DEV_URL) win.loadURL(DEV_URL)
  else win.loadURL('app://local/index.html')
}

app.whenReady().then(() => {
  if (!DEV_URL) {
    protocol.handle('app', (req) => {
      const file = path.normalize(path.join(DIST, decodeURIComponent(new URL(req.url).pathname)))
      if (!file.startsWith(DIST)) return new Response('Forbidden', { status: 403 })
      return net.fetch(pathToFileURL(file).toString())
    })
  }

  // Trích xuất các file .png / .svg bên trong gói ZIP `Art::GVML ClipFormat` của Microsoft Word (0 thư viện ngoài, dùng node:zlib)
  const extractMediaFromZip = (zipBuf: Buffer): { pngs: Uint8Array[]; svgs: string[] } => {
    const pngs: Uint8Array[] = []
    const svgs: string[] = []
    if (zipBuf.length < 22 || zipBuf.readUInt32LE(0) !== 0x04034b50) return { pngs, svgs }

    // Tìm End of Central Directory (EOCD: 0x06054b50) từ cuối buffer để đọc kích thước chính xác ngay cả khi dùng data descriptor
    let eocd = -1
    const minPos = Math.max(0, zipBuf.length - 65557)
    for (let i = zipBuf.length - 22; i >= minPos; i--) {
      if (zipBuf.readUInt32LE(i) === 0x06054b50) {
        eocd = i
        break
      }
    }
    if (eocd < 0) return { pngs, svgs }

    const cdCount = zipBuf.readUInt16LE(eocd + 10)
    let pos = zipBuf.readUInt32LE(eocd + 16)
    for (let i = 0; i < cdCount && pos + 46 <= zipBuf.length; i++) {
      if (zipBuf.readUInt32LE(pos) !== 0x02014b50) break
      const method = zipBuf.readUInt16LE(pos + 10)
      const compSize = zipBuf.readUInt32LE(pos + 20)
      const nameLen = zipBuf.readUInt16LE(pos + 28)
      const extraLen = zipBuf.readUInt16LE(pos + 30)
      const commentLen = zipBuf.readUInt16LE(pos + 32)
      const localOffset = zipBuf.readUInt32LE(pos + 42)
      const name = zipBuf.subarray(pos + 46, pos + 46 + nameLen).toString('utf8').toLowerCase()
      pos += 46 + nameLen + extraLen + commentLen

      if (!name.endsWith('.png') && !name.endsWith('.svg')) continue
      if (localOffset + 30 > zipBuf.length || zipBuf.readUInt32LE(localOffset) !== 0x04034b50) continue
      const lNameLen = zipBuf.readUInt16LE(localOffset + 26)
      const lExtraLen = zipBuf.readUInt16LE(localOffset + 28)
      const dataStart = localOffset + 30 + lNameLen + lExtraLen
      const dataEnd = dataStart + compSize
      if (dataEnd > zipBuf.length) continue

      try {
        const raw =
          method === 0
            ? zipBuf.subarray(dataStart, dataEnd)
            : method === 8
              ? zlib.inflateRawSync(zipBuf.subarray(dataStart, dataEnd))
              : null
        if (!raw) continue
        if (name.endsWith('.png')) pngs.push(new Uint8Array(raw))
        else if (name.endsWith('.svg')) svgs.push(raw.toString('utf8'))
      } catch {
        // Bỏ qua entry lỗi
      }
    }
    return { pngs, svgs }
  }

  // Ghi đồng thời raw PNG (có tEXt chunk), SVG (có <metadata>) và HTML lên Windows Clipboard.
  // KHÔNG ghi key 'image/png' vì Chromium sẽ nén lại bitmap và làm mất chunk tEXt!
  ipcMain.handle(
    'chem-clipboard:write-word',
    async (_ev, payload: { pngBytes: Uint8Array; svgText: string; html: string }) => {
      const pngCopy = new Uint8Array(payload.pngBytes.length)
      pngCopy.set(payload.pngBytes)
      const pngBlob = new Blob([pngCopy], { type: 'application/octet-stream' })
      const svgBlob = new Blob([payload.svgText], { type: 'image/svg+xml' })
      const htmlBlob = new Blob([payload.html], { type: 'text/html' })
      await clipboard.write([
        new ClipboardItem({
          'electron application/osclipboard;format="PNG"': pngBlob,
          'electron application/osclipboard;format="image/svg+xml"': svgBlob,
          'text/html': htmlBlob,
        }),
      ])
      return true
    },
  )

  // Đọc lại dữ liệu hóa học từ Clipboard hệ thống (hỗ trợ trực tiếp Microsoft Word Art::GVML, PNG, SVG, HTML và SMILES/Molfile)
  ipcMain.handle('chem-clipboard:read', async () => {
    const items = await clipboard.read()
    const pngList: Uint8Array[] = []
    const svgList: string[] = []

    for (const item of items) {
      // 1. Gói `Art::GVML ClipFormat` của Microsoft Word / PowerPoint (ZIP chứa nguyên vẹn media/*.png và *.svg!)
      const gvmlMime = 'electron application/osclipboard;format="Art::GVML ClipFormat"'
      if (item.types.includes(gvmlMime)) {
        try {
          const blob = await item.getType(gvmlMime)
          if (blob instanceof Blob) {
            const { pngs, svgs } = extractMediaFromZip(Buffer.from(await blob.arrayBuffer()))
            pngList.push(...pngs)
            svgList.push(...svgs)
          }
        } catch {
          // Bỏ qua nếu không phải ZIP hợp lệ
        }
      }

      // 2. Raw SVG trên clipboard
      for (const mime of ['electron application/osclipboard;format="image/svg+xml"', 'image/svg+xml']) {
        if (!item.types.includes(mime)) continue
        try {
          const blob = await item.getType(mime)
          if (blob instanceof Blob) svgList.push(await blob.text())
        } catch {
          // Bỏ qua
        }
      }

      // 3. Raw PNG buffer trên clipboard
      for (const mime of ['electron application/osclipboard;format="PNG"', 'image/png']) {
        if (!item.types.includes(mime)) continue
        try {
          const blob = await item.getType(mime)
          if (blob instanceof Blob) {
            const bytes = new Uint8Array(await blob.arrayBuffer())
            if (bytes.length > 8 && bytes[0] === 0x89 && bytes[1] === 0x50) {
              pngList.push(bytes)
            }
          }
        } catch {
          // Bỏ qua
        }
      }

      // 4. HTML từ Word (trỏ tới file ảnh tạm msohtmlclip1/*.png hoặc base64)
      if (item.types.includes('text/html')) {
        try {
          const blob = await item.getType('text/html')
          const html = blob instanceof Blob ? await blob.text() : ''
          const b64Matches = html.matchAll(/data:image\/png;base64,([A-Za-z0-9+/=]+)/g)
          for (const m of b64Matches) {
            const buf = Buffer.from(m[1], 'base64')
            if (buf.length > 8) pngList.push(new Uint8Array(buf))
          }
          const fileMatches = html.matchAll(/src=["'](file:\/\/\/[^"']+\.(?:png|svg))["']/gi)
          for (const m of fileMatches) {
            try {
              const localPath = fileURLToPath(m[1])
              const buf = fs.readFileSync(localPath)
              if (localPath.toLowerCase().endsWith('.svg')) svgList.push(buf.toString('utf8'))
              else if (buf.length > 8 && buf[0] === 0x89 && buf[1] === 0x50) pngList.push(new Uint8Array(buf))
            } catch {
              // Bỏ qua file tạm không tồn tại
            }
          }
        } catch {
          // Bỏ qua
        }
      }
    }

    const text = await clipboard.readText().catch(() => '')
    return { pngList, svgList, text }
  })

  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

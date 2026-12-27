import { app, BrowserWindow, clipboard, ClipboardItem, dialog, ipcMain, Menu, net, protocol, screen, shell } from 'electron'
import { autoUpdater } from 'electron-updater'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import zlib from 'node:zlib'

// Vite dev server URL (do vite-plugin-electron inject khi chạy `npm run dev`)
const DEV_URL = process.env.VITE_DEV_SERVER_URL
const DIST = path.join(__dirname, '../dist')

// Bật tăng tốc phần cứng GPU & Windows DirectInk Delegated Ink Trail (giảm độ trễ nét bút 30–60ms)
app.commandLine.appendSwitch('enable-gpu-rasterization')
app.commandLine.appendSwitch('enable-features', 'DelegatedInkTrail')
app.commandLine.appendSwitch('enable-zero-copy')

// Bản build chạy qua giao thức app:// thay vì file://: file:// coi mỗi file là một origin riêng
// nên font (FontFace/fetch) bị chặn => Excalidraw rơi về CDN và mất font khi offline.
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } },
])

function createWindow() {
  const appRoot = app.getAppPath()
  const iconPath = path.join(appRoot, 'build', process.platform === 'win32' ? 'icon.ico' : 'icon.png')
  const splashPath = path.join(appRoot, 'electron', 'splash.html')

  let splash: BrowserWindow | null = null
  if (fs.existsSync(splashPath)) {
    splash = new BrowserWindow({
      width: 380,
      height: 280,
      frame: false,
      resizable: false,
      movable: false,
      center: true,
      alwaysOnTop: true,
      skipTaskbar: true,
      backgroundColor: '#232B27',
      icon: fs.existsSync(iconPath) ? iconPath : undefined,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
      },
    })
    void splash.loadFile(splashPath)
  }

  // Khôi phục vị trí & kích thước cửa sổ từ lần đóng ứng dụng trước (kiểm tra còn nằm trong màn hình hợp lệ)
  const winStatePath = path.join(app.getPath('userData'), 'window-state.json')
  let savedWin: { x?: number; y?: number; width?: number; height?: number; isMaximized?: boolean } = {}
  try {
    if (fs.existsSync(winStatePath)) {
      const parsed = JSON.parse(fs.readFileSync(winStatePath, 'utf8')) as typeof savedWin
      if (parsed && typeof parsed === 'object') {
        const w = typeof parsed.width === 'number' && parsed.width >= 520 ? Math.round(parsed.width) : 1400
        const h = typeof parsed.height === 'number' && parsed.height >= 420 ? Math.round(parsed.height) : 900
        savedWin = { width: w, height: h, isMaximized: Boolean(parsed.isMaximized) }
        if (typeof parsed.x === 'number' && typeof parsed.y === 'number') {
          const displays = screen.getAllDisplays()
          const visible = displays.some((d) => {
            const b = d.workArea
            return parsed.x! + 80 > b.x && parsed.x! < b.x + b.width - 80 && parsed.y! + 60 > b.y && parsed.y! < b.y + b.height - 60
          })
          if (visible) {
            savedWin.x = Math.round(parsed.x)
            savedWin.y = Math.round(parsed.y)
          }
        }
      }
    }
  } catch {
    // Bỏ qua nếu file trạng thái cửa sổ hỏng
  }

  const win = new BrowserWindow({
    title: `Inactive Chemist v${app.getVersion()}`,
    x: savedWin.x,
    y: savedWin.y,
    width: savedWin.width ?? 1400,
    height: savedWin.height ?? 900,
    minWidth: 520,
    minHeight: 420,
    show: false,
    backgroundColor: '#232B27',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  const saveWindowState = () => {
    if (win.isDestroyed()) return
    try {
      const isMaximized = win.isMaximized()
      const bounds = isMaximized ? win.getNormalBounds() : win.getBounds()
      fs.writeFileSync(
        winStatePath,
        JSON.stringify({ x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height, isMaximized }),
        'utf8',
      )
    } catch {
      // Bỏ qua
    }
  }
  win.on('close', saveWindowState)

  const revealMain = () => {
    if (!win.isDestroyed() && !win.isVisible()) {
      if (savedWin.isMaximized) win.maximize()
      win.show()
      win.focus()
    }
    if (splash && !splash.isDestroyed()) {
      splash.close()
      splash = null
    }
  }

  win.once('ready-to-show', revealMain)
  // Dự phòng an toàn: nếu sự kiện ready-to-show bị trễ vẫn tự hiện cửa sổ
  const fallbackTimer = setTimeout(revealMain, 6000)
  win.on('closed', () => {
    clearTimeout(fallbackTimer)
    if (splash && !splash.isDestroyed()) {
      splash.close()
      splash = null
    }
  })

  if (DEV_URL) win.loadURL(DEV_URL)
  else win.loadURL('app://local/index.html')
}

app.whenReady().then(() => {
  // Gỡ menu mặc định ẩn trên Windows để Electron không chặn phím tắt Ctrl+Z / Ctrl+Y / Ctrl+R của bảng vẽ
  if (process.platform !== 'darwin') {
    Menu.setApplicationMenu(null)
  }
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

  // ==================== PYTHON BACKEND (IMPORT PDF, OCR TO WORD, BÓC TÁCH ĐÁP ÁN) ====================
  const backendDir = app.isPackaged
    ? path.join(process.resourcesPath, 'python-backend')
    : path.join(app.getAppPath(), 'python-backend')
  const cliScript = path.join(backendDir, 'cli.py')

  const isWindowsStoreStub = (p: string) => p.toLowerCase().includes('windowsapps')

  const resolvePython = (): string | null => {
    // 0. Ưu tiên tuyệt đối Python Embeddable được đóng gói sẵn cùng ứng dụng (không cần cài Python trên máy người dùng)
    const embedRoot = app.isPackaged
      ? path.join(process.resourcesPath, 'python-embed')
      : path.join(app.getAppPath(), 'python-embed')
    const embedPy = path.join(embedRoot, process.platform === 'win32' ? 'python.exe' : 'bin/python3')
    if (fs.existsSync(embedPy)) return embedPy

    const venvPy = path.join(backendDir, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python')
    if (fs.existsSync(venvPy)) return venvPy

    if (process.platform === 'win32') {
      // 1. Quét PATH nhưng BỎ QUA stub giả của Microsoft Store (AppData\Local\Microsoft\WindowsApps\python.exe)
      const pathDirs = (process.env.PATH || '').split(path.delimiter).filter(Boolean)
      for (const dir of pathDirs) {
        if (isWindowsStoreStub(dir)) continue
        for (const exe of ['python.exe', 'python3.exe']) {
          const full = path.join(dir, exe)
          if (fs.existsSync(full)) return full
        }
      }

      // 2. Quét các thư mục cài đặt Python chuẩn trên Windows
      const localApp = process.env.LOCALAPPDATA || ''
      const userProfile = process.env.USERPROFILE || os.homedir()
      const searchRoots = [
        path.join(localApp, 'Programs', 'Python'),
        'C:\\Program Files',
        'C:\\',
      ]
      for (const root of searchRoots) {
        try {
          if (!fs.existsSync(root)) continue
          const entries = fs.readdirSync(root).filter((n) => /^python3\d*$/i.test(n)).sort().reverse()
          for (const entry of entries) {
            const candidate = path.join(root, entry, 'python.exe')
            if (fs.existsSync(candidate)) return candidate
          }
        } catch {
          // Bỏ qua thư mục không có quyền đọc
        }
      }
      for (const extra of [
        path.join(userProfile, 'anaconda3', 'python.exe'),
        path.join(userProfile, 'miniconda3', 'python.exe'),
        'C:\\ProgramData\\anaconda3\\python.exe',
      ]) {
        if (fs.existsSync(extra)) return extra
      }
      return null
    }

    return 'python3'
  }

  const runPythonCli = (
    args: string[],
    apiKey?: string,
    model?: string,
    onProgress?: (data: Record<string, unknown>) => void,
  ): Promise<Record<string, unknown>> =>
    new Promise((resolve, reject) => {
      const py = resolvePython()
      if (!py) {
        reject(new Error('PYTHON_UNAVAILABLE: Máy chưa cài đặt Python 3 (hoặc chưa cài thư viện Python cần thiết).'))
        return
      }
      const env = {
        ...process.env,
        PYTHONIOENCODING: 'utf-8',
        PYTHONUTF8: '1',
        PYTHONNOUSERSITE: '1',
      } as NodeJS.ProcessEnv
      if (apiKey?.trim()) env.GEMINI_API_KEY = apiKey.trim()
      if (model?.trim()) env.GEMINI_MODEL = model.trim()

      const child = spawn(py, [cliScript, ...args], { cwd: backendDir, env })
      const outChunks: Buffer[] = []
      const errChunks: Buffer[] = []
      let lineBuf = ''

      child.stdout.on('data', (d) => {
        const buf = Buffer.from(d)
        outChunks.push(buf)
        if (onProgress) {
          lineBuf += buf.toString('utf8')
          const parts = lineBuf.split(/\r?\n/)
          lineBuf = parts.pop() ?? ''
          for (const line of parts) {
            const trimmed = line.trim()
            if (!trimmed.startsWith('{')) continue
            try {
              const obj = JSON.parse(trimmed) as Record<string, unknown>
              if (obj.event === 'progress') onProgress(obj)
            } catch {
              // Bỏ qua dòng không phải JSON progress
            }
          }
        }
      })
      child.stderr.on('data', (d) => errChunks.push(Buffer.from(d)))
      child.on('error', (err) => reject(new Error(`PYTHON_UNAVAILABLE: Không chạy được Python (${py}): ${err.message}`)))
      child.on('close', (code) => {
        const stdout = Buffer.concat(outChunks).toString('utf8').trim()
        const stderr = Buffer.concat(errChunks).toString('utf8').trim()
        const looksMissingPy =
          code === 9009 ||
          /microsoft store|was not found|modulenotfounderror|no module named/i.test(stderr) ||
          stderr.includes('\uFFFD')
        if (!stdout) {
          if (looksMissingPy) {
            reject(
              new Error(
                'PYTHON_UNAVAILABLE: Máy chưa cài đặt Python 3 hoặc thiếu thư viện Python (pymupdf / python-docx / google-genai).',
              ),
            )
            return
          }
          reject(new Error(stderr || 'Python backend không trả về dữ liệu.'))
          return
        }
        try {
          // Lấy dòng JSON kết quả cuối cùng (bỏ qua các dòng event progress)
          const lines = stdout.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.startsWith('{'))
          let parsed: Record<string, unknown> | null = null
          for (let i = lines.length - 1; i >= 0; i--) {
            try {
              const obj = JSON.parse(lines[i]) as Record<string, unknown>
              if (obj.event !== 'progress') {
                parsed = obj
                break
              }
            } catch {
              // Bỏ qua
            }
          }
          if (!parsed) throw new Error(stderr || stdout.slice(0, 400))
          if (parsed.ok === false) reject(new Error(String(parsed.error || stderr || 'Lỗi Python backend')))
          else resolve(parsed)
        } catch {
          reject(new Error(stderr || stdout.slice(0, 400)))
        }
      })
    })

  ipcMain.handle('backend:check', () => runPythonCli(['check']))

  ipcMain.handle('backend:read-file-bytes', async (_ev, filePath: string) => {
    if (!filePath || !fs.existsSync(filePath)) {
      throw new Error('Không tìm thấy file đã chọn.')
    }
    return new Uint8Array(fs.readFileSync(filePath))
  })

  ipcMain.handle('backend:pick-pdf', async () => {
    const picked = await dialog.showOpenDialog({
      title: 'Chọn file PDF (Đề thi, Sách, Tài liệu Google / Cốc Cốc / WPS PDF...)',
      filters: [
        { name: 'PDF Documents', extensions: ['pdf'] },
        { name: 'Tất cả file', extensions: ['*'] },
      ],
      properties: ['openFile'],
    })
    if (picked.canceled || picked.filePaths.length === 0) return { canceled: true }
    const filePath = picked.filePaths[0]
    return {
      canceled: false,
      filePath,
      fileName: path.basename(filePath, path.extname(filePath)),
    }
  })

  ipcMain.handle(
    'backend:import-pdf',
    async (
      _ev,
      opts?: {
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
      },
    ) => {
      let srcPath = opts?.inputPath?.trim()
      if (!srcPath) {
        const picked = await dialog.showOpenDialog({
          title: 'Chọn file PDF (Đề thi, Sách, Tài liệu...)',
          filters: [
            { name: 'PDF Documents', extensions: ['pdf'] },
            { name: 'Tất cả file', extensions: ['*'] },
          ],
          properties: ['openFile'],
        })
        if (picked.canceled || picked.filePaths.length === 0) return { canceled: true }
        srcPath = picked.filePaths[0]
      }
      const args = ['split-pdf', '--input', srcPath]
      if (opts?.fullResolution) {
        args.push('--full-res', '--gap-px', '0')
      } else {
        if (typeof opts?.gapPx === 'number' && opts.gapPx >= 0) args.push('--gap-px', String(Math.round(opts.gapPx)))
        if (typeof opts?.gapPart1Px === 'number' && opts.gapPart1Px >= 0)
          args.push('--gap-p1', String(Math.round(opts.gapPart1Px)))
        if (typeof opts?.gapPart2Px === 'number' && opts.gapPart2Px >= 0)
          args.push('--gap-p2', String(Math.round(opts.gapPart2Px)))
        if (typeof opts?.gapPart3Px === 'number' && opts.gapPart3Px >= 0)
          args.push('--gap-p3', String(Math.round(opts.gapPart3Px)))
        if (opts?.autoDetect) args.push('--auto-detect')
      }
      if (opts?.extractAnswers) {
        args.push('--extract-answers')
        if (opts?.useGemini) args.push('--use-gemini')
      } else {
        args.push('--skip-answers')
      }
      const res = await runPythonCli(args, opts?.extractAnswers ? opts?.apiKey : undefined, opts?.model)
      return {
        ...res,
        fileName: res.fileName || path.basename(srcPath, path.extname(srcPath)),
      }
    },
  )

  ipcMain.handle('backend:pick-ocr-files', async () => {
    const picked = await dialog.showOpenDialog({
      title: 'Chọn 1 file PDF hoặc nhiều ảnh đề thi để OCR sang Word (.docx)',
      filters: [{ name: 'Đề thi (PDF / Ảnh)', extensions: ['pdf', 'png', 'jpg', 'jpeg', 'webp'] }],
      properties: ['openFile', 'multiSelections'],
    })
    if (picked.canceled || picked.filePaths.length === 0) return { canceled: true, files: [] }

    const files = picked.filePaths.map((fp) => {
      const ext = path.extname(fp).toLowerCase()
      const isPdf = ext === '.pdf'
      let thumbnailDataURL: string | undefined
      if (!isPdf) {
        try {
          const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg'
          thumbnailDataURL = `data:${mime};base64,${fs.readFileSync(fp).toString('base64')}`
        } catch {
          // Bỏ qua nếu không đọc được thumbnail
        }
      }
      return {
        filePath: fp,
        fileName: path.basename(fp),
        isPdf,
        thumbnailDataURL,
      }
    })
    return { canceled: false, files }
  })

  ipcMain.handle(
    'backend:ocr-word',
    async (ev, opts?: { inputPaths?: string[]; apiKey?: string; model?: string }) => {
      let srcPaths = (opts?.inputPaths ?? []).filter(Boolean)
      if (srcPaths.length === 0) {
        const picked = await dialog.showOpenDialog({
          title: 'Chọn file PDF hoặc nhiều ảnh đề thi để OCR sang Word (.docx)',
          filters: [{ name: 'Đề thi (PDF / Ảnh)', extensions: ['pdf', 'png', 'jpg', 'jpeg', 'webp'] }],
          properties: ['openFile', 'multiSelections'],
        })
        if (picked.canceled || picked.filePaths.length === 0) return { canceled: true }
        srcPaths = picked.filePaths
      }

      const defaultOut = srcPaths[0].replace(/\.[^.]+$/, '') + '_OCR.docx'
      const saved = await dialog.showSaveDialog({
        title: 'Lưu file Word (.docx)',
        defaultPath: defaultOut,
        filters: [{ name: 'Microsoft Word', extensions: ['docx'] }],
      })
      if (saved.canceled || !saved.filePath) return { canceled: true }

      const tmpJson = path.join(os.tmpdir(), `chem-ocr-inputs-${Date.now()}.json`)
      fs.writeFileSync(tmpJson, JSON.stringify({ inputs: srcPaths }), 'utf8')
      try {
        return await runPythonCli(
          ['ocr-docx', '--inputs-json', tmpJson, '--output', saved.filePath],
          opts?.apiKey,
          opts?.model,
          (prog) => ev.sender.send('ocr:progress', prog),
        )
      } finally {
        fs.rmSync(tmpJson, { force: true })
      }
    },
  )

  ipcMain.handle(
    'backend:extract-answers',
    async (
      ev,
      opts?: { inputPath?: string; useGemini?: boolean; solveWithAi?: boolean; apiKey?: string; model?: string },
    ) => {
      let srcPath = opts?.inputPath?.trim()
      if (!srcPath) {
        const picked = await dialog.showOpenDialog({
          title: 'Chọn file PDF / ảnh cần bóc tách hoặc giải đáp án',
          filters: [{ name: 'Đề thi / Bảng đáp án', extensions: ['pdf', 'png', 'jpg', 'jpeg'] }],
          properties: ['openFile'],
        })
        if (picked.canceled || picked.filePaths.length === 0) return { canceled: true }
        srcPath = picked.filePaths[0]
      }
      const args = ['extract-answers', '--input', srcPath]
      if (opts?.solveWithAi) args.push('--solve-with-ai')
      else if (opts?.useGemini) args.push('--use-gemini')
      const res = await runPythonCli(args, opts?.apiKey, opts?.model, (prog) =>
        ev.sender.send('answers:progress', prog),
      )
      return {
        ...res,
        filePath: srcPath,
        fileName: path.basename(srcPath, path.extname(srcPath)),
      }
    },
  )

  ipcMain.handle(
    'backend:export-answers-docx',
    async (_ev, opts: { answers: Record<string, unknown>; defaultName?: string }) => {
      const baseName = (opts?.defaultName || 'DapAn').replace(/[\\/:*?"<>|]/g, '_')
      const saved = await dialog.showSaveDialog({
        title: 'Lưu bảng đáp án sang Word (.docx)',
        defaultPath: `${baseName}_DapAn.docx`,
        filters: [{ name: 'Microsoft Word', extensions: ['docx'] }],
      })
      if (saved.canceled || !saved.filePath) return { canceled: true }
      const tmpJson = path.join(os.tmpdir(), `chem-answers-${Date.now()}.json`)
      fs.writeFileSync(tmpJson, JSON.stringify(opts.answers ?? {}), 'utf8')
      try {
        const args = ['export-answers-docx', '--input-json', tmpJson, '--output', saved.filePath]
        if (opts?.defaultName?.trim()) args.push('--title', opts.defaultName.trim())
        return await runPythonCli(args)
      } finally {
        fs.rmSync(tmpJson, { force: true })
      }
    },
  )

  ipcMain.handle(
    'backend:export-pdf',
    async (_ev, opts: { images: string[]; defaultName?: string; pageMode?: 'fit' | 'a4' }) => {
      const imgs = Array.isArray(opts?.images) ? opts.images : []
      if (imgs.length === 0) throw new Error('Không có trang nào để xuất PDF.')
      const baseName = (opts?.defaultName || 'SoTayHoaHoc').replace(/[\\/:*?"<>|]/g, '_')
      const saved = await dialog.showSaveDialog({
        title: 'Xuất Sổ tay / Trang sang PDF',
        defaultPath: `${baseName}.pdf`,
        filters: [{ name: 'PDF Document', extensions: ['pdf'] }],
      })
      if (saved.canceled || !saved.filePath) return { canceled: true }

      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chem-export-pdf-'))
      try {
        const imagePaths: string[] = []
        for (let i = 0; i < imgs.length; i++) {
          const dataUrl = imgs[i]
          const b64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl
          const imgPath = path.join(tmpDir, `page_${String(i + 1).padStart(3, '0')}.png`)
          fs.writeFileSync(imgPath, Buffer.from(b64, 'base64'))
          imagePaths.push(imgPath)
        }
        const manifestPath = path.join(tmpDir, 'manifest.json')
        fs.writeFileSync(manifestPath, JSON.stringify({ images: imagePaths }), 'utf8')
        const pageMode = opts?.pageMode === 'a4' ? 'a4' : 'fit'
        return await runPythonCli([
          'export-pdf',
          '--manifest',
          manifestPath,
          '--output',
          saved.filePath,
          '--page-mode',
          pageMode,
        ])
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true })
      }
    },
  )

  ipcMain.handle(
    'backend:overwrite-pdf',
    async (
      _ev,
      opts: { sourcePdfPath: string; overlays: { pageIndex: number; dataURL: string }[] },
    ) => {
      const srcPath = opts?.sourcePdfPath?.trim()
      if (!srcPath) throw new Error('Không xác định được đường dẫn file PDF gốc.')
      if (!fs.existsSync(srcPath)) throw new Error(`File PDF gốc không còn tồn tại: ${srcPath}`)

      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chem-overwrite-pdf-'))
      try {
        const overlays: { pageIndex: number; imagePath: string }[] = []
        for (let i = 0; i < (opts.overlays ?? []).length; i++) {
          const item = opts.overlays[i]
          const b64 = item.dataURL.includes(',') ? item.dataURL.split(',')[1] : item.dataURL
          const imgPath = path.join(tmpDir, `ov_${String(item.pageIndex).padStart(4, '0')}_${i}.png`)
          fs.writeFileSync(imgPath, Buffer.from(b64, 'base64'))
          overlays.push({ pageIndex: item.pageIndex, imagePath: imgPath })
        }
        const manifestPath = path.join(tmpDir, 'manifest.json')
        fs.writeFileSync(manifestPath, JSON.stringify({ overlays }), 'utf8')
        return await runPythonCli(['overwrite-pdf', '--source', srcPath, '--manifest', manifestPath])
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true })
      }
    },
  )

  ipcMain.handle(
    'backend:export-pdf-fullres',
    async (
      _ev,
      opts: {
        sourcePdfPath: string
        overlays: { pageIndex: number; dataURL: string }[]
        defaultName?: string
      },
    ) => {
      const srcPath = opts?.sourcePdfPath?.trim()
      if (!srcPath) throw new Error('Không xác định được đường dẫn file PDF gốc.')
      if (!fs.existsSync(srcPath)) throw new Error(`File PDF gốc không còn tồn tại: ${srcPath}`)

      const baseName = (opts?.defaultName || path.basename(srcPath, '.pdf') + '_FullRes').replace(/[\\/:*?"<>|]/g, '_')
      const saved = await dialog.showSaveDialog({
        title: 'Xuất PDF Full Resolution (giữ nguyên vector PDF gốc)',
        defaultPath: `${baseName}.pdf`,
        filters: [{ name: 'PDF Document', extensions: ['pdf'] }],
      })
      if (saved.canceled || !saved.filePath) return { canceled: true }

      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chem-export-fullres-'))
      try {
        const overlays: { pageIndex: number; imagePath: string }[] = []
        for (let i = 0; i < (opts.overlays ?? []).length; i++) {
          const item = opts.overlays[i]
          const b64 = item.dataURL.includes(',') ? item.dataURL.split(',')[1] : item.dataURL
          const imgPath = path.join(tmpDir, `ov_${String(item.pageIndex).padStart(4, '0')}_${i}.png`)
          fs.writeFileSync(imgPath, Buffer.from(b64, 'base64'))
          overlays.push({ pageIndex: item.pageIndex, imagePath: imgPath })
        }
        const manifestPath = path.join(tmpDir, 'manifest.json')
        fs.writeFileSync(manifestPath, JSON.stringify({ overlays }), 'utf8')
        return await runPythonCli([
          'export-pdf-fullres',
          '--source',
          srcPath,
          '--manifest',
          manifestPath,
          '--output',
          saved.filePath,
        ])
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true })
      }
    },
  )

  ipcMain.handle('backend:open-file', async (_ev, filePath: string) => {
    if (!filePath) return ''
    return shell.openPath(filePath)
  })

  // ==================== THƯ VIỆN DỤNG CỤ THÍ NGHIỆM (RESHIKI FOLDER & CHEMDRAW .CTP) ====================
  interface StoredLabwareEntry {
    id: string
    name: string
    category: string
    fileName: string
    mimeType: string
    width: number
    height: number
  }

  const labwareRoot = path.join(app.getPath('userData'), 'labware')
  const getPackDir = (pack: 'reshiki' | 'chemdraw') => {
    const dir = path.join(labwareRoot, pack)
    fs.mkdirSync(dir, { recursive: true })
    return dir
  }

  const readManifest = (pack: 'reshiki' | 'chemdraw'): StoredLabwareEntry[] => {
    const mf = path.join(getPackDir(pack), 'manifest.json')
    if (!fs.existsSync(mf)) return []
    try {
      const parsed = JSON.parse(fs.readFileSync(mf, 'utf8'))
      return Array.isArray(parsed) ? parsed : []
    } catch {
      return []
    }
  }

  const writeManifest = (pack: 'reshiki' | 'chemdraw', entries: StoredLabwareEntry[]) => {
    const mf = path.join(getPackDir(pack), 'manifest.json')
    fs.writeFileSync(mf, JSON.stringify(entries, null, 2), 'utf8')
  }

  const hydrateManifest = (pack: 'reshiki' | 'chemdraw') => {
    const dir = getPackDir(pack)
    const entries = readManifest(pack)
    const out: (StoredLabwareEntry & { dataURL: string })[] = []
    for (const e of entries) {
      const fp = path.join(dir, e.fileName)
      if (!fs.existsSync(fp)) continue
      try {
        const buf = fs.readFileSync(fp)
        out.push({
          ...e,
          dataURL: `data:${e.mimeType};base64,${buf.toString('base64')}`,
        })
      } catch {
        // Bỏ qua file lỗi
      }
    }
    return out
  }

  ipcMain.handle('labware:list', async () => ({
    reshiki: hydrateManifest('reshiki'),
    chemdraw: hydrateManifest('chemdraw'),
  }))

  ipcMain.handle('labware:import-reshiki-folder', async () => {
    const picked = await dialog.showOpenDialog({
      title: 'Chọn thư mục chứa dụng cụ thí nghiệm ReShiki (.svg / .png)',
      properties: ['openDirectory'],
    })
    if (picked.canceled || picked.filePaths.length === 0) return { canceled: true }

    const rootDir = picked.filePaths[0]
    const destDir = getPackDir('reshiki')
    const entries = readManifest('reshiki')
    let added = 0

    const scan = (dir: string, relCategory: string) => {
      for (const dirent of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, dirent.name)
        if (dirent.isDirectory()) {
          scan(full, dirent.name)
          continue
        }
        const ext = path.extname(dirent.name).toLowerCase()
        if (ext !== '.svg' && ext !== '.png') continue
        const id = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`
        const destName = `${id}${ext}`
        fs.copyFileSync(full, path.join(destDir, destName))
        entries.push({
          id,
          name: path.basename(dirent.name, ext),
          category: relCategory || 'Chung',
          fileName: destName,
          mimeType: ext === '.svg' ? 'image/svg+xml' : 'image/png',
          width: 150,
          height: 150,
        })
        added++
      }
    }

    scan(rootDir, path.basename(rootDir))
    writeManifest('reshiki', entries)
    return { canceled: false, added, items: hydrateManifest('reshiki') }
  })

  ipcMain.handle('labware:import-chemdraw-ctp', async () => {
    const picked = await dialog.showOpenDialog({
      title: 'Chọn file Template ChemDraw (.ctp / .cdx / .cdxml / .svg / .png)',
      filters: [{ name: 'ChemDraw Templates', extensions: ['ctp', 'cdx', 'cdxml', 'svg', 'png'] }],
      properties: ['openFile', 'multiSelections'],
    })
    if (picked.canceled || picked.filePaths.length === 0) return { canceled: true }

    const destDir = getPackDir('chemdraw')
    const entries = readManifest('chemdraw')
    let added = 0

    for (const srcPath of picked.filePaths) {
      const ext = path.extname(srcPath).toLowerCase()
      const catName = path.basename(srcPath, ext)
      if (ext === '.ctp' || ext === '.cdx' || ext === '.cdxml') {
        const tmpOut = fs.mkdtempSync(path.join(os.tmpdir(), 'chem-ctp-'))
        try {
          const parsed = (await runPythonCli(['parse-ctp', '--input', srcPath, '--out-dir', tmpOut])) as {
            items?: { name: string; filePath: string; width: number; height: number }[]
          }
          for (const it of parsed.items ?? []) {
            const id = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`
            const destName = `${id}.svg`
            fs.copyFileSync(it.filePath, path.join(destDir, destName))
            entries.push({
              id,
              name: it.name,
              category: catName,
              fileName: destName,
              mimeType: 'image/svg+xml',
              width: it.width || 160,
              height: it.height || 160,
            })
            added++
          }
        } finally {
          fs.rmSync(tmpOut, { recursive: true, force: true })
        }
      } else if (ext === '.svg' || ext === '.png') {
        const id = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`
        const destName = `${id}${ext}`
        fs.copyFileSync(srcPath, path.join(destDir, destName))
        entries.push({
          id,
          name: catName,
          category: catName,
          fileName: destName,
          mimeType: ext === '.svg' ? 'image/svg+xml' : 'image/png',
          width: 160,
          height: 160,
        })
        added++
      }
    }

    writeManifest('chemdraw', entries)
    return { canceled: false, added, items: hydrateManifest('chemdraw') }
  })

  ipcMain.handle('labware:delete-item', async (_ev, opts: { pack: 'reshiki' | 'chemdraw'; id: string }) => {
    const dir = getPackDir(opts.pack)
    const entries = readManifest(opts.pack)
    const target = entries.find((e) => e.id === opts.id)
    if (target) fs.rmSync(path.join(dir, target.fileName), { force: true })
    const next = entries.filter((e) => e.id !== opts.id)
    writeManifest(opts.pack, next)
    return { ok: true, items: hydrateManifest(opts.pack) }
  })

  ipcMain.handle(
    'templates:update-item',
    async (_ev, opts: { pack: 'reshiki' | 'chemdraw'; id: string; name?: string; category?: string }) => {
      const entries = readManifest(opts.pack)
      const next = entries.map((e) => {
        if (e.id !== opts.id) return e
        return {
          ...e,
          name: opts.name?.trim() ? opts.name.trim() : e.name,
          category: opts.category?.trim() ? opts.category.trim() : e.category,
        }
      })
      writeManifest(opts.pack, next)
      return { ok: true, items: hydrateManifest(opts.pack) }
    },
  )

  ipcMain.handle(
    'templates:rename-category',
    async (_ev, opts: { pack: 'reshiki' | 'chemdraw'; oldCategory: string; newCategory: string }) => {
      const clean = opts.newCategory.trim()
      if (!clean) return { ok: false, items: hydrateManifest(opts.pack) }
      const entries = readManifest(opts.pack)
      const next = entries.map((e) => (e.category === opts.oldCategory ? { ...e, category: clean } : e))
      writeManifest(opts.pack, next)
      return { ok: true, items: hydrateManifest(opts.pack) }
    },
  )

  ipcMain.handle(
    'templates:delete-category',
    async (_ev, opts: { pack: 'reshiki' | 'chemdraw'; category: string }) => {
      const dir = getPackDir(opts.pack)
      const entries = readManifest(opts.pack)
      for (const e of entries) {
        if (e.category === opts.category) fs.rmSync(path.join(dir, e.fileName), { force: true })
      }
      const next = entries.filter((e) => e.category !== opts.category)
      writeManifest(opts.pack, next)
      return { ok: true, items: hydrateManifest(opts.pack) }
    },
  )

  // ==================== TỰ ĐỘNG CẬP NHẬT (GITHUB RELEASES + DELTA BLOCKMAP) ====================
  autoUpdater.autoDownload = false
  autoUpdater.autoInstallOnAppQuit = true
  autoUpdater.allowDowngrade = false

  let manualUpdateCheck = false
  const sendUpdaterStatus = (payload: {
    state: 'idle' | 'checking' | 'available' | 'not-available' | 'downloading' | 'downloaded' | 'error'
    version?: string
    percent?: number
    message?: string
  }) => {
    for (const w of BrowserWindow.getAllWindows()) {
      if (!w.isDestroyed()) {
        w.webContents.send('updater:status', payload)
      }
    }
  }

  autoUpdater.on('checking-for-update', () => {
    if (manualUpdateCheck) sendUpdaterStatus({ state: 'checking' })
  })
  autoUpdater.on('update-available', (info) => {
    sendUpdaterStatus({ state: 'available', version: info.version })
  })
  autoUpdater.on('update-not-available', () => {
    if (manualUpdateCheck) sendUpdaterStatus({ state: 'not-available', version: app.getVersion() })
    manualUpdateCheck = false
  })
  autoUpdater.on('download-progress', (p) => {
    sendUpdaterStatus({ state: 'downloading', percent: Math.round(p.percent) })
  })
  autoUpdater.on('update-downloaded', (info) => {
    sendUpdaterStatus({ state: 'downloaded', version: info.version, percent: 100 })
  })
  autoUpdater.on('error', (err) => {
    // Khi chạy offline hoặc kiểm tra ngầm lúc khởi động -> im lặng tuyệt đối không làm phiền người dùng
    if (manualUpdateCheck) {
      sendUpdaterStatus({
        state: 'error',
        message: err instanceof Error ? err.message : String(err),
      })
    }
    manualUpdateCheck = false
  })

  ipcMain.handle('updater:get-version', () => app.getVersion())

  ipcMain.handle('updater:check', async () => {
    if (!app.isPackaged) {
      sendUpdaterStatus({
        state: 'not-available',
        version: app.getVersion(),
        message: 'Đang chạy ở chế độ phát triển (dev).',
      })
      return { ok: true, dev: true, version: app.getVersion() }
    }
    manualUpdateCheck = true
    try {
      await autoUpdater.checkForUpdates()
      return { ok: true }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      sendUpdaterStatus({ state: 'error', message: msg })
      manualUpdateCheck = false
      return { ok: false, error: msg }
    }
  })

  ipcMain.handle('updater:download', async () => {
    if (!app.isPackaged) return { ok: false, error: 'Chỉ hỗ trợ trên bản đóng gói.' }
    try {
      sendUpdaterStatus({ state: 'downloading', percent: 0 })
      await autoUpdater.downloadUpdate()
      return { ok: true }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      sendUpdaterStatus({ state: 'error', message: msg })
      return { ok: false, error: msg }
    }
  })

  ipcMain.handle('updater:install', () => {
    // Tắt app và tự nâng cấp đè trực tiếp vào đúng thư mục cài cũ rồi mở lại app
    autoUpdater.quitAndInstall(false, true)
    return { ok: true }
  })

  createWindow()
  // Kiểm tra cập nhật ngầm sau khi khởi động 6 giây (chỉ trên bản đã đóng gói, im lặng nếu máy offline)
  if (app.isPackaged) {
    setTimeout(() => {
      manualUpdateCheck = false
      void autoUpdater.checkForUpdates().catch(() => {})
    }, 6000)
  }
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

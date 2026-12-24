import { app, BrowserWindow, net, protocol } from 'electron'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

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
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

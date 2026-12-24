import { contextBridge, ipcRenderer } from 'electron'

// Cầu nối an toàn main <-> renderer (hỗ trợ copy/paste ảnh SVG + PNG nhúng dữ liệu hóa học 2 chiều với Word).
contextBridge.exposeInMainWorld('desktop', {
  platform: process.platform,
  writeChemWord: (payload: { pngBytes: Uint8Array; svgText: string; html: string }): Promise<boolean> =>
    ipcRenderer.invoke('chem-clipboard:write-word', payload),
  readChemClipboard: (): Promise<{ pngList: Uint8Array[]; svgList: string[]; text: string }> =>
    ipcRenderer.invoke('chem-clipboard:read'),
})

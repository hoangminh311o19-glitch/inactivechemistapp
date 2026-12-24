import { contextBridge } from 'electron'

// Cầu nối an toàn main <-> renderer. Các API (lưu file, OCR...) sẽ thêm ở giai đoạn sau.
contextBridge.exposeInMainWorld('desktop', {
  platform: process.platform,
})

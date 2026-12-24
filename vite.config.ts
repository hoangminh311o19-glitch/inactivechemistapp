import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import electron from 'vite-plugin-electron/simple'

// base './' là bắt buộc: khi đóng gói Electron tải file:// nên đường dẫn tuyệt đối "/" sẽ gây trắng màn hình.
export default defineConfig({
  base: './',
  // Nhúng font KaTeX (woff2) dạng data URI để chạy offline và nhúng được vào SVG khi chèn công thức.
  build: { assetsInlineLimit: 1_000_000 },
  plugins: [
    react(),
    tailwindcss(),
    electron({
      main: { entry: 'electron/main.ts' },
      preload: { input: 'electron/preload.ts' },
    }),
  ],
})

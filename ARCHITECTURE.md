# ARCHITECTURE.md

Ứng dụng Desktop dạy Hóa học, chạy **local/offline** trên laptop. Các prompt sau PHẢI bám theo tài liệu này.

## Tech stack

| Lớp | Công nghệ |
| --- | --- |
| Desktop shell | Electron (`main` + `preload`, `contextIsolation: true`, `nodeIntegration: false`) |
| Build | Vite + `vite-plugin-electron/simple` (`base: './'` để tránh trắng màn hình khi `file://`) |
| UI | React 18 + TypeScript (strict) |
| Style | Tailwind CSS v4 (`@import 'tailwindcss'`, plugin `@tailwindcss/vite`) |
| State | Zustand + middleware `persist` (localStorage, key `chem-teacher-store`) |
| Bảng viết tay | `@excalidraw/excalidraw` |
| Công thức Hóa | `katex` + `katex/contrib/mhchem` (font woff2 inline vào bundle qua `assetsInlineLimit`) |
| Icon | `lucide-react` |

## Cấu trúc thư mục

```text
electron/
  main.ts            # tạo BrowserWindow; dev: loadURL, prod: giao thức app:// phục vụ dist/
  preload.ts         # contextBridge -> window.desktop (API an toàn main <-> renderer)
src/
  main.tsx           # entry React (import setup-assets trước App)
  setup-assets.ts    # cấu hình window.EXCALIDRAW_ASSET_PATH nạp font local offline
  App.tsx            # layout 2 chế độ + phím tắt Ctrl+Tab + WidgetHost
  index.css          # Tailwind + override nền Excalidraw
  data/
    elements.ts      # dữ liệu 118 nguyên tố hóa học (Z, ký hiệu, tên EN/VI, M, độ âm điện, cấu hình e)
    commonCompounds.ts # thư viện 76 hợp chất hữu cơ phổ biến (Tên thông thường, IUPAC, CTPT, M, buildGraph 2D)
  store/
    useAppStore.ts   # TOÀN BỘ state: mode, background, showFrame169, pages, currentPageId, widget
  components/
    canvas/          # DrawingCanvas (Excalidraw, tự lưu) + boardApi (getViewport, insertText, insertImage, insertImageAt, inkColor)
    prep-mode/       # Sidebar (danh sách trang, Import PDF/OCR placeholder), TopToolbar
    teach-mode/      # FloatingDock (dock nổi), FrameOverlay (khung 16:9 nét đứt)
    widgets/         # PeriodicTableModal (Ctrl+P), ChemFormulaModal (KaTeX + Auto-subscript), OrganicCanvasOverlay (vẽ hữu cơ trực tiếp toàn màn hình trên bảng, Alt+O, ACS 1996 + Times New Roman + SMILES), StickerDrawer, WidgetButtons, WidgetHost
dist/ , dist-electron/   # output build (không commit)
```

## Mô hình 2 chế độ

- `mode: 'prep' | 'teach'`, chuyển bằng nút hoặc **Ctrl + Tab** (`toggleMode`).
- **Prep**: TopToolbar + Sidebar + canvas.
- **Teach**: ẩn Sidebar/TopToolbar, canvas 100%, hiện `FloatingDock` (trang trước/sau, khung 16:9, đổi nền, về Prep).
- `DrawingCanvas` luôn ở **cùng vị trí trong cây React** và dùng `key={currentPageId}`: đổi mode không mất nét vẽ, đổi trang thì nạp scene mới.

## Lưu dữ liệu

- Mỗi `Page = { id, title, scene: { elements, files } }`; scene là JSON thô của Excalidraw.
- `DrawingCanvas.onChange` → debounce 500ms → `saveScene(pageId, scene)`; flush khi đổi trang/đóng cửa sổ.
- `persist` chỉ lưu `pages`, `currentPageId`, `background` (mode luôn khởi động ở Prep).
- Nền (`white` | `chalkboard`) do wrapper CSS điều khiển; Excalidraw để `viewBackgroundColor: 'transparent'` và `theme` light/dark.

## Quy ước

1. State dùng chung chỉ ở `useAppStore.ts`; component dùng selector (`useAppStore(s => s.x)`). State cục bộ UI thì dùng `useState`.
2. Mỗi thư mục `components/<khu-vực>/` chỉ chứa component của khu vực đó; không import chéo giữa `prep-mode` và `teach-mode` (dùng store).
3. Widget mới: thư mục riêng trong `src/components/widgets/<ten>/`, đăng ký qua store, không sửa lõi canvas.
4. Chỉ renderer gọi API hệ thống qua `window.desktop` (khai báo ở `preload.ts`); không bật `nodeIntegration`.
5. Offline-first: không gọi CDN/mạng; font/asset phải nằm trong bundle.
6. Code TypeScript strict, comment/biến bằng tiếng Anh, giao diện tiếng Việt. Icon dùng `lucide-react`.
7. Chạy `npm run build` (gồm `tsc --noEmit`) trước khi hoàn tất mỗi bước.

## Lệnh

- `npm run dev` — chạy dev (Vite + tự mở cửa sổ Electron, hot reload).
- `npm run start` — build rồi chạy bản production local.
- `npm run build` — typecheck + build `dist/` và `dist-electron/`.

## Lộ trình sau (chưa làm)

Import PDF, OCR to Word, ghi video, xuất/nhập file bài giảng.

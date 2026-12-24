// Font Excalidraw nạp từ thư mục local (public/excalidraw-assets) thay vì CDN => chạy offline.
// Dùng document.baseURI để đúng cả khi tải qua file://.
;(window as unknown as { EXCALIDRAW_ASSET_PATH: string }).EXCALIDRAW_ASSET_PATH = new URL(
  './excalidraw-assets/',
  document.baseURI,
).href

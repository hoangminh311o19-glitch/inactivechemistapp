import katex from 'katex'
import 'katex/contrib/mhchem' // bật \ce{...} và \pu{...}
import 'katex/dist/katex.min.css'
import katexCssRaw from 'katex/dist/katex.min.css?inline'

// Ưu tiên font Times New Roman (hệ thống offline) cho chữ & số trong công thức Hóa học KaTeX,
// vẫn giữ fallback KaTeX_Main cho ký hiệu đặc biệt / mũi tên phản ứng.
const TIMES_OVERRIDE = `
.katex,
.katex .mathrm,
.katex .mord,
.katex .text,
.katex .mathnormal,
.katex .mathbf,
.katex .mathit {
  font-family: "Times New Roman", Times, KaTeX_Main, serif !important;
}
`

// Chỉ giữ font woff2 khi nhúng vào SVG xuất ảnh (Chromium/Electron luôn hỗ trợ)
const katexCss = katexCssRaw.replace(/,url\([^)]*\)\s*format\("(?:woff|truetype)"\)/g, '') + TIMES_OVERRIDE

let styleInjected = false
export function ensureKatexStyle() {
  if (styleInjected) return
  const el = document.createElement('style')
  el.textContent = TIMES_OVERRIDE
  document.head.appendChild(el)
  styleInjected = true
}

/** Chuẩn hóa đầu vào: nếu người dùng chỉ gõ "Fe + 2HCl -> ..." thì tự bọc \ce{...}. */
export const toTex = (input: string) => (input.includes('\\') ? input : `\\ce{${input}}`)

export function renderHtml(tex: string): string {
  return katex.renderToString(toTex(tex), { throwOnError: false, displayMode: true, output: 'html' })
}

// Trong dev, url font là đường dẫn server => đổi sang data URI để SVG độc lập. Bản build đã là data URI.
let embeddableCss: Promise<string> | null = null
function getEmbeddableCss(): Promise<string> {
  embeddableCss ??= (async () => {
    const urls = [...new Set([...katexCss.matchAll(/url\(([^)]+)\)/g)].map((m) => m[1].replace(/["']/g, '')))]
    let css = katexCss
    for (const url of urls) {
      if (url.startsWith('data:')) continue
      try {
        const res = await fetch(url)
        if (!res.ok) continue
        const blob = await res.blob()
        const dataUrl = await new Promise<string>((resolve) => {
          const r = new FileReader()
          r.onload = () => resolve(r.result as string)
          r.readAsDataURL(blob)
        })
        css = css.split(url).join(dataUrl)
      } catch {
        // Bỏ qua nếu font không tải được, dùng Times New Roman hệ thống
      }
    }
    return css
  })()
  return embeddableCss
}

export interface RenderedImage {
  dataURL: string
  mimeType: string
  width: number
  height: number
}

const SCALE = 3 // độ phân giải PNG x3 để chữ sắc nét khi phóng to

/** KaTeX HTML -> SVG (foreignObject, nhúng font) -> PNG x3. Lỗi canvas thì trả SVG. */
export async function renderFormulaImage(tex: string, color: string): Promise<RenderedImage> {
  ensureKatexStyle()
  const css = await getEmbeddableCss()

  const box = document.createElement('div')
  box.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml')
  box.style.cssText = `position:fixed;left:-99999px;top:0;display:inline-block;padding:14px 18px;font-family:"Times New Roman",Times,serif;font-size:34px;line-height:1.3;white-space:nowrap;color:${color}`
  box.innerHTML = renderHtml(tex)
  document.body.appendChild(box)
  await document.fonts.ready
  const { width: w, height: h } = box.getBoundingClientRect()
  const width = Math.ceil(w)
  const height = Math.ceil(h)
  box.style.cssText = `display:inline-block;padding:14px 18px;font-family:"Times New Roman",Times,serif;font-size:34px;line-height:1.3;white-space:nowrap;color:${color};width:${width}px;height:${height}px;box-sizing:border-box`
  const body = new XMLSerializer().serializeToString(box)
  box.remove()

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">` +
    `<style><![CDATA[${css}]]></style>` +
    `<foreignObject x="0" y="0" width="${width}" height="${height}">${body}</foreignObject></svg>`
  const svgUrl = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)

  try {
    const img = new Image()
    img.src = svgUrl
    await img.decode()
    const canvas = document.createElement('canvas')
    canvas.width = width * SCALE
    canvas.height = height * SCALE
    const ctx = canvas.getContext('2d')!
    ctx.scale(SCALE, SCALE)
    ctx.drawImage(img, 0, 0, width, height)
    await new Promise((r) => setTimeout(r, 120)) // cho font data URI trong SVG kịp áp dụng
    ctx.clearRect(0, 0, width, height)
    ctx.drawImage(img, 0, 0, width, height)
    return { dataURL: canvas.toDataURL('image/png'), mimeType: 'image/png', width, height }
  } catch {
    return { dataURL: svgUrl, mimeType: 'image/svg+xml', width, height }
  }
}

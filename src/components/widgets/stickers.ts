export interface Sticker {
  id: string
  label: string
  /** Nội dung SVG trong viewBox 0 0 100 100; c = màu nét (đổi theo nền bảng) */
  body: (c: string) => string
  /** Tỷ lệ rộng/cao của viewBox (mặc định 1) */
  w?: number
}

const txt = (c: string, s: string, size: number, y: number) =>
  `<text x="50" y="${y}" text-anchor="middle" font-size="${size}" font-family="Arial, sans-serif" fill="${c}" stroke="none">${s}</text>`

export const STICKERS: Sticker[] = [
  {
    id: 'test-tube',
    label: 'Ống nghiệm',
    body: () =>
      `<path d="M38 10V70a12 12 0 0 0 24 0V10M34 10H66M38 52Q50 58 62 52"/>`,
  },
  {
    id: 'round-flask',
    label: 'Bình cầu đáy tròn',
    body: () =>
      `<path d="M42 10V38M58 10V38M38 10H62M42 38A28 28 0 1 0 58 38M24 68Q50 76 76 68"/>`,
  },
  {
    id: 'erlenmeyer',
    label: 'Bình tam giác',
    body: () => `<path d="M42 10V32L16 82H84L58 32V10M38 10H62M27 64H73"/>`,
  },
  {
    id: 'beaker',
    label: 'Cốc thủy tinh',
    body: () =>
      `<path d="M24 20V80a4 4 0 0 0 4 4H72a4 4 0 0 0 4-4V20M20 20H80M24 52H76M24 36H34M24 68H34"/>`,
  },
  {
    id: 'burette',
    label: 'Buret',
    body: () =>
      `<path d="M44 8V74M56 8V74M42 8H58M44 20H50M44 30H50M44 40H50M44 50H50M44 60H50M44 74L47 82H53L56 74M38 78H62M50 82V94"/>`,
  },
  {
    id: 'funnel',
    label: 'Phễu lọc',
    body: () => `<path d="M18 18H82L54 54V88M18 18L46 54V88M46 88H54M32 38H68"/>`,
  },
  {
    id: 'alcohol-lamp',
    label: 'Đèn cồn',
    body: (c) =>
      `<path d="M32 58Q20 84 36 88H64Q80 84 68 58ZM42 58V46H58V58M50 46V40M50 12Q62 26 50 38Q38 26 50 12Z"/><path d="M30 70H70" stroke="${c}"/>`,
  },
  {
    id: 'thermometer',
    label: 'Nhiệt kế',
    body: (c) =>
      `<path d="M44 16a6 6 0 0 1 12 0V60A14 14 0 1 1 44 60ZM50 26V72M56 30H62M56 42H62M56 54H62"/><circle cx="50" cy="73" r="6" fill="${c}"/>`,
  },
  {
    id: 'benzene',
    label: 'Vòng Benzene',
    body: () => `<path d="M50 14L81 32V68L50 86L19 68V32Z"/><circle cx="50" cy="50" r="20"/>`,
  },
  {
    id: 'cyclohexane',
    label: 'Cyclohexane (ghế)',
    body: () => `<path d="M10 62L38 46L64 58L90 42L62 30L34 44Z"/>`,
  },
  {
    id: 'reversible',
    label: 'Mũi tên thuận nghịch ⇌',
    body: () => `<path d="M10 40H90L78 28M90 60H10L22 72"/>`,
  },
  {
    id: 'arrow',
    label: 'Mũi tên phản ứng →',
    body: () => `<path d="M10 50H90M78 38L90 50L78 62"/>`,
  },
  {
    id: 'arrow-t',
    label: 'Mũi tên điều kiện t°',
    body: (c) => `<path d="M10 62H90M78 50L90 62L78 74"/>${txt(c, 't°', 24, 50)}`,
  },
  {
    id: 'arrow-xt',
    label: 'Mũi tên xt, t°',
    body: (c) => `<path d="M10 62H90M78 50L90 62L78 74"/>${txt(c, 'xt, t°', 20, 50)}`,
  },
  {
    id: 'arrow-down',
    label: 'Mũi tên kết tủa ↓',
    body: () => `<path d="M50 12V88M38 76L50 88L62 76"/>`,
  },
]

const svgOf = (s: Sticker, color: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${s.body(color)}</svg>`

export const stickerDataUrl = (s: Sticker, color: string) =>
  'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgOf(s, color))

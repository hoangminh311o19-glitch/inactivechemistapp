/**
 * Bảng màu đầy đủ (Full Color Palette) dùng chung cho công cụ vẽ Excalidraw,
 * tô sáng, màu chữ, màu nền shape, màu dung dịch/kết tủa/khí và màu nền bảng.
 */
export interface ColorPreset {
  name: string
  color: string
}

export const FULL_COLOR_PALETTE: ColorPreset[] = [
  { name: 'Đỏ', color: '#ef4444' },
  { name: 'Cam', color: '#f97316' },
  { name: 'Vàng', color: '#eab308' },
  { name: 'Xanh lá', color: '#22c55e' },
  { name: 'Xanh ngọc (Cyan)', color: '#06b6d4' },
  { name: 'Xanh dương', color: '#3b82f6' },
  { name: 'Xanh tím (Indigo)', color: '#6366f1' },
  { name: 'Tím', color: '#a855f7' },
  { name: 'Hồng', color: '#ec4899' },
  { name: 'Nâu', color: '#92400e' },
  { name: 'Đen', color: '#18181b' },
  { name: 'Trắng', color: '#ffffff' },
  { name: 'Xám đậm', color: '#52525b' },
  { name: 'Xám nhạt', color: '#d4d4d8' },
]

export const BOARD_BG_PRESETS: ColorPreset[] = [
  { name: 'Trắng tinh (Mặc định)', color: '#ffffff' },
  { name: 'Bảng đen phòng lab', color: '#232B27' },
  { name: 'Giấy kem ấm', color: '#faf6ee' },
  { name: 'Xanh bảng cổ điển', color: '#1b3a2f' },
  { name: 'Xanh đậm đêm', color: '#1e293b' },
  { name: 'Xám nhạt dịu mắt', color: '#f1f5f9' },
]

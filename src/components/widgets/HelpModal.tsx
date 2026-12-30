import { useEffect, useState } from 'react'
import { BookOpen, FlaskConical, Keyboard, Sparkles, X } from 'lucide-react'

interface HelpModalProps {
  onClose: () => void
}

type HelpTab = 'shortcuts' | 'features'

const SHORTCUT_GROUPS = [
  {
    title: 'Điều hướng & Chế độ làm việc',
    items: [
      { label: 'Chuyển chế độ Soạn bài ↔ Giảng dạy', keys: ['Ctrl', 'Tab'] },
      { label: 'Mở / đóng Bảng tuần hoàn 118 nguyên tố', keys: ['Ctrl', 'P'] },
      { label: 'Bật / tắt vẽ Công thức hữu cơ trực tiếp', keys: ['Alt', 'O'] },
      { label: 'Mở / đóng Máy tính bỏ túi CASIO', keys: ['Alt', 'M'] },
      { label: 'Chọn toàn bộ nét vẽ / chữ trên mặt bảng', keys: ['Ctrl', 'A'] },
      { label: 'Cuộn trang lên / xuống (hoặc đẩy hình đang chọn)', keys: ['↑', '↓', 'PgUp', 'PgDn'] },
      { label: 'Hoàn tác / Làm lại', keys: ['Ctrl', 'Z', 'Ctrl', 'Y'] },
      { label: 'Mở / đóng bảng Hướng dẫn này', keys: ['F1'] },
    ],
  },
  {
    title: 'Công cụ viết & Bút bảng điện tử (Scrble Ink / XP-Pen)',
    items: [
      { label: 'Công cụ Chọn / Bàn tay kéo trang', keys: ['1 / V', 'H'] },
      { label: 'Bút viết tay / Chèn chữ / Chèn ảnh', keys: ['7 / P', '8 / T', '9'] },
      { label: 'Tẩy nét vẽ / Con trỏ Laser chỉ bảng', keys: ['0 / E', 'K'] },
      { label: 'Tẩy tức thời không cần đổi công cụ', keys: ['Nút thân bút', 'Đầu tẩy bút'] },
      { label: 'Cuộn trang nhanh khi đang dùng bút', keys: ['Vuốt 1 ngón tay'] },
      { label: 'Di chuyển mọi thanh công cụ (nháy đúp về giữa)', keys: ['Kéo tay nắm 6 chấm'] },
    ],
  },
  {
    title: 'Phím tắt Vẽ công thức hữu cơ (hover lên đỉnh / liên kết)',
    items: [
      { label: 'Chọn toàn bộ phân tử vừa vẽ để di chuyển', keys: ['Space'] },
      { label: 'Đổi bậc liên kết đơn / đôi / ba (hover cạnh)', keys: ['1', '2', '3'] },
      { label: 'Mọc nhanh nhánh Carbon / Acetyl (hover đỉnh)', keys: ['1', '2'] },
      { label: 'Gắn nhanh nguyên tử & nhóm chức', keys: ['c', 'o', 'n', 'h', 'a', 'm', 'f', 'l', 'b', 'i'] },
      { label: 'Gắn điện tích (tự cân bằng H, kéo thả vị trí)', keys: ['+', '-'] },
      { label: 'Copy / Paste 2 chiều với Word (vẫn sửa được)', keys: ['Ctrl', 'C', 'Ctrl', 'V'] },
    ],
  },
]

const FEATURE_GUIDES = [
  {
    title: '1. Nhập PDF đề thi & Chế độ PDF Full Resolution',
    desc: 'Hỗ trợ mọi file PDF (đề thi, sách, Google / Cốc Cốc / WPS PDF). Tự động tách từng câu giãn dòng viết lời giải (tự nối liền câu vắt sang trang sau), hoặc chọn "PDF Full Resolution" để viết/vẽ gọn trực tiếp trong các trang A4 ở độ phân giải cao.',
  },
  {
    title: '2. Xuất PDF Full Resolution & Lưu đè PDF gốc',
    desc: 'Xuất file PDF mới giữ nguyên 100% lớp chữ vector gốc kèm nét viết tay sắc nét 3× đúng vị trí & tỷ lệ 1:1, hoặc bấm "Lưu PDF gốc" để ghi đè trực tiếp ghi chú lên file PDF ban đầu.',
  },
  {
    title: '3. OCR sang Word (.docx) & AI tự giải đáp án',
    desc: 'Chọn 1 file PDF hoặc nhiều ảnh (sắp xếp thứ tự) để OCR chuẩn Times New Roman 12pt + công thức OMML + tự cắt hình vẽ. Bóc tách bảng đáp án có sẵn hoặc bấm "Nhờ Gemini AI tự giải & tạo đáp án" cho đủ Phần I / II / III rồi xuất Word.',
  },
  {
    title: '4. Vẽ Hữu cơ ACS 1996, Công thức KaTeX & Bảng tuần hoàn',
    desc: 'Vẽ công thức hữu cơ trực tiếp trên bảng chuẩn ACS 1996 (76 hợp chất mẫu, tự tính CTPT & phân tử khối M, đọc SMILES). Gõ phương trình bằng KaTeX \\ce (có sẵn tab Hướng dẫn bấm chọn mẫu) hoặc Gõ nhanh H₂SO₄.',
  },
  {
    title: '5. Thư viện Dụng cụ ReShiki & Mẫu ChemDraw (.ctp)',
    desc: 'Tích hợp 93 dụng cụ thí nghiệm Glassware & Gas line (chỉnh mực dung dịch, màu kết tủa, bọt khí trực tiếp), hỗ trợ nhập thêm thư mục ảnh ReShiki và tách từng mẫu từ file Template .ctp của ChemDraw.',
  },
  {
    title: '6. Sổ tay offline, Dòng kẻ & Tự động cập nhật',
    desc: 'Quản lý nhiều Sổ tay/Trang lưu bền vững offline (IndexedDB), bật dòng kẻ Ngang / Ô li / Lục giác đều hữu cơ, thu gọn Sidebar khi chia đôi màn hình, đổi ảnh & tên giáo viên, và kiểm tra cập nhật tự động trong Cài đặt (⚙).',
  },
]

export default function HelpModal({ onClose }: HelpModalProps) {
  const [tab, setTab] = useState<HelpTab>('shortcuts')
  const [version, setVersion] = useState('1.4.1')

  useEffect(() => {
    if (window.desktop?.getAppVersion) {
      void window.desktop.getAppVersion().then((v) => {
        if (v) setVersion(v)
      })
    }
  }, [])

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center bg-black/55 p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="flex max-h-[88vh] w-full max-w-3xl flex-col rounded-2xl border border-[#3E4A44] bg-[#2D3732] p-5 text-[#F5F3EE] shadow-2xl">
        <div className="mb-3 flex flex-wrap items-center gap-2 border-b border-[#3E4A44] pb-3">
          <div className="mr-2 flex items-center gap-2">
            <FlaskConical size={18} className="text-[#C8925A]" />
            <h2 className="text-base font-semibold text-[#F5F3EE]">Hướng dẫn sử dụng — Inactive Chemist</h2>
          </div>

          <button
            type="button"
            onClick={() => setTab('shortcuts')}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
              tab === 'shortcuts'
                ? 'bg-[#B83227] text-[#F5F3EE]'
                : 'border border-[#3E4A44] bg-[#232B27] text-[#B9C0BC] hover:text-[#F5F3EE]'
            }`}
          >
            <Keyboard size={14} /> Phím tắt nhanh
          </button>
          <button
            type="button"
            onClick={() => setTab('features')}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
              tab === 'features'
                ? 'bg-[#B83227] text-[#F5F3EE]'
                : 'border border-[#3E4A44] bg-[#232B27] text-[#B9C0BC] hover:text-[#F5F3EE]'
            }`}
          >
            <BookOpen size={14} /> Tính năng &amp; Mẹo dùng
          </button>

          <button
            type="button"
            onClick={onClose}
            className="ml-auto rounded-lg p-1.5 text-[#B9C0BC] hover:bg-[#3E4A44] hover:text-[#F5F3EE]"
            title="Đóng (Esc)"
          >
            <X size={18} />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto pr-1">
          {tab === 'shortcuts' ? (
            <div className="space-y-4">
              {SHORTCUT_GROUPS.map((group) => (
                <div key={group.title}>
                  <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-[#C8925A]">
                    {group.title}
                  </h3>
                  <div className="divide-y divide-[#3E4A44]/70 overflow-hidden rounded-xl border border-[#3E4A44] bg-[#232B27]">
                    {group.items.map((item) => (
                      <div key={item.label} className="flex items-center justify-between gap-3 px-3 py-2 text-xs">
                        <span className="text-[#F5F3EE]">{item.label}</span>
                        <div className="flex shrink-0 flex-wrap items-center justify-end gap-1">
                          {item.keys.map((k, idx) => (
                            <kbd
                              key={`${k}-${idx}`}
                              className="rounded border border-[#3E4A44] bg-[#2D3732] px-1.5 py-0.5 font-mono text-[11px] text-[#C8925A]"
                            >
                              {k}
                            </kbd>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {FEATURE_GUIDES.map((g) => (
                <div
                  key={g.title}
                  className="rounded-xl border border-[#3E4A44] bg-[#232B27] p-3 text-xs leading-relaxed"
                >
                  <div className="mb-1 flex items-center gap-1.5 font-semibold text-[#C8925A]">
                    <Sparkles size={13} className="shrink-0" />
                    <span>{g.title}</span>
                  </div>
                  <p className="text-[#B9C0BC]">{g.desc}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="mt-3 flex items-center justify-between border-t border-[#3E4A44] pt-2.5 text-[11px] text-[#B9C0BC]">
          <span>Inactive Chemist v{version} — Ứng dụng dạy Hóa học cục bộ (Offline-first)</span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-[#B83227] px-4 py-1.5 text-xs font-medium text-[#F5F3EE] hover:bg-[#99261D]"
          >
            Đã hiểu
          </button>
        </div>
      </div>
    </div>
  )
}

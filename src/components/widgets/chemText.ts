/** Chuyển chuỗi gõ thường thành chỉ số dưới/trên Unicode: H2SO4 -> H₂SO₄, SO4^2- -> SO₄²⁻ */
const SUB = '₀₁₂₃₄₅₆₇₈₉'
const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹'

export function toUnicodeFormula(input: string): string {
  return (
    input
      // điện tích: ^2- , ^+ , ^3+
      .replace(/\^(\d*)([+-]?)/g, (_, d: string, sign: string) =>
        [...d].map((c) => SUP[+c]).join('') + (sign === '+' ? '⁺' : sign === '-' ? '⁻' : ''),
      )
      // chữ số ngay sau chữ cái hoặc ngoặc đóng => chỉ số dưới (hệ số đứng đầu như 2H2O được giữ nguyên)
      .replace(/([A-Za-z)\]])(\d+)/g, (_, a: string, d: string) => a + [...d].map((c) => SUB[+c]).join(''))
      .replace(/<->|<=>/g, '⇌')
      .replace(/->/g, '→')
  )
}

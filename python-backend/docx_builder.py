"""
Trình dựng file Microsoft Word (.docx) chuẩn tuyệt đối cho đề thi Hóa học:
- Khổ giấy A4, toàn bộ Times New Roman 12 pt màu đen.
- Căn đều Justify mặc định, Line Spacing Multiple 1.08, Before 0 pt, After 0 pt, không đoạn rỗng.
- 4 Tab Stops cố định: 0.2", 1.9", 3.69", 5.44" (XML Tab Stops thật).
- Ion đa nguyên tử & Toán phức tạp -> Word Equation (OMML <m:oMath> thật).
- Công thức Hóa học thường & Toán đơn giản -> Plain Text với Subscript / Superscript thật của Word.
- Mọi dấu '-' trong chỉ số trên -> bắt buộc đổi thành en-dash '–' (\u2013).
- Ký hiệu trạng thái (s), (l), (g), (aq): '(' và ')' Regular, chữ bên trong Italic thật.
- Câu Đúng/Sai: chỉ câu dẫn + a), b), c), d) in đậm, tuyệt đối KHÔNG tạo bảng kẻ ô Đúng/Sai.
- Hình vẽ / sơ đồ / đồ thị: crop 300 DPI từ PDF/ảnh gốc, giữ nguyên màu & tỷ lệ khung hình.
"""
from __future__ import annotations

import io
import re
from pathlib import Path
from typing import Any

from docx import Document
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_TAB_ALIGNMENT
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import nsdecls, qn
from docx.shared import Inches, Mm, Pt, RGBColor

EN_DASH = "\u2013"
M_NS = "http://schemas.openxmlformats.org/officeDocument/2006/math"
W_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"

TAB_STOPS_INCHES = (0.2, 1.9, 3.69, 5.44)

# Danh sách ion đa nguyên tử phổ biến (tự động ép sang OMML ngay cả khi LLM phân loại nhầm)
POLYATOMIC_CORE_RE = re.compile(
    r"^(?:\[.*\]|SO4|SO3|NO3|NO2|PO4|HPO4|H2PO4|MnO4|NH4|CO3|HCO3|HSO4|HSO3|Cr2O7|CrO4|S2O3|ClO4|ClO3|ClO2|ClO|OH|CN|SCN|CH3COO|HCOO|C2O4|AlO2|ZnO2|SiO3|BO3)",
    re.IGNORECASE,
)

STATE_RE = re.compile(r"^\(\s*(s|l|g|aq)\s*\)$")
TRAILING_STATE_RE = re.compile(r"\s*\(\s*(s|l|g|aq)\s*\)\s*$")
INLINE_STATE_SPACE_RE = re.compile(r"\s+(\((?:s|l|g|aq)\))")
CONTINUATION_LABEL_RE = re.compile(r"\(\s*tiếp\s+theo\s*\)", re.IGNORECASE)
RAW_LATEX_AUDIT_RE = re.compile(r"(\$|\\rightarrow|\\xrightarrow|\\rightleftharpoons|\\frac|\\sqrt|\\pi\b|\\mu\b|\\mum\b|\\alpha\b|\\beta\b|\\gamma\b|\\Delta\b|\\text\{|\\mathrm\{|\\,|[_^]\{)")
UNICODE_SUB_MAP = str.maketrans("₀₁₂₃₄₅₆₇₈₉", "0123456789")
UNICODE_SUP_MAP = str.maketrans("⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻", "0123456789+-")


def _unwrap_cmd(s: str, cmd: str) -> str:
    """Bóc bỏ wrapper dạng `\\text{...}`, `\\mathrm{...}`, `\\mathbf{...}` giữ lại nội dung bên trong."""
    token = "\\" + cmd + "{"
    while token in s:
        idx = s.find(token)
        content, end = _parse_braced(s, idx + len(token) - 1)
        s = s[:idx] + content + s[end:]
    return s


def _clean_spacing(s: str) -> str:
    """Chuẩn hóa khoảng trắng: gộp dấu cách lặp, xóa cách thừa quanh ngoặc/dấu câu và căn đều quanh `+`, `→`, `=`."""
    s = re.sub(r"[ \t]{2,}", " ", s)
    s = re.sub(r"\s+([.,;:\)])", r"\1", s)
    s = re.sub(r"\(\s+", "(", s)
    s = re.sub(r"\s*/\s*", "/", s)
    # Căn khoảng trắng quanh mũi tên phản ứng
    s = re.sub(r"\s*(→|⇌|↔)\s*", r" \1 ", s)
    # Căn khoảng trắng quanh dấu `=` (tránh phá dấu `==`)
    s = re.sub(r"(?<=[^\s=])=(?=[^\s=])", " = ", s)
    s = re.sub(r"(?<=[^\s=])=\s+", " = ", s)
    s = re.sub(r"\s+=(?=[^\s=])", " = ", s)
    # Căn khoảng trắng quanh dấu `+` giữa 2 chất (không phá điện tích kiểu Na+, Fe3+, Cu2+)
    s = re.sub(r"(\((?:s|l|g|aq)\))\s*\+\s*", r"\1 + ", s)
    # Thêm khoảng trắng sau nhãn ý (a), (b), ..., (g) hoặc (1), (2)... nếu bị dính chữ (vd: `(e)H2N-` -> `(e) H2N-`)
    s = re.sub(r"(\([a-g1-9]\))(?=\S)", r"\1 ", s)
    s = re.sub(r"([a-zà-ỹ]{2,})([A-Z][a-z]?(?:\(|[A-Z0-9]))", r"\1 \2", s)
    s = re.sub(r"([a-zà-ỹ\)])([.:])([A-ZÀ-Ỹ])", r"\1\2 \3", s)
    s = re.sub(r"(\((?:s|l|g|aq)\))([A-ZÀ-Ỹ])", r"\1 \2", s)
    s = re.sub(r"[ \t]{2,}", " ", s)
    return s


def _parse_xrightarrow_at(s: str, idx: int) -> tuple[str, str, int]:
    """Đọc `\\xrightarrow[duoi]{tren}` hoặc `\\xrightarrow{tren}` bắt đầu tại `idx`, trả về `(above, below, next_idx)`."""
    j = idx + len(r"\xrightarrow")
    below = ""
    above = ""
    if j < len(s) and s[j] == "[":
        end_b = s.find("]", j + 1)
        if end_b != -1:
            below = s[j + 1 : end_b].strip()
            j = end_b + 1
    if j < len(s) and s[j] == "{":
        above, j = _parse_braced(s, j)
        above = above.strip()
    return above, below, j


def _normalize_latex_symbols(s: str, keep_xrightarrow: bool = False) -> str:
    """Chuyển các lệnh LaTeX phổ biến sang ký hiệu Unicode sạch (giữ `\\xrightarrow` khi dựng OMML `<m:limUpp>`)."""
    for cmd in ("text", "mathrm", "mathbf", "mathit", "textbf", "textit"):
        s = _unwrap_cmd(s, cmd)
    if not keep_xrightarrow:
        while r"\xrightarrow" in s:
            idx = s.find(r"\xrightarrow")
            above, below, end = _parse_xrightarrow_at(s, idx)
            above_c = _normalize_latex_symbols(above, keep_xrightarrow=False).strip() if above else ""
            below_c = _normalize_latex_symbols(below, keep_xrightarrow=False).strip() if below else ""
            cond_parts = [p for p in (above_c, below_c) if p]
            arrow_txt = f" ⟶({'; '.join(cond_parts)}) " if cond_parts else " ⟶ "
            s = s[:idx] + arrow_txt + s[end:]
    replacements = (
        (r"\rightleftharpoons", "⇌"),
        (r"\leftrightarrow", "↔"),
        (r"\longrightarrow", "→"),
        (r"\rightarrow", "→"),
        (r"\to ", "→ "),
        ("<=>", "⇌"),
        ("->", "→"),
        (r"\Delta", "Δ"),
        (r"\alpha", "α"),
        (r"\beta", "β"),
        (r"\gamma", "γ"),
        (r"\sigma", "σ"),
        (r"\omega", "ω"),
        (r"\lambda", "λ"),
        (r"\theta", "θ"),
        (r"\rho", "ρ"),
        (r"\pi", "π"),
        (r"\mum", "μm"),
        (r"\mu", "μ"),
        (r"\cdot", "·"),
        (r"\times", "×"),
        (r"\pm", "±"),
        (r"\leq", "≤"),
        (r"\le", "≤"),
        (r"\geq", "≥"),
        (r"\ge", "≥"),
        (r"\neq", "≠"),
        (r"\ne", "≠"),
        (r"\approx", "≈"),
        (r"\degree", "°"),
        (r"^\circ", "°"),
        (r"^{\circ}", "°"),
        (r"\circ", "°"),
        (r"\,", " "),
        (r"\;", " "),
        (r"\:", " "),
        (r"\!", ""),
        (r"\ ", " "),
    )
    for src, dst in replacements:
        s = s.replace(src, dst)
    s = INLINE_STATE_SPACE_RE.sub(r"\1", s)
    return _clean_spacing(s)


def _clean_latex_wrappers(latex: str, keep_xrightarrow: bool = False) -> str:
    s = (latex or "").strip()
    s = re.sub(r"^\$+|\$+$", "", s).strip()
    if s.startswith(r"\ce{") and s.endswith("}"):
        s = s[4:-1].strip()
    s = s.translate(UNICODE_SUB_MAP).translate(UNICODE_SUP_MAP)
    s = _normalize_latex_symbols(s, keep_xrightarrow=keep_xrightarrow)
    return s


def _sup_en_dash(text: str) -> str:
    """Bắt buộc đổi mọi dấu '-' trong chỉ số trên thành en-dash '–' (\u2013)."""
    return text.replace("-", EN_DASH).replace("−", EN_DASH)


def is_polyatomic_ion(latex: str) -> bool:
    """Nhận diện ion đa nguyên tử (vd SO4^{2-}, NO3^-, NH4^+, [Fe(CN)6]^{3-}, MnO4^-...)."""
    s = _clean_latex_wrappers(latex).replace(" ", "")
    if "^" not in s:
        return False
    # Có dấu điện tích + hoặc - ở chỉ số trên
    if not re.search(r"\^\{?[^}]*[+\-–−]\}?$", s):
        return False
    base = re.sub(r"\^\{?[^}]*\}?$", "", s).replace("_", "").replace("{", "").replace("}", "")
    if POLYATOMIC_CORE_RE.match(base):
        return True
    # Tổng quát: nếu phần gốc có >= 2 nguyên tử (ví dụ >= 2 chữ hoa hoặc chữ hoa + số >= 2) và có điện tích -> ion đa nguyên tử
    elements = re.findall(r"[A-Z][a-z]?", base)
    if len(elements) >= 2:
        return True
    if len(elements) == 1 and re.search(r"\d", base):
        return True
    return False


def is_complex_math(latex: str) -> bool:
    s = _clean_latex_wrappers(latex)
    return any(tok in s for tok in (r"\frac", r"\sqrt", r"\sum", r"\int", r"\lim", r"\overset", r"\xrightarrow"))


def classify_formula(latex: str, hint: str | None = None) -> str:
    """Phân loại chính xác công thức: polyatomic_ion | math_complex | chem_plain | math_plain."""
    if is_polyatomic_ion(latex):
        return "polyatomic_ion"
    if is_complex_math(latex) or hint == "math_complex":
        return "math_complex"
    if hint == "polyatomic_ion":
        return "polyatomic_ion"
    if hint == "math_plain":
        return "math_plain"
    return "chem_plain"


# ==================== STYLE & PARAGRAPH HELPERS ====================


def _style_run(
    run: Any,
    bold: bool = False,
    italic: bool = False,
    sub: bool = False,
    sup: bool = False,
    underline: bool = False,
) -> None:
    run.font.name = "Times New Roman"
    run.font.size = Pt(12)
    run.font.color.rgb = RGBColor(0, 0, 0)
    run.bold = bold
    run.italic = italic
    if underline:
        run.underline = True
    if sub:
        run.font.subscript = True
    if sup:
        run.font.superscript = True
    rPr = run._r.get_or_add_rPr()
    rFonts = rPr.find(qn("w:rFonts"))
    if rFonts is None:
        rFonts = OxmlElement("w:rFonts")
        rPr.insert(0, rFonts)
    for attr in ("w:ascii", "w:hAnsi", "w:cs", "w:eastAsia"):
        rFonts.set(qn(attr), "Times New Roman")


def _configure_paragraph(
    p: Any,
    alignment: str = "justify",
    add_tab_stops: bool = False,
    keep_with_next: bool = False,
    keep_together: bool = False,
    left_indent_in: float = 0.0,
) -> None:
    align_map = {
        "justify": WD_ALIGN_PARAGRAPH.JUSTIFY,
        "center": WD_ALIGN_PARAGRAPH.CENTER,
        "right": WD_ALIGN_PARAGRAPH.RIGHT,
        "left": WD_ALIGN_PARAGRAPH.LEFT,
    }
    p.alignment = align_map.get((alignment or "justify").lower(), WD_ALIGN_PARAGRAPH.JUSTIFY)
    pf = p.paragraph_format
    pf.space_before = Pt(0)
    pf.space_after = Pt(0)
    pf.line_spacing = 1.08
    if left_indent_in > 0:
        pf.left_indent = Inches(left_indent_in)
    if keep_with_next:
        pf.keep_with_next = True
    if keep_together:
        pf.keep_together = True
    if add_tab_stops:
        for pos in TAB_STOPS_INCHES:
            pf.tab_stops.add_tab_stop(Inches(pos), WD_TAB_ALIGNMENT.LEFT)


def append_state_symbol(paragraph: Any, state: str | None) -> None:
    """
    Chèn ký hiệu trạng thái hóa học `(s)`, `(l)`, `(g)`, `(aq)` sát ngay sau công thức:
    `(` và `)` giữ Regular, CHỈ chữ bên trong là Italic thật của Word.
    """
    if not state:
        return
    m = STATE_RE.match(state.strip())
    if not m:
        return
    inner = m.group(1)
    r_open = paragraph.add_run("(")
    _style_run(r_open, italic=False)
    r_mid = paragraph.add_run(inner)
    _style_run(r_mid, italic=True)
    r_close = paragraph.add_run(")")
    _style_run(r_close, italic=False)


# ==================== PLAIN TEXT FORMULA (SUB / SUP THẬT) ====================


def append_plain_formula(paragraph: Any, latex: str, bold: bool = False) -> None:
    """
    Chuyển công thức hóa học thường / toán đơn giản (H2O, H2SO4, Fe^{3+}, x^{-1}...)
    thành Plain Text Times New Roman 12 pt dùng Subscript / Superscript thật của Word.
    Mọi dấu '-' trong chỉ số trên đổi thành en-dash '–' (\u2013).
    """
    raw = _clean_latex_wrappers(latex)
    state_match = TRAILING_STATE_RE.search(raw)
    trailing_state = f"({state_match.group(1)})" if state_match else ""
    if state_match:
        raw = raw[: state_match.start()].strip()

    # Xử lý các ký hiệu trạng thái (s), (l), (g), (aq) nằm giữa phương trình hóa học (vd 2Na(s) + 2H2O(l) → ...)
    state_parts = re.split(r"(\((?:s|l|g|aq)\))", raw)
    if len(state_parts) > 1:
        for sp in state_parts:
            if not sp:
                continue
            if STATE_RE.match(sp):
                append_state_symbol(paragraph, sp)
            else:
                stripped = sp.strip()
                lead_sp = sp.startswith(" ") and not stripped.startswith(("→", "⇌", "↔"))
                trail_sp = sp.endswith(" ") and not stripped.endswith(("→", "⇌", "↔"))
                if lead_sp:
                    r_sp = paragraph.add_run(" ")
                    _style_run(r_sp, bold=bold)
                if stripped:
                    append_plain_formula(paragraph, stripped, bold=bold)
                if trail_sp and stripped:
                    r_sp = paragraph.add_run(" ")
                    _style_run(r_sp, bold=bold)
        if trailing_state:
            append_state_symbol(paragraph, trailing_state)
        return

    i = 0
    n = len(raw)
    prev_was_unit = False
    while i < n:
        ch = raw[i]
        if ch == "^":
            i += 1
            if i < n and raw[i] == "{":
                end = raw.find("}", i + 1)
                if end < 0:
                    end = n
                val = raw[i + 1 : end]
                i = end + 1
            else:
                # Đọc 1 cụm ngắn kiểu 2- hoặc 3+ hoặc -1
                m = re.match(r"([+\-–−]?\d+[+\-–−]?|[+\-–−]|[A-Za-z0-9])", raw[i:])
                val = m.group(1) if m else ""
                i += len(val)
            if val:
                r = paragraph.add_run(_sup_en_dash(val))
                _style_run(r, bold=bold, sup=True)
            prev_was_unit = False
        elif ch == "_":
            i += 1
            if i < n and raw[i] == "{":
                end = raw.find("}", i + 1)
                if end < 0:
                    end = n
                val = raw[i + 1 : end]
                i = end + 1
            else:
                m = re.match(r"(\d+|[A-Za-z])", raw[i:])
                val = m.group(1) if m else ""
                i += len(val)
            if val:
                r = paragraph.add_run(val)
                _style_run(r, bold=bold, sub=True)
            prev_was_unit = True
        elif ch in "{}":
            i += 1
        elif ch.isdigit() and prev_was_unit:
            j = i
            while j < n and raw[j].isdigit():
                j += 1
            r = paragraph.add_run(raw[i:j])
            _style_run(r, bold=bold, sub=True)
            i = j
        else:
            # Gom đoạn text thường liên tiếp
            j = i + 1
            while j < n and raw[j] not in "^_{}" and not (raw[j].isdigit() and raw[j - 1] in "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz)]"):
                j += 1
            seg = raw[i:j]
            r = paragraph.add_run(seg)
            _style_run(r, bold=bold)
            prev_was_unit = seg[-1] in "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz)]"
            i = j

    if trailing_state:
        append_state_symbol(paragraph, trailing_state)


# ==================== WORD EQUATION (OMML <m:oMath> THẬT) ====================


def _m_el(tag: str) -> Any:
    return OxmlElement(f"m:{tag}")


def _m_run(text: str, italic: bool = False, use_times: bool = False) -> Any:
    mr = _m_el("r")
    # Đặt kiểu chữ thường (roman/upright) cho công thức hóa học / số / chữ tiếng Việt
    if not italic:
        mrPr = _m_el("rPr")
        msty = _m_el("sty")
        msty.set(qn("m:val"), "p")
        mrPr.append(msty)
        mr.append(mrPr)
    # Dùng Times New Roman khi chứa chữ tiếng Việt có dấu (tránh Cambria Math thiếu glyph hoặc mất dấu)
    has_vn = any(ord(c) > 127 and c.isalpha() for c in text)
    font_name = "Times New Roman" if (use_times or has_vn) else "Cambria Math"
    wrPr = OxmlElement("w:rPr")
    rFonts = OxmlElement("w:rFonts")
    for attr in ("w:ascii", "w:hAnsi", "w:cs", "w:eastAsia"):
        rFonts.set(qn(attr), font_name)
    wrPr.append(rFonts)
    sz = OxmlElement("w:sz")
    sz.set(qn("w:val"), "24")  # 12 pt
    wrPr.append(sz)
    mr.append(wrPr)
    mt = _m_el("t")
    mt.set(qn("xml:space"), "preserve")
    mt.text = text
    mr.append(mt)
    return mr


def _m_sub(base_nodes: list[Any], sub_text: str) -> Any:
    el = _m_el("sSub")
    e = _m_el("e")
    for n in base_nodes:
        e.append(n)
    sub = _m_el("sub")
    sub.append(_m_run(sub_text))
    el.append(e)
    el.append(sub)
    return el


def _m_sup(base_nodes: list[Any], sup_text: str) -> Any:
    el = _m_el("sSup")
    e = _m_el("e")
    for n in base_nodes:
        e.append(n)
    sup = _m_el("sup")
    sup.append(_m_run(_sup_en_dash(sup_text)))
    el.append(e)
    el.append(sup)
    return el


def _m_subsup(base_nodes: list[Any], sub_text: str, sup_text: str) -> Any:
    el = _m_el("sSubSup")
    e = _m_el("e")
    for n in base_nodes:
        e.append(n)
    sub = _m_el("sub")
    sub.append(_m_run(sub_text))
    sup = _m_el("sup")
    sup.append(_m_run(_sup_en_dash(sup_text)))
    el.append(e)
    el.append(sub)
    el.append(sup)
    return el


def _parse_braced(s: str, idx: int) -> tuple[str, int]:
    """Đọc nội dung `{...}` cân bằng ngoặc bắt đầu tại `idx`."""
    if idx >= len(s) or s[idx] != "{":
        return "", idx
    depth = 0
    start = idx + 1
    for i in range(idx, len(s)):
        if s[i] == "{":
            depth += 1
        elif s[i] == "}":
            depth -= 1
            if depth == 0:
                return s[start:i], i + 1
    return s[start:], len(s)


def _m_xrightarrow(cond_above: str, cond_below: str = "") -> Any:
    """Tạo mũi tên phản ứng có điều kiện phía trên (`<m:limUpp>`) và tùy chọn phía dưới (`<m:limLow>`)."""
    base: Any = _m_run("⟶")
    if cond_above:
        lim_upp = _m_el("limUpp")
        e = _m_el("e")
        e.append(base)
        lim = _m_el("lim")
        for x in _build_omml_nodes(cond_above):
            lim.append(x)
        lim_upp.append(e)
        lim_upp.append(lim)
        base = lim_upp
    if cond_below:
        lim_low = _m_el("limLow")
        e = _m_el("e")
        e.append(base)
        lim = _m_el("lim")
        for x in _build_omml_nodes(cond_below):
            lim.append(x)
        lim_low.append(e)
        lim_low.append(lim)
        base = lim_low
    return base


def _build_omml_nodes(expr: str) -> list[Any]:
    """Chuyển chuỗi LaTeX (ion đa nguyên tử, sơ đồ `\\xrightarrow[duoi]{tren}`, phân số, căn thức, chỉ số trên/dưới) sang node OMML."""
    nodes: list[Any] = []
    s = _clean_latex_wrappers(expr, keep_xrightarrow=True)
    i = 0
    n = len(s)

    while i < n:
        if s.startswith(r"\xrightarrow", i):
            above, below, j = _parse_xrightarrow_at(s, i)
            nodes.append(_m_run(" "))
            nodes.append(_m_xrightarrow(above, below))
            nodes.append(_m_run(" "))
            i = j
            continue

        # Ký hiệu trạng thái (s), (l), (g), (aq) trong OMML: '(' ')' thẳng, chữ bên trong in nghiêng
        m_st = re.match(r"^\(\s*(s|l|g|aq)\s*\)", s[i:])
        if m_st:
            nodes.append(_m_run("("))
            nodes.append(_m_run(m_st.group(1), italic=True))
            nodes.append(_m_run(")"))
            i += len(m_st.group(0))
            continue
        if s.startswith(r"\frac", i):
            num, j = _parse_braced(s, i + 5)
            den, j = _parse_braced(s, j)
            frac = _m_el("f")
            mnum = _m_el("num")
            for x in _build_omml_nodes(num):
                mnum.append(x)
            mden = _m_el("den")
            for x in _build_omml_nodes(den):
                mden.append(x)
            frac.append(mnum)
            frac.append(mden)
            nodes.append(frac)
            i = j
            continue

        if s.startswith(r"\sqrt", i):
            body, j = _parse_braced(s, i + 5)
            rad = _m_el("rad")
            rPr = _m_el("radPr")
            degHide = _m_el("degHide")
            degHide.set(qn("m:val"), "1")
            rPr.append(degHide)
            rad.append(rPr)
            rad.append(_m_el("deg"))
            e = _m_el("e")
            for x in _build_omml_nodes(body):
                e.append(x)
            rad.append(e)
            nodes.append(rad)
            i = j
            continue

        # Nhóm ngoặc phức chất [Fe(CN)6]^{3-} -> bọc ngoài rồi gắn điện tích chỉ số trên bên phải ngoài ngoặc
        if s[i] in "[(" and "]" in s[i:] or (s[i] == "(" and ")" in s[i:]):
            open_ch = s[i]
            close_ch = "]" if open_ch == "[" else ")"
            depth = 0
            end = -1
            for k in range(i, n):
                if s[k] == open_ch:
                    depth += 1
                elif s[k] == close_ch:
                    depth -= 1
                    if depth == 0:
                        end = k
                        break
            if end > i:
                inner_nodes = [_m_run(open_ch), *_build_omml_nodes(s[i + 1 : end]), _m_run(close_ch)]
                j = end + 1
                sub_val = ""
                sup_val = ""
                # Đọc chỉ số dưới / trên sau ngoặc
                while j < n and (s[j] in "^_" or s[j].isdigit()):
                    if s[j] == "_":
                        j += 1
                        if j < n and s[j] == "{":
                            sub_val, j = _parse_braced(s, j)
                        else:
                            m = re.match(r"(\d+)", s[j:])
                            if m:
                                sub_val = m.group(1)
                                j += len(sub_val)
                    elif s[j] == "^":
                        j += 1
                        if j < n and s[j] == "{":
                            sup_val, j = _parse_braced(s, j)
                        else:
                            m = re.match(r"([+\-–−]?\d+[+\-–−]?|[+\-–−])", s[j:])
                            if m:
                                sup_val = m.group(1)
                                j += len(sup_val)
                    elif s[j].isdigit() and not sub_val:
                        m = re.match(r"(\d+)", s[j:])
                        if m:
                            sub_val = m.group(1)
                            j += len(sub_val)
                    else:
                        break
                if sub_val and sup_val:
                    nodes.append(_m_subsup(inner_nodes, sub_val, sup_val))
                elif sup_val:
                    nodes.append(_m_sup(inner_nodes, sup_val))
                elif sub_val:
                    nodes.append(_m_sub(inner_nodes, sub_val))
                else:
                    nodes.extend(inner_nodes)
                i = j
                continue

        # Giữ nguyên cả từ tiếng Việt có dấu hoặc từ viết thường dài (>= 2 chữ, vd: loãng, kết, tinh, dd) bằng Times New Roman
        m_vn = re.match(r"([a-zà-ỹ]{2,})", s[i:])
        if m_vn:
            word = m_vn.group(1)
            nodes.append(_m_run(word, use_times=True))
            i += len(word)
            continue

        # Nguyên tố hóa học + chỉ số dưới + chỉ số trên (vd: O4^{2-}, N, H4^+)
        m_el = re.match(r"([A-Z][a-z]?|[a-z])", s[i:])
        if m_el:
            sym = m_el.group(1)
            j = i + len(sym)
            sub_val = ""
            sup_val = ""
            while j < n:
                if s[j] == "_":
                    j += 1
                    if j < n and s[j] == "{":
                        sub_val, j = _parse_braced(s, j)
                    else:
                        md = re.match(r"(\d+|[A-Za-z])", s[j:])
                        if md:
                            sub_val = md.group(1)
                            j += len(sub_val)
                elif s[j] == "^":
                    j += 1
                    if j < n and s[j] == "{":
                        sup_val, j = _parse_braced(s, j)
                    else:
                        ms = re.match(r"([+\-–−]?\d+[+\-–−]?|[+\-–−]|[A-Za-z0-9])", s[j:])
                        if ms:
                            sup_val = ms.group(1)
                            j += len(sup_val)
                elif s[j].isdigit() and not sub_val:
                    md = re.match(r"(\d+)", s[j:])
                    if md:
                        sub_val = md.group(1)
                        j += len(sub_val)
                else:
                    break

            base_node = [_m_run(sym)]
            if sub_val and sup_val:
                nodes.append(_m_subsup(base_node, sub_val, sup_val))
            elif sub_val:
                nodes.append(_m_sub(base_node, sub_val))
            elif sup_val:
                nodes.append(_m_sup(base_node, sup_val))
            else:
                nodes.extend(base_node)
            i = j
            continue

        # Các ký tự toán tử / số thường còn lại
        if s[i] in "{}":
            i += 1
            continue
        nodes.append(_m_run(s[i]))
        i += 1

    return nodes


def append_omml_equation(paragraph: Any, latex: str) -> None:
    """Chèn Word Equation thật (<m:oMath>) vào cuối đoạn văn bản."""
    raw = _clean_latex_wrappers(latex, keep_xrightarrow=True)
    state_match = TRAILING_STATE_RE.search(raw) if r"\xrightarrow{" not in raw else None
    trailing_state = f"({state_match.group(1)})" if state_match else ""
    if state_match:
        raw = raw[: state_match.start()].strip()

    oMath = parse_xml(f'<m:oMath xmlns:m="{M_NS}" xmlns:w="{W_NS}"/>')
    for node in _build_omml_nodes(raw):
        oMath.append(node)
    paragraph._p.append(oMath)

    if trailing_state:
        append_state_symbol(paragraph, trailing_state)


# ==================== RENDER SEGMENTS & BLOCKS ====================


def _append_rich_text_string(
    paragraph: Any,
    txt: str,
    bold: bool = False,
    italic: bool = False,
    underline: bool = False,
) -> None:
    """
    Parse cả văn bản thường có lọt `$...$`, lệnh LaTeX thô (`\\rightarrow`, `\\xrightarrow{...}`, `\\Delta`, `\\,`),
    ký hiệu chỉ số (`M_X`, `C_2H_5OH`, `C_{17}H_{33}COONa`, `t^0`) và ký hiệu trạng thái `(s)`, `(l)`, `(g)`, `(aq)`.
    """
    if not txt:
        return
    # 1. Tách các đoạn bọc `$...$` nếu có
    dollar_parts = re.split(r"(\$[^$]+\$)", txt)
    if len(dollar_parts) > 1:
        for dp in dollar_parts:
            if not dp:
                continue
            if dp.startswith("$") and dp.endswith("$") and len(dp) > 2:
                inner = dp[1:-1]
                cat = classify_formula(inner)
                if cat in ("polyatomic_ion", "math_complex"):
                    append_omml_equation(paragraph, inner)
                else:
                    append_plain_formula(paragraph, inner, bold=bold)
            else:
                _append_rich_text_string(paragraph, dp, bold=bold, italic=italic, underline=underline)
        return

    # 2. Chuẩn hóa mọi lệnh LaTeX thô còn sót (\\rightarrow, \\xrightarrow{...}, \\Delta, \\, ...) và xóa dấu cách thừa trước (s)/(l)/(g)/(aq)
    cleaned = _normalize_latex_symbols(txt)

    # 3. Nếu đoạn có chứa `_` hoặc `^` dạng công thức/chỉ số (M_X, C_{17}H_{33}COONa, t^0...) -> parse bằng append_plain_formula
    if re.search(r"[A-Za-z0-9\)\]]\s*[_^](?:\{[^}]+\}|[A-Za-z0-9+\-–−]+)", cleaned):
        append_plain_formula(paragraph, cleaned, bold=bold)
        return

    # 4. Tách ký hiệu trạng thái (s), (l), (g), (aq) để `(` `)` Regular và chữ bên trong Italic thật
    parts = re.split(r"(\((?:s|l|g|aq)\))", cleaned)
    for part in parts:
        if not part:
            continue
        if STATE_RE.match(part):
            append_state_symbol(paragraph, part)
        else:
            r = paragraph.add_run(part)
            _style_run(r, bold=bold, italic=italic, underline=underline)


def append_segments(paragraph: Any, segments: list[dict[str, Any]], default_bold: bool = False) -> None:
    prev_tail = ""
    for seg in segments:
        stype = seg.get("type", "text")
        if stype == "formula":
            latex = seg.get("latex", "")
            # Chống dính chữ giữa đoạn text trước (vd "hòa tan") và công thức tiếp theo (vd "Cu(OH)2")
            if prev_tail and prev_tail[-1].isalpha():
                r_sp = paragraph.add_run(" ")
                _style_run(r_sp, bold=default_bold)
            cat = classify_formula(latex, seg.get("category"))
            if cat in ("polyatomic_ion", "math_complex"):
                append_omml_equation(paragraph, latex)
            else:
                append_plain_formula(paragraph, latex, bold=default_bold or bool(seg.get("bold")))
            if seg.get("state"):
                append_state_symbol(paragraph, seg.get("state"))
            prev_tail = ")" if seg.get("state") else (latex[-1:] if latex else "")
        else:
            txt = seg.get("text", "")
            if prev_tail and prev_tail[-1] in ")]0123456789" and txt and txt[0].isalpha():
                r_sp = paragraph.add_run(" ")
                _style_run(r_sp, bold=default_bold)
            _append_rich_text_string(
                paragraph,
                txt,
                bold=default_bold or bool(seg.get("bold")),
                italic=bool(seg.get("italic")),
                underline=bool(seg.get("underline")),
            )
            prev_tail = txt[-1:] if txt else prev_tail


def _whiten_figure_background(img: Any) -> Any:
    """
    Tẩy nền xám bóng ảnh chụp bằng Pillow (0 thư viện ngoài):
    - Ước lượng mức xám nền từ vùng sáng (phân vị 88% độ sáng).
    - Kéo các pixel nền xám trung tính (ít bão hòa màu & sáng >= ngưỡng) về trắng tinh #ffffff,
      đồng thời tăng nhẹ độ sắc nét cho nét chữ/công thức màu đen mà vẫn giữ nguyên màu sắc thật của hình.
    """
    gray = img.convert("L")
    hist = gray.histogram()
    total = sum(hist) or 1
    acc = 0
    p88 = 240
    for val, cnt in enumerate(hist):
        acc += cnt
        if acc >= total * 0.88:
            p88 = val
            break
    # Nếu nền đã trắng sẵn (>= 248) thì không cần chỉnh mạnh
    if p88 >= 248:
        return img

    bg_thresh = max(145, min(232, p88 - 18))
    px_in = img.tobytes()
    out = bytearray(len(px_in))
    inv_span = 255.0 / max(1, bg_thresh)

    for i in range(0, len(px_in), 3):
        r, g, b = px_in[i], px_in[i + 1], px_in[i + 2]
        hi = max(r, g, b)
        lo = min(r, g, b)
        sat = hi - lo
        luma = (r * 77 + g * 150 + b * 29) >> 8
        # Nền xám trung tính -> kéo về trắng tinh #ffffff
        if sat < 28 and luma >= bg_thresh:
            out[i] = 255
            out[i + 1] = 255
            out[i + 2] = 255
        elif sat < 28 and luma < bg_thresh:
            # Kéo giãn tương phản nét chữ/công thức màu đen trên nền xám
            v = max(0, min(255, int(luma * inv_span * 0.92)))
            out[i] = v
            out[i + 1] = v
            out[i + 2] = v
        else:
            out[i] = r
            out[i + 1] = g
            out[i + 2] = b

    from PIL import Image

    return Image.frombytes("RGB", img.size, bytes(out))


def _crop_figure(
    source_images: list[bytes],
    page_idx: int,
    bbox: list[float],
    pad_x_pt: float = 10.0,
    pad_top_pt: float = 2.0,
    pad_bottom_pt: float = 2.0,
) -> bytes | None:
    """Crop hình vẽ 300 DPI theo bbox 0..1000, tự tẩy nền xám ảnh chụp về trắng tinh và trim viền thừa."""
    if page_idx < 0 or page_idx >= len(source_images) or len(bbox) != 4:
        return None
    from PIL import Image, ImageChops

    img = Image.open(io.BytesIO(source_images[page_idx])).convert("RGB")
    w, h = img.size
    pad_x = int(round(pad_x_pt / 72.0 * 300.0))
    pad_top = int(round(pad_top_pt / 72.0 * 300.0))
    pad_bot = int(round(pad_bottom_pt / 72.0 * 300.0))
    x0 = max(0, min(w - 1, int(bbox[0] / 1000.0 * w) - pad_x))
    y0 = max(0, min(h - 1, int(bbox[1] / 1000.0 * h) - pad_top))
    x1 = max(x0 + 4, min(w, int(bbox[2] / 1000.0 * w) + pad_x))
    y1 = max(y0 + 4, min(h, int(bbox[3] / 1000.0 * h) + pad_bot))
    cropped = _whiten_figure_background(img.crop((x0, y0, x1, y1)))

    # Tự động cắt gọn viền trắng thừa xung quanh, giữ lại viền an toàn 6 px
    bg = Image.new("RGB", cropped.size, (255, 255, 255))
    diff = ImageChops.difference(cropped, bg)
    tb = diff.getbbox()
    if tb:
        cw, ch = cropped.size
        cropped = cropped.crop((max(0, tb[0] - 6), max(0, tb[1] - 6), min(cw, tb[2] + 6), min(ch, tb[3] + 6)))

    out = io.BytesIO()
    cropped.save(out, format="PNG")
    return out.getvalue()


def _set_table_borderless(table: Any) -> None:
    tblPr = table._tbl.tblPr
    borders = parse_xml(
        f'<w:tblBorders {nsdecls("w")}>'
        '<w:top w:val="none" w:sz="0" w:space="0" w:color="auto"/>'
        '<w:left w:val="none" w:sz="0" w:space="0" w:color="auto"/>'
        '<w:bottom w:val="none" w:sz="0" w:space="0" w:color="auto"/>'
        '<w:right w:val="none" w:sz="0" w:space="0" w:color="auto"/>'
        '<w:insideH w:val="none" w:sz="0" w:space="0" w:color="auto"/>'
        '<w:insideV w:val="none" w:sz="0" w:space="0" w:color="auto"/>'
        "</w:tblBorders>"
    )
    tblPr.append(borders)


def _render_exam_header(doc: Any, header: dict[str, Any]) -> None:
    """Dựng Header đề thi dạng bảng 2 cột không viền căn giữa từng cột + dòng Họ và tên / SBD / Mã đề."""
    left_lines = [str(x).strip() for x in (header.get("left_lines") or []) if str(x).strip()]
    right_lines = [str(x).strip() for x in (header.get("right_lines") or []) if str(x).strip()]
    if left_lines or right_lines:
        tbl = doc.add_table(rows=1, cols=2)
        tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
        _set_table_borderless(tbl)
        for col_idx, lines in enumerate((left_lines, right_lines)):
            cell = tbl.cell(0, col_idx)
            for l_idx, line in enumerate(lines):
                cp = cell.paragraphs[0] if l_idx == 0 else cell.add_paragraph()
                _configure_paragraph(cp, "center")
                low = line.lower()
                is_italic = line.startswith("(") or "thời gian" in low or "không kể" in low
                is_bold = not is_italic and (
                    "trường" in low
                    or "kỳ thi" in low
                    or "kiểm tra" in low
                    or "môn" in low
                    or "lần" in low
                    or "năm học" in low
                    or "mã đề" in low
                )
                r = cp.add_run(line)
                _style_run(r, bold=is_bold, italic=is_italic)

    cand = str(header.get("candidate_line") or "").strip()
    if cand:
        # Nếu có `Mã đề: ...` -> tách thành bảng 2 cột không viền (cột phải đóng khung ô Mã đề chuẩn đề thi)
        m_code = re.search(r"(Mã\s*đề\s*[:\s]*[^\s,;]+)", cand, re.IGNORECASE)
        if m_code:
            left_cand = (cand[: m_code.start()] + cand[m_code.end() :]).strip(" .;,")
            code_txt = m_code.group(1).strip()
            ctbl = doc.add_table(rows=1, cols=2)
            ctbl.alignment = WD_TABLE_ALIGNMENT.CENTER
            _set_table_borderless(ctbl)
            c0, c1 = ctbl.cell(0, 0), ctbl.cell(0, 1)
            c0.width = Inches(4.7)
            c1.width = Inches(1.8)
            p0 = c0.paragraphs[0]
            _configure_paragraph(p0, "left")
            _style_run(p0.add_run(left_cand), bold=False)
            p1 = c1.paragraphs[0]
            _configure_paragraph(p1, "center")
            _style_run(p1.add_run(code_txt), bold=True)
            # Đóng khung viền mảnh quanh ô Mã đề bên phải
            tcPr = c1._tc.get_or_add_tcPr()
            tcPr.append(
                parse_xml(
                    f'<w:tcBorders {nsdecls("w")}>'
                    '<w:top w:val="single" w:sz="6" w:space="0" w:color="000000"/>'
                    '<w:left w:val="single" w:sz="6" w:space="0" w:color="000000"/>'
                    '<w:bottom w:val="single" w:sz="6" w:space="0" w:color="000000"/>'
                    '<w:right w:val="single" w:sz="6" w:space="0" w:color="000000"/>'
                    "</w:tcBorders>"
                )
            )
        else:
            pc = doc.add_paragraph()
            _configure_paragraph(pc, "justify")
            r = pc.add_run(cand)
            _style_run(r, bold=False)


def _split_bullet_segments(segments: list[dict[str, Any]]) -> list[list[dict[str, Any]]]:
    """Tách các dòng gạch đầu dòng `+ Giai đoạn 1:... + Giai đoạn 2:...` hoặc `\\n` thành từng đoạn riêng biệt."""
    lines: list[list[dict[str, Any]]] = [[]]
    bullet_split_re = re.compile(r"\n+|(?<=\S)\s+(?=\+\s*(?:Giai đoạn|Bước|Thí nghiệm|Ý))")
    for seg in segments:
        if seg.get("type", "text") != "text":
            lines[-1].append(seg)
            continue
        txt = seg.get("text", "")
        chunks = bullet_split_re.split(txt)
        for c_idx, chunk in enumerate(chunks):
            if c_idx > 0:
                lines.append([])
            if chunk.strip():
                lines[-1].append({**seg, "text": chunk.strip() if c_idx > 0 else chunk})
    return [ln for ln in lines if ln]


def _extract_reaction_scheme_from_segments(
    segments: list[dict[str, Any]],
) -> tuple[list[dict[str, Any]], str | None, list[dict[str, Any]]]:
    """
    Nếu danh sách segments có chứa sơ đồ phản ứng nhiều bước dùng `\\xrightarrow{...}`,
    tách riêng thành (trước sơ đồ, chuỗi LaTeX sơ đồ để dựng OMML `<m:limUpp>` căn giữa, sau sơ đồ).
    """
    full = ""
    has_xra = False
    for seg in segments:
        val = seg.get("latex", "") if seg.get("type") == "formula" else seg.get("text", "")
        if r"\xrightarrow" in val:
            has_xra = True
        full += val
    if not has_xra:
        return segments, None, []

    # Nếu chỉ là 1 formula segment duy nhất chứa \xrightarrow
    if len(segments) == 1 and segments[0].get("type") == "formula":
        return [], segments[0].get("latex", ""), []

    # Tách theo dấu ':' trước sơ đồ (vd "...sơ đồ sau: X \xrightarrow{...} CuSO4.5H2O(s)")
    first_xra = full.find(r"\xrightarrow")
    colon_idx = full.rfind(":", 0, first_xra)
    before_txt = full[: colon_idx + 1].strip() if colon_idx >= 0 else ""
    rest = full[colon_idx + 1 :].strip() if colon_idx >= 0 else full.strip()

    # Tách phần câu hỏi sau sơ đồ (vd: "Trong sơ đồ trên...", "Từ 1,0 tấn...", "Biết...", "Tính...", "Các chất...")
    after_m = re.search(
        r"(?<=\S)\s*(Trong\s+sơ\s+đồ|Các\s+chất\s+|Chất\s+|Từ\s+\d|Biết\s+|Tính\s+|Giá\s+trị\s+|Cho\s+biết)",
        rest,
    )
    if after_m:
        scheme_str = rest[: after_m.start()].strip()
        after_txt = rest[after_m.start() :].strip()
    else:
        scheme_str = rest
        after_txt = ""

    before_segs = [{"type": "text", "text": before_txt}] if before_txt else []
    after_segs = [{"type": "text", "text": after_txt}] if after_txt else []
    return before_segs, scheme_str, after_segs


def _set_table_borders(table: Any) -> None:
    tblPr = table._tbl.tblPr
    borders = parse_xml(
        f'<w:tblBorders {nsdecls("w")}>'
        '<w:top w:val="single" w:sz="4" w:space="0" w:color="000000"/>'
        '<w:left w:val="single" w:sz="4" w:space="0" w:color="000000"/>'
        '<w:bottom w:val="single" w:sz="4" w:space="0" w:color="000000"/>'
        '<w:right w:val="single" w:sz="4" w:space="0" w:color="000000"/>'
        '<w:insideH w:val="single" w:sz="4" w:space="0" w:color="000000"/>'
        '<w:insideV w:val="single" w:sz="4" w:space="0" w:color="000000"/>'
        "</w:tblBorders>"
    )
    tblPr.append(borders)


def _normalize_block_order(blocks: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """
    Chuẩn hóa danh sách blocks trước khi dựng Word:
    1. Nếu sau một câu `true_false` có các block `table` / `figure` / đoạn dữ kiện phụ (`+ Giai đoạn...`, `Cho biết...`)
       nằm lạc phía sau -> tự động kéo lên `middle_blocks` (đặt TRƯỚC các ý a), b), c), d))!
    2. Nếu có block mang nhãn `Câu X (tiếp theo).` -> gỡ nhãn lặp để nối mượt vào câu trước.
    3. Lọc bỏ các câu hỏi trùng lặp hoàn toàn (ví dụ khi chụp nhiều ảnh bị chồng lấn theo quy tắc ocrchem Mục I.5).
    """
    out: list[dict[str, Any]] = []
    seen_questions: set[str] = set()
    i = 0
    n = len(blocks)
    while i < n:
        blk = dict(blocks[i])
        btype = blk.get("type", "paragraph")
        lbl = (blk.get("label") or "").strip()

        if lbl and CONTINUATION_LABEL_RE.search(lbl):
            blk["label"] = ""
            if btype == "short_answer":
                blk["type"] = "paragraph"
                blk["segments"] = blk.get("stem", [])
                blk["alignment"] = "justify"
            lbl = ""

        # Lọc câu trùng lặp hoàn toàn (cùng loại, cùng nhãn `Câu X.` và cùng nội dung stem)
        if btype in ("mcq", "true_false", "short_answer") and lbl:
            stem_sig = "".join(
                (s.get("text") or s.get("latex") or "") for s in (blk.get("stem") or [])
            ).strip()
            q_sig = f"{btype}|{lbl.lower()}|{re.sub(r'\\s+', ' ', stem_sig).lower()}"
            if stem_sig and q_sig in seen_questions:
                i += 1
                continue
            if stem_sig:
                seen_questions.add(q_sig)

        if btype == "true_false":
            middle = list(blk.get("middle_blocks") or [])
            for extra_key in ("tables", "figures", "context_after_stem"):
                for item in blk.get(extra_key) or []:
                    middle.append(item)
            j = i + 1
            while j < n:
                nxt = blocks[j]
                nt = nxt.get("type", "paragraph")
                if nt in ("table", "figure"):
                    middle.append(nxt)
                    j += 1
                elif nt == "paragraph":
                    ptxt = "".join(s.get("text", "") for s in nxt.get("segments", [])).strip()
                    if re.match(r"^(\+|Cho biết|Biết rằng|Lưu ý|Bảng|Hình|Giai đoạn)", ptxt, re.IGNORECASE):
                        middle.append(nxt)
                        j += 1
                    else:
                        break
                else:
                    break
            blk["middle_blocks"] = middle
            out.append(blk)
            i = j
            continue

        out.append(blk)
        i += 1
    return out


def audit_docx_raw_latex(doc: Any) -> list[str]:
    """Tự động kiểm tra sau khi xuất .docx: phát hiện bất kỳ lệnh LaTeX thô hoặc `$` nào còn sót."""
    warnings: list[str] = []
    for idx, p in enumerate(doc.paragraphs, start=1):
        m = RAW_LATEX_AUDIT_RE.search(p.text)
        if m:
            warnings.append(f"Đoạn {idx} còn ký tự/lệnh thô '{m.group(0)}': {p.text[:90]}")
    for t_idx, tbl in enumerate(doc.tables, start=1):
        for r_idx, row in enumerate(tbl.rows, start=1):
            for c_idx, cell in enumerate(row.cells, start=1):
                m = RAW_LATEX_AUDIT_RE.search(cell.text)
                if m:
                    warnings.append(f"Bảng {t_idx} ({r_idx},{c_idx}) còn '{m.group(0)}': {cell.text[:80]}")
    return warnings


def build_docx(
    blocks: list[dict[str, Any]],
    output_path: str | Path,
    source_page_images: list[bytes] | None = None,
    header: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Dựng file .docx hoàn chỉnh theo quy chuẩn tuyệt đối từ danh sách blocks JSON."""
    doc = Document()
    source_page_images = source_page_images or []
    normalized_blocks = _normalize_block_order(blocks)

    # 1. Khổ giấy A4 + lề tiêu chuẩn
    for sec in doc.sections:
        sec.page_width = Mm(210)
        sec.page_height = Mm(297)
        sec.top_margin = Inches(0.7)
        sec.bottom_margin = Inches(0.7)
        sec.left_margin = Inches(0.7)
        sec.right_margin = Inches(0.7)

    # 2. Style Normal mặc định: Times New Roman 12 pt, đen, Justify, Multiple 1.08, Before/After 0 pt
    normal = doc.styles["Normal"]
    normal.font.name = "Times New Roman"
    normal.font.size = Pt(12)
    normal.font.color.rgb = RGBColor(0, 0, 0)
    normal.paragraph_format.space_before = Pt(0)
    normal.paragraph_format.space_after = Pt(0)
    normal.paragraph_format.line_spacing = 1.08
    normal.paragraph_format.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY

    if header:
        _render_exam_header(doc, header)

    question_count = 0
    figure_count = 0

    def render_segments_with_breaks(
        segments: list[dict[str, Any]],
        alignment: str = "justify",
        prefix_label: str = "",
        keep_with_next: bool = False,
    ) -> None:
        """Render đoạn có tự tách sơ đồ `\\xrightarrow` sang OMML căn giữa và tách gạch đầu dòng `+ Giai đoạn` sang từng đoạn."""
        before_segs, scheme_latex, after_segs = _extract_reaction_scheme_from_segments(segments)
        if scheme_latex is not None:
            if prefix_label or before_segs:
                p_pre = doc.add_paragraph()
                _configure_paragraph(p_pre, alignment, keep_with_next=True)
                if prefix_label:
                    r = p_pre.add_run(prefix_label + " ")
                    _style_run(r, bold=True)
                append_segments(p_pre, before_segs)
            p_eq = doc.add_paragraph()
            _configure_paragraph(p_eq, "center", keep_with_next=bool(after_segs) or keep_with_next)
            append_omml_equation(p_eq, scheme_latex)
            if after_segs:
                render_segments_with_breaks(after_segs, alignment=alignment, keep_with_next=keep_with_next)
            return

        line_groups = _split_bullet_segments(segments)
        if not line_groups and prefix_label:
            p0 = doc.add_paragraph()
            _configure_paragraph(p0, alignment, keep_with_next=keep_with_next)
            r = p0.add_run(prefix_label)
            _style_run(r, bold=True)
            return
        for idx_ln, ln_segs in enumerate(line_groups):
            pp = doc.add_paragraph()
            is_last = idx_ln == len(line_groups) - 1
            first_txt = "".join(s.get("text", "") for s in ln_segs[:1]).lstrip()
            is_sub_item = bool(re.match(r"^\([a-g1-9]\)", first_txt)) and not (idx_ln == 0 and prefix_label)
            _configure_paragraph(
                pp,
                alignment,
                keep_with_next=keep_with_next if is_last else True,
                keep_together=True,
                left_indent_in=0.2 if is_sub_item else 0.0,
            )
            if idx_ln == 0 and prefix_label:
                r = pp.add_run(prefix_label + " ")
                _style_run(r, bold=True)
            append_segments(pp, ln_segs)

    def render_subblock(sub: dict[str, Any]) -> None:
        nonlocal figure_count
        st = sub.get("type", "paragraph")
        if st == "table":
            headers = sub.get("headers") or []
            rows = sub.get("rows") or []
            all_rows = ([headers] if headers else []) + rows
            if not all_rows:
                return
            ncols = max(len(r) for r in all_rows)
            tbl = doc.add_table(rows=len(all_rows), cols=ncols)
            tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
            _set_table_borders(tbl)
            for r_idx, row in enumerate(all_rows):
                is_header = bool(headers) and r_idx == 0
                for c_idx in range(ncols):
                    cell = tbl.cell(r_idx, c_idx)
                    cp = cell.paragraphs[0]
                    _configure_paragraph(cp, "center" if is_header else "justify")
                    cell_segs = row[c_idx] if c_idx < len(row) else []
                    if isinstance(cell_segs, str):
                        cell_segs = [{"type": "text", "text": cell_segs}]
                    append_segments(cp, cell_segs, default_bold=is_header)
        elif st == "figure":
            bbox = sub.get("bbox") or []
            p_idx = int(sub.get("page_index", 0))
            img_bytes = _crop_figure(source_page_images, p_idx, bbox)
            if img_bytes:
                from PIL import Image

                figure_count += 1
                im = Image.open(io.BytesIO(img_bytes))
                width_in = min(5.6, im.width / 300.0)
                pf = doc.add_paragraph()
                _configure_paragraph(pf, sub.get("alignment", "center"))
                pf.add_run().add_picture(io.BytesIO(img_bytes), width=Inches(max(1.2, width_in)))
                if sub.get("caption"):
                    pc = doc.add_paragraph()
                    _configure_paragraph(pc, "center")
                    rc = pc.add_run(sub["caption"])
                    _style_run(rc, italic=True)
        else:
            segs = sub.get("segments")
            if segs is None and isinstance(sub.get("text"), str):
                segs = [{"type": "text", "text": sub["text"]}]
            render_segments_with_breaks(segs or [], alignment=sub.get("alignment", "justify"))

    for blk in normalized_blocks:
        btype = blk.get("type", "paragraph")

        if btype == "heading":
            segs = blk.get("segments")
            if segs is None and isinstance(blk.get("text"), str):
                segs = [{"type": "text", "text": blk["text"], "bold": True}]
            render_segments_with_breaks(segs or [], alignment=blk.get("alignment", "justify"), keep_with_next=True)

        elif btype == "paragraph":
            render_subblock(blk)

        elif btype == "mcq":
            question_count += 1
            lbl = (blk.get("label") or "").strip()
            render_segments_with_breaks(blk.get("stem", []), alignment="justify", prefix_label=lbl, keep_with_next=True)
            for mb in blk.get("middle_blocks") or []:
                render_subblock(mb)

            opts = blk.get("options") or {}
            layout = blk.get("layout", "1row")
            keys = [k for k in ("A", "B", "C", "D") if k in opts]
            if not keys:
                continue

            if layout == "1row":
                po = doc.add_paragraph()
                _configure_paragraph(po, "left", add_tab_stops=True, keep_together=True)
                for k in keys:
                    po.add_run("\t")
                    rk = po.add_run(f"{k}. ")
                    _style_run(rk, bold=True)
                    append_segments(po, opts[k])
            elif layout == "2rows":
                for p_i, pair in enumerate((("A", "B"), ("C", "D"))):
                    row_keys = [k for k in pair if k in opts]
                    if not row_keys:
                        continue
                    po = doc.add_paragraph()
                    _configure_paragraph(po, "left", add_tab_stops=True, keep_with_next=(p_i == 0), keep_together=True)
                    for idx_k, k in enumerate(row_keys):
                        po.add_run("\t" if idx_k == 0 else "\t\t")
                        rk = po.add_run(f"{k}. ")
                        _style_run(rk, bold=True)
                        append_segments(po, opts[k])
            else:
                for idx_k, k in enumerate(keys):
                    po = doc.add_paragraph()
                    _configure_paragraph(po, "justify", add_tab_stops=True, keep_with_next=(idx_k < len(keys) - 1), keep_together=True)
                    po.add_run("\t")
                    rk = po.add_run(f"{k}. ")
                    _style_run(rk, bold=True)
                    append_segments(po, opts[k])

        elif btype == "true_false":
            # Luôn xuất đúng thứ tự: câu dẫn -> bảng / hình / dữ kiện phụ -> sau cùng mới xuất a), b), c), d) in đậm (KHÔNG kẻ bảng Đúng/Sai)
            question_count += 1
            lbl = (blk.get("label") or "").strip()
            render_segments_with_breaks(blk.get("stem", []), alignment="justify", prefix_label=lbl, keep_with_next=True)

            for mb in blk.get("middle_blocks") or []:
                render_subblock(mb)

            stmts = blk.get("statements", [])
            for s_idx, st in enumerate(stmts):
                ps = doc.add_paragraph()
                _configure_paragraph(
                    ps,
                    "justify",
                    keep_with_next=(s_idx < len(stmts) - 1),
                    keep_together=True,
                    left_indent_in=0.2,
                )
                rk = ps.add_run(f"{st.get('key', '').strip()} ")
                _style_run(rk, bold=True)
                append_segments(ps, st.get("segments", []))

        elif btype == "short_answer":
            question_count += 1
            lbl = (blk.get("label") or "").strip()
            has_follow = bool(blk.get("middle_blocks") or blk.get("after_stem"))
            render_segments_with_breaks(blk.get("stem", []), alignment="justify", prefix_label=lbl, keep_with_next=has_follow)
            for mb in blk.get("middle_blocks") or []:
                render_subblock(mb)
            if blk.get("after_stem"):
                render_segments_with_breaks(blk.get("after_stem", []), alignment="justify")

        elif btype in ("table", "figure"):
            render_subblock(blk)

    out_path = Path(output_path)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    doc.save(str(out_path))

    # Post-export Round-trip Verification theo quy chuẩn ocrchem Mục VI: mở lại chính file DOCX đã lưu từ đĩa để kiểm tra & tự sửa sạch!
    reopened = Document(str(out_path))
    fixed_any = False

    def _sanitize_saved_run(r: Any) -> bool:
        changed = False
        txt = r.text or ""
        if not txt:
            return False
        if r.font.superscript and "-" in txt:
            txt = txt.replace("-", EN_DASH)
            changed = True
        if "\\" in txt:
            cleaned = _normalize_latex_symbols(txt, keep_xrightarrow=False)
            if cleaned != txt:
                txt = cleaned
                changed = True
        if changed:
            r.text = txt
        return changed

    for p in reopened.paragraphs:
        for r in p.runs:
            if _sanitize_saved_run(r):
                fixed_any = True
    for tbl in reopened.tables:
        for row in tbl.rows:
            for cell in row.cells:
                for p in cell.paragraphs:
                    for r in p.runs:
                        if _sanitize_saved_run(r):
                            fixed_any = True
    if fixed_any:
        reopened.save(str(out_path))
    warnings = audit_docx_raw_latex(reopened)

    return {
        "ok": True,
        "outputPath": str(out_path),
        "questionCount": question_count,
        "figureCount": figure_count,
        "warnings": warnings,
    }


def build_answers_docx(
    answers: dict[str, Any],
    output_path: str | Path,
    title: str | None = None,
) -> dict[str, Any]:
    """
    Xuất riêng bảng đáp án (PHẦN I / PHẦN II / PHẦN III) ra 1 file Word (.docx) chuẩn A4,
    Times New Roman 12 pt, màu đen, trình bày dạng bảng rõ ràng.
    """
    doc = Document()
    for sec in doc.sections:
        sec.page_width = Mm(210)
        sec.page_height = Mm(297)
        sec.top_margin = Inches(0.75)
        sec.bottom_margin = Inches(0.75)
        sec.left_margin = Inches(0.75)
        sec.right_margin = Inches(0.75)

    normal = doc.styles["Normal"]
    normal.font.name = "Times New Roman"
    normal.font.size = Pt(12)
    normal.font.color.rgb = RGBColor(0, 0, 0)

    def set_cell_text(cell: Any, text: str, bold: bool = False, align: str = "center") -> None:
        cp = cell.paragraphs[0]
        _configure_paragraph(cp, align)
        r = cp.add_run(text)
        _style_run(r, bold=bold)

    # Tiêu đề tài liệu
    p_title = doc.add_paragraph()
    _configure_paragraph(p_title, "center")
    r_title = p_title.add_run("BẢNG ĐÁP ÁN")
    _style_run(r_title, bold=True)
    r_title.font.size = Pt(14)

    if title and title.strip():
        p_sub = doc.add_paragraph()
        _configure_paragraph(p_sub, "center")
        r_sub = p_sub.add_run(title.strip())
        _style_run(r_sub, italic=True)

    mcq = answers.get("mcq") or []
    true_false = answers.get("true_false") or []
    short_answer = answers.get("short_answer") or []

    def _q_num(item: Any, fallback: int) -> str:
        raw = str(item.get("question", "") if isinstance(item, dict) else "").strip()
        m = re.search(r"\d+", raw)
        return m.group(0) if m else str(fallback)

    def _tf_keys_of(items: list[Any]) -> list[str]:
        ks: set[str] = set()
        for it in items:
            if isinstance(it, dict):
                for k in it.keys():
                    kl = str(k).strip().lower()
                    if len(kl) == 1 and "a" <= kl <= "z":
                        ks.add(kl)
        return sorted(ks)

    tf_keys = _tf_keys_of(true_false) or ["a", "b", "c", "d"]
    is_standard_18_4_6 = (
        len(mcq) == 18
        and len(true_false) == 4
        and len(short_answer) == 6
        and set(tf_keys) == {"a", "b", "c", "d"}
    )

    if is_standard_18_4_6:
        # Form chuẩn đề thi THPT 3 phần (18 - 4 - 6, mỗi câu Đúng/Sai 4 ý a-d) dạng bảng ngang gọn đẹp
        # PHẦN I: 4 hàng × 10 cột (2 đợt × 9 câu: 1..9 và 10..18)
        p1 = doc.add_paragraph()
        _configure_paragraph(p1, "left")
        p1.paragraph_format.space_before = Pt(8)
        p1.paragraph_format.space_after = Pt(4)
        _style_run(p1.add_run("PHẦN I. Câu trắc nghiệm nhiều phương án lựa chọn"), bold=True)

        tbl1 = doc.add_table(rows=4, cols=10)
        tbl1.alignment = WD_TABLE_ALIGNMENT.CENTER
        tbl1.style = "Table Grid"
        for blk_idx, start in enumerate((0, 9)):
            r_q = blk_idx * 2
            r_a = r_q + 1
            set_cell_text(tbl1.cell(r_q, 0), "Câu", bold=True)
            set_cell_text(tbl1.cell(r_a, 0), "Đáp án", bold=True)
            tbl1.cell(r_q, 0).width = Inches(1.15)
            tbl1.cell(r_a, 0).width = Inches(1.15)
            for offset in range(9):
                item = mcq[start + offset]
                col = offset + 1
                set_cell_text(tbl1.cell(r_q, col), _q_num(item, start + offset + 1))
                set_cell_text(tbl1.cell(r_a, col), str(item.get("answer", "")).strip())
                tbl1.cell(r_q, col).width = Inches(0.62)
                tbl1.cell(r_a, col).width = Inches(0.62)

        # PHẦN II: 2 hàng × 5 cột (Câu 1..4 và chuỗi 4 ký tự Đ/S liền nhau, vd: ĐSĐĐ)
        p2 = doc.add_paragraph()
        _configure_paragraph(p2, "left")
        p2.paragraph_format.space_before = Pt(10)
        p2.paragraph_format.space_after = Pt(4)
        _style_run(p2.add_run("PHẦN II. Câu trắc nghiệm đúng sai"), bold=True)

        tbl2 = doc.add_table(rows=2, cols=5)
        tbl2.alignment = WD_TABLE_ALIGNMENT.CENTER
        tbl2.style = "Table Grid"
        set_cell_text(tbl2.cell(0, 0), "Câu", bold=True)
        set_cell_text(tbl2.cell(1, 0), "Đáp án", bold=True)
        tbl2.cell(0, 0).width = Inches(1.4)
        tbl2.cell(1, 0).width = Inches(1.4)
        for idx, item in enumerate(true_false):
            col = idx + 1
            code = "".join(str(item.get(k, "")).strip() for k in ("a", "b", "c", "d"))
            set_cell_text(tbl2.cell(0, col), _q_num(item, idx + 1))
            set_cell_text(tbl2.cell(1, col), code)
            tbl2.cell(0, col).width = Inches(1.33)
            tbl2.cell(1, col).width = Inches(1.33)

        # PHẦN III: 2 hàng × 7 cột (Câu 1..6 và đáp án trả lời ngắn)
        p3 = doc.add_paragraph()
        _configure_paragraph(p3, "left")
        p3.paragraph_format.space_before = Pt(10)
        p3.paragraph_format.space_after = Pt(4)
        _style_run(p3.add_run("PHẦN III. Câu trắc nghiệm trả lời ngắn"), bold=True)

        tbl3 = doc.add_table(rows=2, cols=7)
        tbl3.alignment = WD_TABLE_ALIGNMENT.CENTER
        tbl3.style = "Table Grid"
        set_cell_text(tbl3.cell(0, 0), "Câu", bold=True)
        set_cell_text(tbl3.cell(1, 0), "Đáp án", bold=True)
        tbl3.cell(0, 0).width = Inches(1.15)
        tbl3.cell(1, 0).width = Inches(1.15)
        for idx, item in enumerate(short_answer):
            col = idx + 1
            set_cell_text(tbl3.cell(0, col), _q_num(item, idx + 1))
            set_cell_text(tbl3.cell(1, col), str(item.get("answer", "")).strip())
            tbl3.cell(0, col).width = Inches(0.93)
            tbl3.cell(1, col).width = Inches(0.93)
    else:
        # PHẦN I: Trắc nghiệm nhiều phương án lựa chọn (xếp 4 cặp Câu/Đáp án trên mỗi hàng)
        if mcq:
            p1 = doc.add_paragraph()
            _configure_paragraph(p1, "left")
            p1.paragraph_format.space_before = Pt(8)
            p1.paragraph_format.space_after = Pt(4)
            _style_run(p1.add_run("PHẦN I. Câu trắc nghiệm nhiều phương án lựa chọn"), bold=True)

            pairs_per_row = min(4, max(1, len(mcq)))
            n_rows = (len(mcq) + pairs_per_row - 1) // pairs_per_row
            tbl = doc.add_table(rows=n_rows + 1, cols=pairs_per_row * 2)
            tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
            tbl.style = "Table Grid"
            for c in range(pairs_per_row):
                set_cell_text(tbl.cell(0, c * 2), "Câu", bold=True)
                set_cell_text(tbl.cell(0, c * 2 + 1), "Đáp án", bold=True)
            for idx, item in enumerate(mcq):
                r_idx = (idx // pairs_per_row) + 1
                c_idx = (idx % pairs_per_row) * 2
                set_cell_text(tbl.cell(r_idx, c_idx), str(item.get("question", "")).strip())
                set_cell_text(tbl.cell(r_idx, c_idx + 1), str(item.get("answer", "")).strip(), bold=True)

        # PHẦN II: Câu trắc nghiệm đúng sai (hỗ trợ linh hoạt cả 4 ý a-d lẫn nhiều ý mở rộng a-l)
        if true_false:
            p2 = doc.add_paragraph()
            _configure_paragraph(p2, "left")
            p2.paragraph_format.space_before = Pt(10)
            p2.paragraph_format.space_after = Pt(4)
            _style_run(p2.add_run("PHẦN II. Câu trắc nghiệm đúng sai"), bold=True)

            if len(tf_keys) <= 6:
                tbl = doc.add_table(rows=len(true_false) + 1, cols=1 + len(tf_keys))
                tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
                tbl.style = "Table Grid"
                set_cell_text(tbl.cell(0, 0), "Câu", bold=True)
                for c_idx, k in enumerate(tf_keys, start=1):
                    set_cell_text(tbl.cell(0, c_idx), f"Ý {k})", bold=True)
                for idx, item in enumerate(true_false):
                    r_idx = idx + 1
                    set_cell_text(tbl.cell(r_idx, 0), str(item.get("question", "")).strip(), bold=True)
                    for c_idx, k in enumerate(tf_keys, start=1):
                        set_cell_text(tbl.cell(r_idx, c_idx), str(item.get(k, "")).strip())
            else:
                tbl = doc.add_table(rows=len(true_false) + 1, cols=2)
                tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
                tbl.style = "Table Grid"
                set_cell_text(tbl.cell(0, 0), "Câu", bold=True)
                set_cell_text(tbl.cell(0, 1), "Đáp án các ý", bold=True)
                for idx, item in enumerate(true_false):
                    r_idx = idx + 1
                    set_cell_text(tbl.cell(r_idx, 0), str(item.get("question", "")).strip(), bold=True)
                    parts = [f"{k}) {str(item.get(k, '')).strip()}" for k in tf_keys if str(item.get(k, "")).strip()]
                    set_cell_text(tbl.cell(r_idx, 1), "  |  ".join(parts), align="left")

        # PHẦN III: Câu trắc nghiệm trả lời ngắn
        if short_answer:
            p3 = doc.add_paragraph()
            _configure_paragraph(p3, "left")
            p3.paragraph_format.space_before = Pt(10)
            p3.paragraph_format.space_after = Pt(4)
            _style_run(p3.add_run("PHẦN III. Câu trắc nghiệm trả lời ngắn"), bold=True)

            pairs_per_row = min(2, max(1, len(short_answer)))
            n_rows = (len(short_answer) + pairs_per_row - 1) // pairs_per_row
            tbl = doc.add_table(rows=n_rows + 1, cols=pairs_per_row * 2)
            tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
            tbl.style = "Table Grid"
            for c in range(pairs_per_row):
                set_cell_text(tbl.cell(0, c * 2), "Câu", bold=True)
                set_cell_text(tbl.cell(0, c * 2 + 1), "Đáp án", bold=True)
            for idx, item in enumerate(short_answer):
                r_idx = (idx // pairs_per_row) + 1
                c_idx = (idx % pairs_per_row) * 2
                set_cell_text(tbl.cell(r_idx, c_idx), str(item.get("question", "")).strip())
                set_cell_text(tbl.cell(r_idx, c_idx + 1), str(item.get("answer", "")).strip(), bold=True)

    out_path = Path(output_path)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    doc.save(str(out_path))
    total = len(mcq) + len(true_false) + len(short_answer)
    return {"ok": True, "outputPath": str(out_path), "totalAnswers": total}

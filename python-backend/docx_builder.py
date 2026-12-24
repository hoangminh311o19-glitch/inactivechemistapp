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
UNICODE_SUB_MAP = str.maketrans("₀₁₂₃₄₅₆₇₈₉", "0123456789")
UNICODE_SUP_MAP = str.maketrans("⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻", "0123456789+-")


def _clean_latex_wrappers(latex: str) -> str:
    s = (latex or "").strip()
    s = re.sub(r"^\$+|\$+$", "", s).strip()
    if s.startswith(r"\ce{") and s.endswith("}"):
        s = s[4:-1].strip()
    s = s.replace(r"\mathrm{", "").replace(r"\text{", "")
    # Chuẩn hóa ký tự chỉ số Unicode nếu LLM trả lẫn vào LaTeX
    s = s.translate(UNICODE_SUB_MAP).translate(UNICODE_SUP_MAP)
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


def _style_run(run: Any, bold: bool = False, italic: bool = False, sub: bool = False, sup: bool = False) -> None:
    run.font.name = "Times New Roman"
    run.font.size = Pt(12)
    run.font.color.rgb = RGBColor(0, 0, 0)
    run.bold = bold
    run.italic = italic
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


def _configure_paragraph(p: Any, alignment: str = "justify", add_tab_stops: bool = False) -> None:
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

    # Chuyển mũi tên cơ bản nếu có
    raw = raw.replace(r"\rightarrow", "→").replace("->", "→").replace(r"\rightleftharpoons", "⇌")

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


def _m_run(text: str, italic: bool = False) -> Any:
    mr = _m_el("r")
    # Đặt kiểu chữ thường (roman/upright) cho công thức hóa học / số
    if not italic:
        mrPr = _m_el("rPr")
        msty = _m_el("sty")
        msty.set(qn("m:val"), "p")
        mrPr.append(msty)
        mr.append(mrPr)
    wrPr = OxmlElement("w:rPr")
    rFonts = OxmlElement("w:rFonts")
    for attr in ("w:ascii", "w:hAnsi", "w:cs", "w:eastAsia"):
        rFonts.set(qn(attr), "Cambria Math")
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


def _build_omml_nodes(expr: str) -> list[Any]:
    """Chuyển chuỗi LaTeX (ion đa nguyên tử, phân số, căn thức, chỉ số trên/dưới) sang danh sách node OMML."""
    nodes: list[Any] = []
    s = _clean_latex_wrappers(expr)
    i = 0
    n = len(s)

    while i < n:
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
    raw = _clean_latex_wrappers(latex)
    state_match = TRAILING_STATE_RE.search(raw)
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


def append_segments(paragraph: Any, segments: list[dict[str, Any]], default_bold: bool = False) -> None:
    for seg in segments:
        stype = seg.get("type", "text")
        if stype == "formula":
            latex = seg.get("latex", "")
            cat = classify_formula(latex, seg.get("category"))
            if cat in ("polyatomic_ion", "math_complex"):
                append_omml_equation(paragraph, latex)
            else:
                append_plain_formula(paragraph, latex, bold=default_bold or bool(seg.get("bold")))
            if seg.get("state"):
                append_state_symbol(paragraph, seg.get("state"))
        else:
            txt = seg.get("text", "")
            # Tự nhận diện ký hiệu trạng thái (s), (l), (g), (aq) nếu nằm lẫn trong text thường
            parts = re.split(r"(\((?:s|l|g|aq)\))", txt)
            for part in parts:
                if not part:
                    continue
                if STATE_RE.match(part):
                    append_state_symbol(paragraph, part)
                else:
                    r = paragraph.add_run(part)
                    _style_run(
                        r,
                        bold=default_bold or bool(seg.get("bold")),
                        italic=bool(seg.get("italic")),
                    )


def _crop_figure(source_images: list[bytes], page_idx: int, bbox: list[float]) -> bytes | None:
    """Crop hình vẽ 300 DPI từ trang nguồn theo bbox chuẩn hóa 0..1000, giữ nguyên màu và tỷ lệ."""
    if page_idx < 0 or page_idx >= len(source_images) or len(bbox) != 4:
        return None
    from PIL import Image

    img = Image.open(io.BytesIO(source_images[page_idx]))
    w, h = img.size
    x0 = max(0, min(w - 1, int(bbox[0] / 1000.0 * w)))
    y0 = max(0, min(h - 1, int(bbox[1] / 1000.0 * h)))
    x1 = max(x0 + 4, min(w, int(bbox[2] / 1000.0 * w)))
    y1 = max(y0 + 4, min(h, int(bbox[3] / 1000.0 * h)))
    cropped = img.crop((x0, y0, x1, y1))
    out = io.BytesIO()
    cropped.save(out, format="PNG")
    return out.getvalue()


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


def build_docx(
    blocks: list[dict[str, Any]],
    output_path: str | Path,
    source_page_images: list[bytes] | None = None,
) -> dict[str, Any]:
    """Dựng file .docx hoàn chỉnh theo quy chuẩn tuyệt đối từ danh sách blocks JSON."""
    doc = Document()
    source_page_images = source_page_images or []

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

    question_count = 0
    figure_count = 0

    for blk in blocks:
        btype = blk.get("type", "paragraph")

        if btype in ("heading", "paragraph"):
            p = doc.add_paragraph()
            _configure_paragraph(p, blk.get("alignment", "justify"))
            append_segments(p, blk.get("segments", []))

        elif btype == "mcq":
            question_count += 1
            p = doc.add_paragraph()
            _configure_paragraph(p, "justify")
            lbl = (blk.get("label") or "").strip()
            if lbl:
                r = p.add_run(lbl + " ")
                _style_run(r, bold=True)
            append_segments(p, blk.get("stem", []))

            opts = blk.get("options") or {}
            layout = blk.get("layout", "1row")
            keys = [k for k in ("A", "B", "C", "D") if k in opts]
            if not keys:
                continue

            if layout == "1row":
                po = doc.add_paragraph()
                _configure_paragraph(po, "left", add_tab_stops=True)
                for k in keys:
                    po.add_run("\t")
                    rk = po.add_run(f"{k}. ")
                    _style_run(rk, bold=True)
                    append_segments(po, opts[k])
            elif layout == "2rows":
                for pair in (("A", "B"), ("C", "D")):
                    row_keys = [k for k in pair if k in opts]
                    if not row_keys:
                        continue
                    po = doc.add_paragraph()
                    _configure_paragraph(po, "left", add_tab_stops=True)
                    for idx_k, k in enumerate(row_keys):
                        po.add_run("\t" if idx_k == 0 else "\t\t")
                        rk = po.add_run(f"{k}. ")
                        _style_run(rk, bold=True)
                        append_segments(po, opts[k])
            else:
                for k in keys:
                    po = doc.add_paragraph()
                    _configure_paragraph(po, "justify", add_tab_stops=True)
                    po.add_run("\t")
                    rk = po.add_run(f"{k}. ")
                    _style_run(rk, bold=True)
                    append_segments(po, opts[k])

        elif btype == "true_false":
            # CHỈ xuất câu dẫn và các ý a), b), c), d) in đậm — TUYỆT ĐỐI KHÔNG tạo bảng kẻ ô Đúng/Sai
            question_count += 1
            p = doc.add_paragraph()
            _configure_paragraph(p, "justify")
            lbl = (blk.get("label") or "").strip()
            if lbl:
                r = p.add_run(lbl + " ")
                _style_run(r, bold=True)
            append_segments(p, blk.get("stem", []))

            for st in blk.get("statements", []):
                ps = doc.add_paragraph()
                _configure_paragraph(ps, "justify")
                rk = ps.add_run(f"{st.get('key', '').strip()} ")
                _style_run(rk, bold=True)
                append_segments(ps, st.get("segments", []))

        elif btype == "short_answer":
            question_count += 1
            p = doc.add_paragraph()
            _configure_paragraph(p, "justify")
            lbl = (blk.get("label") or "").strip()
            if lbl:
                r = p.add_run(lbl + " ")
                _style_run(r, bold=True)
            append_segments(p, blk.get("stem", []))

        elif btype == "table":
            headers = blk.get("headers") or []
            rows = blk.get("rows") or []
            all_rows = ([headers] if headers else []) + rows
            if not all_rows:
                continue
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

        elif btype == "figure":
            bbox = blk.get("bbox") or []
            p_idx = int(blk.get("page_index", 0))
            img_bytes = _crop_figure(source_page_images, p_idx, bbox)
            if img_bytes:
                from PIL import Image

                figure_count += 1
                im = Image.open(io.BytesIO(img_bytes))
                width_in = min(5.6, im.width / 300.0)
                p = doc.add_paragraph()
                _configure_paragraph(p, blk.get("alignment", "center"))
                p.add_run().add_picture(io.BytesIO(img_bytes), width=Inches(max(1.2, width_in)))
                if blk.get("caption"):
                    pc = doc.add_paragraph()
                    _configure_paragraph(pc, "center")
                    rc = pc.add_run(blk["caption"])
                    _style_run(rc, italic=True)

    out_path = Path(output_path)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    doc.save(str(out_path))
    return {
        "ok": True,
        "outputPath": str(out_path),
        "questionCount": question_count,
        "figureCount": figure_count,
    }

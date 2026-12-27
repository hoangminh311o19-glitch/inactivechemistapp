"""Tách trang / từng câu hỏi từ PDF bằng PyMuPDF (pymupdf) kèm giãn khoảng trắng cho Teach Mode và bóc tách đáp án."""
from __future__ import annotations

import base64
import io
import json
import re
from pathlib import Path
from typing import Any

from config import BackendConfig, call_gemini_with_retry, safe_parse_llm_json
from ocr_prompts import ANSWER_EXTRACT_PROMPT, SOLVE_EXAM_ANSWERS_PROMPT

QUESTION_RE = re.compile(r"^\s*(Câu|Bài)\s+(\d+)\s*[\.:]", re.IGNORECASE)
SECTION_RE = re.compile(r"^\s*PHẦN\s+(I{1,3}|IV|V|\d+)\b", re.IGNORECASE)
PAGE_FOOTER_RE = re.compile(
    r"^\s*(?:Trang\s*\d+\s*(?:/\s*\d+)?|Page\s*\d+\s*(?:/\s*\d+)?|\d+\s*\|\s*P\s*a\s*g\s*e|[-–—]\s*\d+\s*[-–—])\s*$",
    re.IGNORECASE,
)
SMALL_MARK_TEXT_RE = re.compile(r"^[\s•·∙⋅◦○●°\+\-–\*'\"`^~]+$")
# Khớp cặp (số câu 1..120 + đáp án A-D), KHÔNG khớp nhãn phương án kế tiếp như "140. B."
MCQ_ANS_RE = re.compile(r"(?:^|[\s|;])(?:Câu\s*)?(\d{1,3})\s*[\.\-:]\s*([A-D])(?![A-Za-z0-9\.])")
ANSWER_HEADER_RE = re.compile(
    r"(?:^|\n)\s*(?:ĐÁP\s*ÁN|BẢNG\s*ĐÁP\s*ÁN|HƯỚNG\s*DẪN\s*CHẤM|ĐÁP\s*ÁN\s*THAM\s*KHẢO|ANSWER\s*KEY)\b",
    re.IGNORECASE,
)
TF_ANS_RE = re.compile(
    r"(?:Câu\s*)?(\d+)\s*[\.\-:]?\s*a\s*[\)\.\-:]?\s*([ĐDS])\s*[,;\s]+b\s*[\)\.\-:]?\s*([ĐDS])\s*[,;\s]+c\s*[\)\.\-:]?\s*([ĐDS])\s*[,;\s]+d\s*[\)\.\-:]?\s*([ĐDS])",
    re.IGNORECASE,
)


def _normalize_png_width(png_bytes: bytes, target_width: int) -> tuple[bytes, int, int]:
    """Đồng bộ độ rộng ảnh nếu các trang PDF có bề rộng khác nhau (không thêm lề trắng phía dưới)."""
    from PIL import Image

    img = Image.open(io.BytesIO(png_bytes)).convert("RGB")
    w, h = img.size
    if target_width <= w:
        return png_bytes, w, h
    canvas = Image.new("RGB", (target_width, h), (255, 255, 255))
    canvas.paste(img, (0, 0))
    out = io.BytesIO()
    canvas.save(out, format="PNG", optimize=True)
    return out.getvalue(), target_width, h


def _page_content_bottom(page: Any, fallback_y1: float, skip_page_footer: bool = False) -> float:
    """Tìm tọa độ đáy thực tế của nội dung (chữ, hình, vector) trên trang để không cắt kèm khoảng trống thừa cuối trang."""
    max_y = 0.0
    page_h = float(page.rect.y1)
    text_dict = page.get_text("dict")
    for blk in text_dict.get("blocks", []):
        bbox = blk.get("bbox")
        if not bbox:
            continue
        if blk.get("type", 0) == 0:
            # Chỉ tính block chữ có nội dung thực (bỏ qua dòng số trang "Trang 2/6" ở chân trang khi nối câu sang trang)
            txt = " ".join(
                (sp.get("text") or "").strip()
                for ln in blk.get("lines", [])
                for sp in ln.get("spans", [])
            ).strip()
            if not txt:
                continue
            if skip_page_footer and float(bbox[1]) > page_h * 0.82 and PAGE_FOOTER_RE.match(txt):
                continue
            max_y = max(max_y, float(bbox[3]))
        else:
            # Block ảnh
            max_y = max(max_y, float(bbox[3]))
    for drw in page.get_drawings():
        r = drw.get("rect")
        if r is not None and r.y1 < page.rect.y1 - 6:
            max_y = max(max_y, float(r.y1))
    if max_y <= 0.0:
        return fallback_y1
    return min(fallback_y1, max_y + 8.0)


def _is_white_row(gray_bytes: bytes, width: int, row: int, x0: int, x1: int, threshold: int = 245) -> bool:
    """Kiểm tra hàng ngang `row` (trong khoảng [x0, x1)) có trắng hoàn toàn không."""
    start = row * width + x0
    end = row * width + x1
    segment = gray_bytes[start:end]
    return not segment or min(segment) >= threshold


def _find_clean_cut_row(
    gray_bytes: bytes,
    width: int,
    height: int,
    x0: int,
    x1: int,
    lo_row: int,
    hi_row: int,
    prefer_row: int,
) -> int:
    """
    Tìm hàng pixel trắng hoàn toàn trong khoảng [lo_row, hi_row], ưu tiên gần `prefer_row`
    (ngay dưới mép đáy phương án A/B/C/D của câu trước, cách xa phần trên của Câu sau để bảo toàn dấu `•`, số mũ...).
    """
    lo = max(0, min(height - 1, lo_row))
    hi = max(lo, min(height - 1, hi_row))
    pref = max(lo, min(hi, prefer_row))

    white_rows = [r for r in range(lo, hi + 1) if _is_white_row(gray_bytes, width, r, x0, x1)]
    if not white_rows:
        return pref
    return min(white_rows, key=lambda r: (abs(r - pref), r))


def is_exam_pdf(pdf_path: str | Path) -> bool:
    """
    Nhận diện nhanh (100% offline bằng PyMuPDF) xem file PDF có phải là Đề thi / Phiếu câu hỏi
    (có từ 2 mốc `Câu 1.`, `Câu 2.`... trở lên) hay là tài liệu PDF thông thường
    (Google PDF, Cốc Cốc PDF, WPS PDF, sách giáo khoa, bài giảng...).
    """
    import pymupdf

    doc = pymupdf.open(str(pdf_path))
    q_count = 0
    try:
        # Quét tối đa 6 trang đầu là đủ nhận diện chính xác
        for page_idx in range(min(len(doc), 6)):
            text = doc[page_idx].get_text("text") or ""
            for raw_line in text.splitlines():
                line = raw_line.strip()
                if not line:
                    continue
                if QUESTION_RE.match(line):
                    q_count += 1
                    if q_count >= 2:
                        return True
    finally:
        doc.close()
    return False


def split_pdf_to_board_pages(
    pdf_path: str | Path,
    dpi: int = 180,
    question_gap_px: int = 140,
    split_by_question: bool = True,
    canvas_width: int = 860,
    gap_part1_px: int | None = None,
    gap_part2_px: int | None = None,
    gap_part3_px: int | None = None,
) -> list[dict[str, Any]]:
    """
    Quét toàn bộ các trang PDF bằng PyMuPDF, cắt trọn vẹn từng khối câu hỏi (`Câu 1.` → hết `A/B/C/D`,
    kể cả dấu chấm gốc tự do `•`, số mũ `¹⁸O`, hình/bảng của câu đó) theo hàng pixel trắng thực sự giữa
    2 câu (không cắt lẹm chữ hay tách rời dấu `•`, không chèn lề trắng vào bên trong ảnh).
    Khoảng trắng giảng bài (`question_gap_px`) được tạo bằng tọa độ `y` trên Excalidraw.
    """
    import pymupdf
    from PIL import Image

    doc = pymupdf.open(str(pdf_path))
    zoom = dpi / 72.0
    mat = pymupdf.Matrix(zoom, zoom)
    raw_items: list[dict[str, Any]] = []
    max_raw_w = 0

    try:
        for page_idx in range(len(doc)):
            page = doc[page_idx]
            rect = page.rect

            # Render trang 1 lần duy nhất ở DPI chuẩn để vừa dò hàng trắng vừa cắt chính xác đến từng pixel
            page_pix = page.get_pixmap(matrix=mat, alpha=False)
            page_img = Image.frombytes("RGB", (page_pix.width, page_pix.height), page_pix.samples)
            gray_img = page_img.convert("L")
            gray_bytes = gray_img.tobytes()
            pw_full, ph_full = page_img.size

            crop_x0 = max(0, min(pw_full - 1, round((rect.x0 + 12.0) * zoom)))
            crop_x1 = max(crop_x0 + 1, min(pw_full, round((rect.x1 - 12.0) * zoom)))

            anchors_row: list[tuple[int, str, str]] = []

            # Khi người dùng bật khoảng trắng (chung hoặc riêng từng phần P.I / P.II / P.III), cắt theo từng câu
            has_any_gap = (
                question_gap_px > 0
                or (gap_part1_px is not None and gap_part1_px > 0)
                or (gap_part2_px is not None and gap_part2_px > 0)
                or (gap_part3_px is not None and gap_part3_px > 0)
            )
            if split_by_question and has_any_gap:
                text_dict = page.get_text("dict")
                # Thu thập dòng chữ thực, dòng ký hiệu nhỏ (dấu chấm `•`, chỉ số trên rời) và mọi span
                real_lines: list[tuple[float, float, float, str]] = []
                small_marks: list[tuple[float, float]] = []

                for blk in text_dict.get("blocks", []):
                    if blk.get("type", 0) != 0:
                        continue
                    for ln in blk.get("lines", []):
                        spans = ln.get("spans", [])
                        ln_text = "".join(sp.get("text", "") for sp in spans).strip()
                        if not ln_text:
                            continue
                        x0, y0, x1, y1 = (float(v) for v in ln["bbox"])
                        lh = y1 - y0
                        lw = x1 - x0
                        # CHỈ xem là ký hiệu rời (dấu chấm gốc tự do `•`...) khi CẢ DÒNG là ký hiệu nhỏ;
                        # TUYỆT ĐỐI không tách span chỉ số dưới (`FeCl3`, `Cu(OH)2`) ra khỏi dòng `A. B. C. D.`!
                        if (lh < 12.0 and lw < 12.0) or SMALL_MARK_TEXT_RE.match(ln_text):
                            small_marks.append((y0, y1))
                        else:
                            real_lines.append((y0, y1, x0, ln_text))

                # Thu thập thêm hộp tọa độ của mọi ảnh nhúng (ChemDraw/MathType/công thức polymer...) & nét vẽ vector
                # để không bao giờ cắt ngang phần đáy hình nhô xuống thấp hơn dòng chữ "A. B. C. D."
                visual_boxes: list[tuple[float, float]] = []
                for img in page.get_images(full=True):
                    try:
                        for r in page.get_image_rects(img[0]):
                            if r.height < rect.height * 0.85:
                                visual_boxes.append((float(r.y0), float(r.y1)))
                    except Exception:
                        pass
                # Cũng quét các block ảnh (type == 1) trong text_dict (bao gồm Form XObject / ảnh inline)
                for blk in text_dict.get("blocks", []):
                    if blk.get("type", 0) == 1 and blk.get("bbox"):
                        by0, by1 = float(blk["bbox"][1]), float(blk["bbox"][3])
                        if (by1 - by0) < rect.height * 0.85:
                            visual_boxes.append((by0, by1))

                # Thu thập thêm các vector/drawing nhỏ (dấu chấm tròn gốc tự do `•`, mũi tên nhỏ, dấu `+`/`-`...)
                for drw in page.get_drawings():
                    r = drw.get("rect")
                    if r is None:
                        continue
                    if r.height < 12.0 and r.width < 12.0:
                        small_marks.append((float(r.y0), float(r.y1)))
                    if r.height < rect.height * 0.85 and r.height >= 2.0:
                        visual_boxes.append((float(r.y0), float(r.y1)))

                real_lines.sort(key=lambda item: (round(item[0], 1), round(item[2], 1)))

                for y0, y1, _x0, txt in real_lines:
                    kind: str | None = None
                    label = ""
                    m_sec = SECTION_RE.match(txt)
                    if m_sec:
                        label = f"PHẦN {m_sec.group(1).upper()}"
                        kind = "section"
                    else:
                        m_q = QUESTION_RE.match(txt)
                        if m_q:
                            label = f"{m_q.group(1).capitalize()} {m_q.group(2)}"
                            kind = "question"
                    if not kind:
                        continue

                    # 1) Tìm đáy `prev_y1` lớn nhất của TẤT CẢ nội dung phía trên `Câu X.` (cả dòng chữ, ảnh nhúng lẫn vector/nét vẽ)
                    # để đảm bảo đường cắt KHÔNG BAO GIỜ cắt ngang đáy hình công thức cấu tạo (vd: nhánh CN, Cl trong Câu 8)
                    prev_candidates = [
                        py1 for py0, py1, _px0, _pt in real_lines if py0 < y0 - 2.0 and py1 <= y0 + 2.5
                    ]
                    prev_candidates.extend(
                        vy1 for vy0, vy1 in visual_boxes if vy0 < y0 - 2.0 and vy1 <= y0 + 2.5
                    )
                    prev_y1 = max(prev_candidates, default=None)

                    # 2) Mở rộng đỉnh dòng `eff_y0` lên trên để gom trọn các dấu chấm gốc tự do `•` / drawing nhỏ
                    # nằm trong khoảng trống GIỮA `prev_y1` và `y0` (tối đa 10 pt phía trên `y0`, không bao giờ vượt qua `prev_y1`)
                    eff_y0 = y0
                    min_allowed_y0 = (prev_y1 + 0.5) if prev_y1 is not None else max(rect.y0, y0 - 10.0)
                    for my0, my1 in small_marks:
                        if my0 >= (min_allowed_y0 - 1.0) and (y0 - 10.0) <= my0 <= (y1 + 1.0) and my1 >= (y0 - 10.0):
                            eff_y0 = min(eff_y0, max(min_allowed_y0, my0 - 1.5))

                    # 3) Cắt tại hàng pixel trắng hoàn toàn nằm ở chính giữa khoảng trống giữa đáy ảnh/chữ câu trước và đỉnh câu mới
                    if prev_y1 is not None:
                        lo_pt = prev_y1 + 0.5
                        hi_pt = max(lo_pt, eff_y0 - 0.5)
                        prefer_pt = (lo_pt + hi_pt) / 2.0
                        cut_row = _find_clean_cut_row(
                            gray_bytes,
                            pw_full,
                            ph_full,
                            crop_x0,
                            crop_x1,
                            round(lo_pt * zoom),
                            round(hi_pt * zoom),
                            round(prefer_pt * zoom),
                        )
                    else:
                        cut_row = max(0, round((eff_y0 - 4.0) * zoom))

                    if anchors_row and cut_row - anchors_row[-1][0] < round(8.0 * zoom):
                        continue
                    anchors_row.append((cut_row, label, kind))

            content_bottom_pt = _page_content_bottom(page, rect.y1 - 8.0, skip_page_footer=(question_gap_px > 0))
            content_bottom_row = max(1, min(ph_full, round(content_bottom_pt * zoom)))
            top_margin_row = max(0, round((rect.y0 + 8.0) * zoom))

            def _crop_to_png(r_top: int, r_bot: int, x_l: int, x_r: int) -> tuple[bytes, int, int]:
                sub = page_img.crop((x_l, r_top, x_r, r_bot))
                buf = io.BytesIO()
                sub.save(buf, format="PNG", optimize=True)
                return buf.getvalue(), sub.width, sub.height

            if len(anchors_row) >= 1:
                first_row = anchors_row[0][0]
                if first_row - top_margin_row > round(20.0 * zoom):
                    top_clip = pymupdf.Rect(rect.x0 + 12, rect.y0 + 8, rect.x1 - 12, first_row / zoom)
                    if page.get_text("text", clip=top_clip).strip():
                        raw_png, rw, rh = _crop_to_png(top_margin_row, first_row, crop_x0, crop_x1)
                        max_raw_w = max(max_raw_w, rw)
                        raw_items.append(
                            {
                                "title": f"Tiêu đề trang {page_idx + 1}" if page_idx == 0 else f"Tiếp trang {page_idx + 1}",
                                "kind": "header" if page_idx == 0 else "continuation",
                                "pageNumber": page_idx + 1,
                                "png": raw_png,
                                "width": rw,
                                "height": rh,
                            }
                        )

                for idx, (r_top, label, kind) in enumerate(anchors_row):
                    r_bot = anchors_row[idx + 1][0] if idx + 1 < len(anchors_row) else content_bottom_row
                    if r_bot - r_top < round(10.0 * zoom):
                        continue
                    raw_png, rw, rh = _crop_to_png(r_top, r_bot, crop_x0, crop_x1)
                    max_raw_w = max(max_raw_w, rw)
                    raw_items.append(
                        {
                            "title": label,
                            "kind": kind,
                            "pageNumber": page_idx + 1,
                            "png": raw_png,
                            "width": rw,
                            "height": rh,
                        }
                    )
            else:
                if question_gap_px <= 0:
                    # Chế độ không thêm khoảng trắng (fit nguyên bản): giữ trọn 100% khung trang gốc
                    # để mọi nét vẽ tay sau này ánh xạ 1:1 chính xác khi lưu đè vào file PDF gốc.
                    raw_png, rw, rh = _crop_to_png(0, ph_full, 0, pw_full)
                else:
                    x_l = max(0, round((rect.x0 + 8.0) * zoom))
                    x_r = max(x_l + 1, min(pw_full, round((rect.x1 - 8.0) * zoom)))
                    raw_png, rw, rh = _crop_to_png(top_margin_row, content_bottom_row, x_l, x_r)
                max_raw_w = max(max_raw_w, rw)
                raw_items.append(
                    {
                        "title": f"Trang PDF {page_idx + 1}",
                        "kind": "page",
                        "pageNumber": page_idx + 1,
                        "png": raw_png,
                        "width": rw,
                        "height": rh,
                    }
                )
    finally:
        doc.close()

    # Xếp nối tiếp theo chiều dọc bằng tọa độ `y` trên Excalidraw (KHÔNG chèn khoảng trắng vào bên trong ảnh PNG)
    q_gap = max(0, int(question_gap_px))
    gp1 = max(0, int(gap_part1_px)) if gap_part1_px is not None else None
    gp2 = max(0, int(gap_part2_px)) if gap_part2_px is not None else None
    gp3 = max(0, int(gap_part3_px)) if gap_part3_px is not None else None
    any_gap = q_gap > 0 or (gp1 or 0) > 0 or (gp2 or 0) > 0 or (gp3 or 0) > 0
    header_gap = 20 if any_gap else 0
    items: list[dict[str, Any]] = []
    cursor_y = 0
    current_section: str | None = None

    for i, entry in enumerate(raw_items):
        if entry["kind"] == "section":
            m_sec = _SECTION_HEADER_RE.search(str(entry.get("title", "")))
            if m_sec:
                current_section = m_sec.group(1).upper()

        if any_gap:
            norm_png, pw, ph = _normalize_png_width(entry["png"], max_raw_w)
        else:
            norm_png, pw, ph = entry["png"], entry["width"], entry["height"]
        disp_w = canvas_width if pw > 0 else pw
        disp_h = max(1, round(ph * (disp_w / pw))) if pw > 0 else ph
        items.append(
            {
                "title": entry["title"],
                "kind": entry["kind"],
                "pageNumber": entry["pageNumber"],
                "dataURL": "data:image/png;base64," + base64.b64encode(norm_png).decode("ascii"),
                "width": pw,
                "height": ph,
                "displayWidth": disp_w,
                "displayHeight": disp_h,
                "y": cursor_y,
            }
        )
        # Nếu khối kế tiếp là phần tiếp nối của chính câu hỏi này ở đầu trang sau -> để liền mạch (0px), không chèn khoảng trắng ở giữa câu
        next_entry = raw_items[i + 1] if i + 1 < len(raw_items) else None
        if next_entry is not None and next_entry.get("kind") == "continuation":
            gap_after = 0
        elif entry["kind"] in ("header", "section"):
            gap_after = header_gap
        else:
            if current_section == "I" and gp1 is not None:
                gap_after = gp1
            elif current_section == "II" and gp2 is not None:
                gap_after = gp2
            elif current_section == "III" and gp3 is not None:
                gap_after = gp3
            else:
                gap_after = q_gap
        cursor_y += disp_h + gap_after

    return items


def export_pngs_to_pdf(
    image_paths: list[str | Path],
    output_path: str | Path,
    page_mode: str = "fit",
) -> dict[str, Any]:
    """
    Ghép danh sách ảnh PNG độ phân giải cao (xuất từ scene Excalidraw) thành 1 file PDF duy nhất bằng PyMuPDF.
    - `page_mode == "fit"`: giữ chiều rộng A4 (595 pt) và chiều cao tỷ lệ thực tế (tối ưu cho trang cuộn dọc).
    - `page_mode == "a4"`: chia ảnh cao thành các trang in A4 chuẩn (595 x 842 pt).
    """
    import pymupdf
    from PIL import Image

    if not image_paths:
        raise ValueError("Không có ảnh trang nào để xuất PDF.")

    A4_W = 595.0
    A4_H = 842.0
    MARGIN = 18.0
    CONTENT_W = A4_W - 2 * MARGIN
    CONTENT_H = A4_H - 2 * MARGIN

    doc = pymupdf.open()
    try:
        for img_path in image_paths:
            p = Path(img_path)
            if not p.exists():
                continue
            with Image.open(p) as im:
                im_rgb = im.convert("RGB")
                w_px, h_px = im_rgb.size
                if w_px <= 0 or h_px <= 0:
                    continue

                if page_mode == "a4":
                    # Tỷ lệ px -> pt theo chiều rộng nội dung A4
                    scale = CONTENT_W / w_px
                    slice_h_px = max(1, int(CONTENT_H / scale))
                    y_px = 0
                    while y_px < h_px:
                        y_end = min(h_px, y_px + slice_h_px)
                        chunk = im_rgb.crop((0, y_px, w_px, y_end))
                        buf = io.BytesIO()
                        chunk.save(buf, format="PNG")
                        chunk_h_pt = (y_end - y_px) * scale
                        page = doc.new_page(width=A4_W, height=A4_H)
                        rect = pymupdf.Rect(MARGIN, MARGIN, MARGIN + CONTENT_W, MARGIN + chunk_h_pt)
                        page.insert_image(rect, stream=buf.getvalue())
                        y_px = y_end
                else:
                    # Giữ chiều rộng A4 (595 pt), chiều cao co giãn theo đúng tỷ lệ thực tế của trang
                    scale = CONTENT_W / w_px
                    page_h = max(A4_H * 0.5, h_px * scale + 2 * MARGIN)
                    page = doc.new_page(width=A4_W, height=page_h)
                    rect = pymupdf.Rect(MARGIN, MARGIN, MARGIN + CONTENT_W, MARGIN + h_px * scale)
                    page.insert_image(rect, filename=str(p))

        if len(doc) == 0:
            raise ValueError("Không thể tạo trang PDF nào từ dữ liệu ảnh.")

        out_path = Path(output_path)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        doc.save(str(out_path), deflate=True)
        return {"ok": True, "outputPath": str(out_path), "pageCount": len(doc)}
    finally:
        doc.close()


def overwrite_pdf_with_overlays(
    source_pdf_path: str | Path,
    overlays: list[dict[str, Any]],
) -> dict[str, Any]:
    """
    Gộp các lớp ảnh PNG trong suốt chứa nét vẽ tay / ghi chú / dụng cụ lên đúng tọa độ từng trang
    của file PDF gốc (giữ nguyên kích thước trang gốc, không thêm lề trắng), lưu an toàn qua file
    tạm `.tmp` rồi ghi đè nguyên tử (`os.replace`) để tránh hỏng file nếu có sự cố.
    """
    import os
    import pymupdf

    src = Path(source_pdf_path)
    if not src.exists():
        raise FileNotFoundError(f"Không tìm thấy file PDF gốc: {src}")

    tmp_path = src.with_name(f".{src.stem}.{os.getpid()}.tmp.pdf")
    doc = pymupdf.open(str(src))
    updated_pages = 0
    try:
        for ov in overlays:
            page_idx = int(ov.get("pageIndex", -1))
            img_path = Path(str(ov.get("imagePath", "")))
            if page_idx < 0 or page_idx >= len(doc) or not img_path.exists():
                continue
            page = doc[page_idx]
            page.insert_image(page.rect, filename=str(img_path), overlay=True)
            updated_pages += 1

        doc.save(str(tmp_path), deflate=True)
    except Exception:
        if tmp_path.exists():
            try:
                tmp_path.unlink()
            except OSError:
                pass
        raise
    finally:
        doc.close()

    try:
        os.replace(str(tmp_path), str(src))
    except PermissionError as exc:
        if tmp_path.exists():
            try:
                tmp_path.unlink()
            except OSError:
                pass
        raise PermissionError(
            f"Không thể ghi đè file PDF gốc vì file đang được mở bởi phần mềm khác (Foxit, Adobe Reader, trình duyệt...). Hãy đóng file '{src.name}' rồi thử lại."
        ) from exc
    except OSError as exc:
        if tmp_path.exists():
            try:
                tmp_path.unlink()
            except OSError:
                pass
        raise OSError(
            f"Không thể ghi đè file PDF gốc '{src.name}' (có thể file đang bị khóa hoặc chỉ đọc): {exc}"
        ) from exc

    return {"ok": True, "outputPath": str(src), "updatedPages": updated_pages}


def export_pdf_full_resolution(
    source_pdf_path: str | Path,
    overlays: list[dict[str, Any]],
    output_path: str | Path,
) -> dict[str, Any]:
    """
    Xuất ra file PDF MỚI ở độ phân giải gốc (Full Resolution):
    Giữ nguyên 100% lớp vector/text sắc nét và kích thước trang A4 gốc của file PDF nguồn,
    chỉ ghép thêm lớp ảnh PNG trong suốt độ phân giải cao (3x) chứa nét vẽ/ghi chú lên đúng từng trang.
    """
    import pymupdf

    src = Path(source_pdf_path)
    if not src.exists():
        raise FileNotFoundError(f"Không tìm thấy file PDF gốc: {src}")

    out = Path(output_path)
    out.parent.mkdir(parents=True, exist_ok=True)

    doc = pymupdf.open(str(src))
    try:
        for ov in overlays:
            page_idx = int(ov.get("pageIndex", -1))
            img_path = Path(str(ov.get("imagePath", "")))
            if page_idx < 0 or page_idx >= len(doc) or not img_path.exists():
                continue
            page = doc[page_idx]
            page.insert_image(page.rect, filename=str(img_path), overlay=True)

        doc.save(str(out), deflate=True)
        return {"ok": True, "outputPath": str(out), "pageCount": len(doc)}
    finally:
        doc.close()


def extract_answers_local(pdf_path: str | Path) -> dict[str, Any]:
    """
    Bóc tách nhanh bảng đáp án từ lớp text của PDF bằng regex (không tốn API call).
    BẮT BUỘC phải có tiêu đề bảng đáp án (`ĐÁP ÁN` / `HƯỚNG DẪN CHẤM` / `ANSWER KEY`) để tránh nhận nhầm
    số kết quả cuối phương án A/B/C đứng liền trước chữ `B.`, `C.`, `D.` trong đề thi.
    """
    import pymupdf

    doc = pymupdf.open(str(pdf_path))
    full_text = "\n".join(page.get_text("text") for page in doc)
    doc.close()

    # Chỉ quét phần sau tiêu đề bảng đáp án; nếu đề không có bảng đáp án thì trả về rỗng ngay
    marker = ANSWER_HEADER_RE.search(full_text)
    if not marker:
        return {"mcq": [], "true_false": [], "short_answer": []}
    region = full_text[marker.start() :]

    mcq_map: dict[int, str] = {}
    for m in MCQ_ANS_RE.finditer(region):
        num = int(m.group(1))
        if 1 <= num <= 120 and num not in mcq_map:
            mcq_map[num] = m.group(2).upper()
    mcq = [{"question": f"Câu {num}", "answer": mcq_map[num]} for num in sorted(mcq_map)]

    tf_map: dict[int, dict[str, str]] = {}
    for m in TF_ANS_RE.finditer(region):
        num = int(m.group(1))
        if 1 <= num <= 120 and num not in tf_map:
            tf_map[num] = {
                "question": f"Câu {num}",
                "a": "Đ" if m.group(2).upper() in ("Đ", "D") else "S",
                "b": "Đ" if m.group(3).upper() in ("Đ", "D") else "S",
                "c": "Đ" if m.group(4).upper() in ("Đ", "D") else "S",
                "d": "Đ" if m.group(5).upper() in ("Đ", "D") else "S",
            }
    true_false = [tf_map[num] for num in sorted(tf_map)]

    return {"mcq": mcq, "true_false": true_false, "short_answer": []}


_SECTION_HEADER_RE = re.compile(r"\bPHẦN\s+(III|II|I)\b", re.IGNORECASE)
_QUESTION_NUM_RE = re.compile(r"(\d+)")


def _detect_last_section(text: str) -> str | None:
    """Tìm tiêu đề PHẦN (I / II / III) cuối cùng xuất hiện trên 1 trang để truyền ngữ cảnh cho đợt sau."""
    matches = list(_SECTION_HEADER_RE.finditer(text or ""))
    if not matches:
        return None
    return matches[-1].group(1).upper()


def _question_sort_key(label: str) -> tuple[int, str]:
    m = _QUESTION_NUM_RE.search(label or "")
    return (int(m.group(1)) if m else 10**9, label or "")


def _norm_question_key(label: str) -> str:
    m = _QUESTION_NUM_RE.search(label or "")
    return f"Câu {int(m.group(1))}" if m else (label or "").strip()


def merge_answer_batches(batches: list[dict[str, Any]]) -> dict[str, Any]:
    """Gộp kết quả đáp án từ nhiều đợt trang: khử trùng lặp, sắp tăng dần và ghép các ý Đúng/Sai bị cắt qua ranh giới trang."""
    mcq_map: dict[str, str] = {}
    tf_map: dict[str, dict[str, str]] = {}
    sa_map: dict[str, str] = {}

    for batch in batches:
        for item in batch.get("mcq") or []:
            if not isinstance(item, dict):
                continue
            q = _norm_question_key(str(item.get("question", "")))
            ans = str(item.get("answer", "")).strip().upper()
            if q and ans and q not in mcq_map:
                mcq_map[q] = ans

        for item in batch.get("true_false") or []:
            if not isinstance(item, dict):
                continue
            q = _norm_question_key(str(item.get("question", "")))
            if not q:
                continue
            entry = tf_map.setdefault(q, {"question": q})
            for k, v in item.items():
                kl = str(k).strip().lower()
                if len(kl) == 1 and "a" <= kl <= "z":
                    val = str(v or "").strip().upper()
                    if val in ("Đ", "D", "TRUE", "T"):
                        entry[kl] = "Đ"
                    elif val in ("S", "FALSE", "F"):
                        entry[kl] = "S"
                    elif val and kl not in entry:
                        entry[kl] = val

        for item in batch.get("short_answer") or []:
            if not isinstance(item, dict):
                continue
            q = _norm_question_key(str(item.get("question", "")))
            ans = str(item.get("answer", "")).strip()
            if q and ans and q not in sa_map:
                sa_map[q] = ans

    mcq = [{"question": q, "answer": mcq_map[q]} for q in sorted(mcq_map, key=_question_sort_key)]
    true_false: list[dict[str, str]] = []
    for q in sorted(tf_map, key=_question_sort_key):
        raw_entry = tf_map[q]
        ordered: dict[str, str] = {"question": q}
        for k in sorted(k for k in raw_entry if k != "question"):
            ordered[k] = raw_entry[k]
        if len(ordered) > 1:
            true_false.append(ordered)
    short_answer = [{"question": q, "answer": sa_map[q]} for q in sorted(sa_map, key=_question_sort_key)]
    return {"mcq": mcq, "true_false": true_false, "short_answer": short_answer}


_W_NS = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
_M_NS = "{http://schemas.openxmlformats.org/officeDocument/2006/math}"
_A_NS = "{http://schemas.openxmlformats.org/drawingml/2006/main}"
_R_NS = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"
_V_NS = "{urn:schemas-microsoft-com:vml}"


def _omml_to_text(node: Any) -> str:
    """Chuyển cây XML OMML (m:oMath) trong file Word sang chuỗi công thức đọc được cho Gemini."""
    tag = node.tag
    if tag == f"{_M_NS}t":
        return node.text or ""
    if tag == f"{_M_NS}f":
        num = node.find(f"{_M_NS}num")
        den = node.find(f"{_M_NS}den")
        return f"({_omml_to_text(num) if num is not None else ''})/({_omml_to_text(den) if den is not None else ''})"
    if tag == f"{_M_NS}sSup":
        e = node.find(f"{_M_NS}e")
        sup = node.find(f"{_M_NS}sup")
        return f"{_omml_to_text(e) if e is not None else ''}^({_omml_to_text(sup) if sup is not None else ''})"
    if tag == f"{_M_NS}sSub":
        e = node.find(f"{_M_NS}e")
        sub = node.find(f"{_M_NS}sub")
        return f"{_omml_to_text(e) if e is not None else ''}_({_omml_to_text(sub) if sub is not None else ''})"
    if tag == f"{_M_NS}sSubSup":
        e = node.find(f"{_M_NS}e")
        sub = node.find(f"{_M_NS}sub")
        sup = node.find(f"{_M_NS}sup")
        return (
            f"{_omml_to_text(e) if e is not None else ''}"
            f"_({_omml_to_text(sub) if sub is not None else ''})"
            f"^({_omml_to_text(sup) if sup is not None else ''})"
        )
    if tag == f"{_M_NS}rad":
        e = node.find(f"{_M_NS}e")
        deg = node.find(f"{_M_NS}deg")
        deg_txt = _omml_to_text(deg).strip() if deg is not None else ""
        e_txt = _omml_to_text(e) if e is not None else ""
        return f"root({deg_txt}, {e_txt})" if deg_txt else f"sqrt({e_txt})"
    return "".join(_omml_to_text(child) for child in node)


def _extract_docx_content_for_gemini(docx_path: Path) -> tuple[str, list[tuple[bytes, str]]]:
    """
    Trích xuất toàn bộ nội dung đề thi từ file Word (.docx) theo đúng thứ tự đọc:
    - Văn bản từng đoạn (giữ nguyên ký hiệu chỉ số trên/dưới, xuống dòng)
    - Công thức toán/hóa học OMML (m:oMath)
    - Bảng biểu (bảng số liệu, bảng Đúng/Sai, bảng đáp án)
    - Hình ảnh nhúng (PNG/JPEG/WEBP/GIF) gắn nhãn [Hình 1], [Hình 2]... đúng vị trí
    """
    from docx import Document

    doc = Document(str(docx_path))
    rels = doc.part.rels
    lines: list[str] = []
    images: list[tuple[bytes, str]] = []
    seen_rids: dict[str, int] = {}

    supported_mimes = {
        "image/png": "image/png",
        "image/jpeg": "image/jpeg",
        "image/jpg": "image/jpeg",
        "image/webp": "image/webp",
        "image/gif": "image/gif",
    }

    def _register_image(rid: str) -> str:
        if not rid or rid not in rels:
            return ""
        if rid in seen_rids:
            return f" [Hình {seen_rids[rid]}] "
        try:
            part = rels[rid].target_part
            ctype = (getattr(part, "content_type", "") or "").lower()
            mime = supported_mimes.get(ctype)
            if not mime:
                return ""
            blob = part.blob
            if not blob or len(blob) < 400:
                return ""
            if len(images) >= 24:
                return ""
            images.append((blob, mime))
            idx = len(images)
            seen_rids[rid] = idx
            return f" [Hình {idx}] "
        except Exception:
            return ""

    def _paragraph_to_text(p_el: Any) -> str:
        chunks: list[str] = []
        for child in p_el:
            ctag = child.tag
            if ctag == f"{_W_NS}r":
                # Kiểm tra chỉ số trên/dưới (superscript/subscript)
                rpr = child.find(f"{_W_NS}rPr")
                valign = None
                if rpr is not None:
                    va = rpr.find(f"{_W_NS}vertAlign")
                    if va is not None:
                        valign = va.get(f"{_W_NS}val")
                run_parts: list[str] = []
                for sub in child:
                    stag = sub.tag
                    if stag == f"{_W_NS}t":
                        run_parts.append(sub.text or "")
                    elif stag == f"{_W_NS}tab":
                        run_parts.append("\t")
                    elif stag in (f"{_W_NS}br", f"{_W_NS}cr"):
                        run_parts.append("\n")
                    elif stag == f"{_W_NS}drawing":
                        for blip in sub.iter(f"{_A_NS}blip"):
                            rid = blip.get(f"{_R_NS}embed")
                            if rid:
                                run_parts.append(_register_image(rid))
                    elif stag == f"{_W_NS}pict":
                        for im in sub.iter(f"{_V_NS}imagedata"):
                            rid = im.get(f"{_R_NS}id")
                            if rid:
                                run_parts.append(_register_image(rid))
                txt = "".join(run_parts)
                if txt:
                    if valign == "superscript":
                        chunks.append(f"^{txt}")
                    elif valign == "subscript":
                        chunks.append(f"_{txt}")
                    else:
                        chunks.append(txt)
            elif ctag in (f"{_M_NS}oMath", f"{_M_NS}oMathPara"):
                mtxt = _omml_to_text(child).strip()
                if mtxt:
                    chunks.append(f" {mtxt} ")
            elif ctag == f"{_W_NS}hyperlink":
                chunks.append(_paragraph_to_text(child))
        return "".join(chunks).strip()

    body = doc.element.body
    for child in body:
        tag = child.tag
        if tag == f"{_W_NS}p":
            txt = _paragraph_to_text(child)
            if txt:
                lines.append(txt)
        elif tag == f"{_W_NS}tbl":
            lines.append("[BẢNG]")
            for tr in child.findall(f"{_W_NS}tr"):
                row_cells: list[str] = []
                for tc in tr.findall(f"{_W_NS}tc"):
                    cell_lines = [
                        t for t in (_paragraph_to_text(p) for p in tc.findall(f"{_W_NS}p")) if t
                    ]
                    row_cells.append(" / ".join(cell_lines))
                if any(row_cells):
                    lines.append(" | ".join(row_cells))
            lines.append("[/BẢNG]")

    return "\n".join(lines), images


def solve_exam_answers_with_gemini(
    input_path: str | Path,
    cfg: BackendConfig,
    on_progress: Any | None = None,
) -> dict[str, Any]:
    """
    Dùng Gemini Vision API (thinking_level='medium') tự giải toàn bộ đề thi (PDF / Word .docx / Ảnh)
    bằng cách tự động chia đợt 7 trang/lần đối với PDF, giữ ngữ cảnh PHẦN I/II/III, báo tiến trình trực tiếp
    và gộp sạch toàn bộ đáp án Phần I / II / III.
    """
    if not cfg.api_key:
        raise ValueError("Chưa cấu hình GEMINI_API_KEY trong Cài đặt (⚙) để dùng Gemini AI giải đề.")

    import sys
    import pymupdf
    from google import genai
    from google.genai import types

    client = genai.Client(api_key=cfg.api_key)
    path = Path(input_path)
    ext = path.suffix.lower()

    if ext == ".docx":
        if on_progress:
            on_progress(1, 2, "Đang đọc nội dung & hình ảnh file Word (.docx)...")
        docx_text, docx_images = _extract_docx_content_for_gemini(path)
        if not docx_text.strip() and not docx_images:
            return {"mcq": [], "true_false": [], "short_answer": [], "failedBatches": []}
        if on_progress:
            on_progress(2, 2, f"Gemini AI đang giải đề Word ({len(docx_images)} hình ảnh nhúng)...")
        parts: list[Any] = [
            SOLVE_EXAM_ANSWERS_PROMPT
            + "\n\nDưới đây là toàn bộ nội dung đề thi được trích xuất từ file Word (.docx). "
            "Các ký hiệu [Hình 1], [Hình 2]... tương ứng theo đúng thứ tự các ảnh đính kèm bên dưới:\n\n"
            + docx_text
        ]
        for img_bytes, mime in docx_images:
            parts.append(types.Part.from_bytes(data=img_bytes, mime_type=mime))
        resp = call_gemini_with_retry(
            client,
            cfg,
            contents=parts,
            gen_config=types.GenerateContentConfig(response_mime_type="application/json", temperature=0.0),
            thinking_level="medium",
        )
        data = safe_parse_llm_json((resp.text or "{}").strip())
        merged = merge_answer_batches([data])
        merged["failedBatches"] = []
        return merged

    if ext != ".pdf":
        if on_progress:
            on_progress(1, 1, "Đang giải ảnh đề thi...")
        mime = "image/png" if ext == ".png" else ("image/webp" if ext == ".webp" else "image/jpeg")
        resp = call_gemini_with_retry(
            client,
            cfg,
            contents=[SOLVE_EXAM_ANSWERS_PROMPT, types.Part.from_bytes(data=path.read_bytes(), mime_type=mime)],
            gen_config=types.GenerateContentConfig(response_mime_type="application/json", temperature=0.0),
            thinking_level="medium",
        )
        data = safe_parse_llm_json((resp.text or "{}").strip())
        merged = merge_answer_batches([data])
        merged["failedBatches"] = []
        return merged

    BATCH_SIZE = 7
    doc = pymupdf.open(str(path))
    try:
        total_pages = len(doc)
        if total_pages == 0:
            return {"mcq": [], "true_false": [], "short_answer": [], "failedBatches": []}

        # Chia thành các đợt (nếu <= 8 trang thì gửi gọn trong 1 đợt duy nhất)
        if total_pages <= 8:
            ranges = [(0, total_pages - 1)]
        else:
            ranges = [
                (start, min(start + BATCH_SIZE - 1, total_pages - 1))
                for start in range(0, total_pages, BATCH_SIZE)
            ]

        total_batches = len(ranges)
        mat = pymupdf.Matrix(150 / 72.0, 150 / 72.0)
        section_names = {
            "I": "PHẦN I (Trắc nghiệm nhiều phương án lựa chọn -> mảng `mcq`)",
            "II": "PHẦN II (Trắc nghiệm Đúng – Sai -> mảng `true_false`)",
            "III": "PHẦN III (Trắc nghiệm trả lời ngắn -> mảng `short_answer`)",
        }

        active_section: str | None = None
        batch_results: list[dict[str, Any]] = []
        failed_batches: list[str] = []

        for b_idx, (start_idx, end_idx) in enumerate(ranges, start=1):
            label = f"Đang giải trang {start_idx + 1}–{end_idx + 1} / {total_pages} (đợt {b_idx}/{total_batches})..."
            if on_progress:
                on_progress(b_idx, total_batches, label)

            prompt_text = SOLVE_EXAM_ANSWERS_PROMPT
            if total_batches > 1:
                sec_hint = (
                    f"Đầu trang {start_idx + 1} đang tiếp nối {section_names[active_section]} "
                    f"cho đến khi gặp tiêu đề PHẦN mới."
                    if active_section in section_names
                    else "Phân loại câu hỏi theo đúng tiêu đề PHẦN I / II / III trên trang."
                )
                prompt_text += (
                    f"\n\n[Ngữ cảnh đợt {b_idx}/{total_batches}: Trang {start_idx + 1} đến {end_idx + 1} / {total_pages}. "
                    f"{sec_hint}]"
                )

            parts: list[Any] = [prompt_text]
            for p_idx in range(start_idx, end_idx + 1):
                page = doc[p_idx]
                detected = _detect_last_section(page.get_text("text"))
                if detected:
                    active_section = detected
                png = page.get_pixmap(matrix=mat, alpha=False).tobytes("png")
                parts.append(types.Part.from_bytes(data=png, mime_type="image/png"))

            try:
                resp = call_gemini_with_retry(
                    client,
                    cfg,
                    contents=parts,
                    gen_config=types.GenerateContentConfig(response_mime_type="application/json", temperature=0.0),
                    thinking_level="medium",
                )
                raw = (resp.text or "{}").strip()
                batch_results.append(safe_parse_llm_json(raw))
            except Exception as exc:
                err_msg = f"Trang {start_idx + 1}–{end_idx + 1}: {exc}"
                failed_batches.append(err_msg)
                print(f"[SolveAnswers] Lỗi đợt {b_idx}/{total_batches} ({err_msg})", file=sys.stderr, flush=True)
    finally:
        doc.close()

    if not batch_results and failed_batches:
        raise RuntimeError(f"Không thể giải đề do lỗi kết nối Gemini: {failed_batches[0]}")

    merged = merge_answer_batches(batch_results)
    merged["failedBatches"] = failed_batches
    return merged


def extract_answers_with_gemini(input_path: str | Path, cfg: BackendConfig) -> dict[str, Any]:
    """Dùng Gemini Vision API trích xuất JSON đáp án từ PDF/ảnh (trắc nghiệm, Đúng/Sai, trả lời ngắn)."""
    if not cfg.api_key:
        raise ValueError("Chưa cấu hình GEMINI_API_KEY trong Cài đặt.")

    import pymupdf
    from google import genai
    from google.genai import types

    client = genai.Client(api_key=cfg.api_key)
    path = Path(input_path)
    parts: list[Any] = [ANSWER_EXTRACT_PROMPT]

    ext = path.suffix.lower()
    if ext == ".pdf":
        doc = pymupdf.open(str(path))
        try:
            # Ưu tiên các trang cuối nếu đề dài (> 4 trang) vì bảng đáp án thường ở cuối
            indices = list(range(len(doc)))
            if len(indices) > 6:
                indices = indices[-4:]
            mat = pymupdf.Matrix(150 / 72.0, 150 / 72.0)
            for idx in indices:
                png = doc[idx].get_pixmap(matrix=mat, alpha=False).tobytes("png")
                parts.append(types.Part.from_bytes(data=png, mime_type="image/png"))
        finally:
            doc.close()
    elif ext == ".docx":
        docx_text, docx_images = _extract_docx_content_for_gemini(path)
        parts.append(
            "Nội dung file Word (.docx) cần trích xuất bảng đáp án (nếu có):\n\n" + docx_text
        )
        for img_bytes, mime in docx_images:
            parts.append(types.Part.from_bytes(data=img_bytes, mime_type=mime))
    else:
        mime = "image/png" if ext == ".png" else ("image/webp" if ext == ".webp" else "image/jpeg")
        parts.append(types.Part.from_bytes(data=path.read_bytes(), mime_type=mime))

    resp = call_gemini_with_retry(
        client,
        cfg,
        contents=parts,
        gen_config=types.GenerateContentConfig(response_mime_type="application/json", temperature=0.0),
    )
    raw = (resp.text or "{}").strip()
    data = safe_parse_llm_json(raw)
    return {
        "mcq": data.get("mcq") or [],
        "true_false": data.get("true_false") or [],
        "short_answer": data.get("short_answer") or [],
    }

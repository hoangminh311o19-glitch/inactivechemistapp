"""Tách trang / từng câu hỏi từ PDF bằng PyMuPDF (pymupdf) kèm giãn khoảng trắng cho Teach Mode và bóc tách đáp án."""
from __future__ import annotations

import base64
import io
import json
import re
from pathlib import Path
from typing import Any

from config import BackendConfig, call_gemini_with_retry, safe_parse_llm_json
from ocr_prompts import ANSWER_EXTRACT_PROMPT

QUESTION_RE = re.compile(r"^\s*(Câu|Bài)\s+(\d+)\s*[\.:]", re.IGNORECASE)
SECTION_RE = re.compile(r"^\s*PHẦN\s+(I{1,3}|IV|V|\d+)\b", re.IGNORECASE)
MCQ_ANS_RE = re.compile(r"(?:Câu\s*)?(\d+)\s*[\.\-:]\s*([A-D])\b")
TF_ANS_RE = re.compile(
    r"(?:Câu\s*)?(\d+)\s*[\.\-:]?\s*a\s*[\)\.\-:]?\s*([ĐDS])\s*[,;\s]+b\s*[\)\.\-:]?\s*([ĐDS])\s*[,;\s]+c\s*[\)\.\-:]?\s*([ĐDS])\s*[,;\s]+d\s*[\)\.\-:]?\s*([ĐDS])",
    re.IGNORECASE,
)


def _pad_png_bottom(png_bytes: bytes, extra_height_px: int, target_width: int | None = None) -> tuple[bytes, int, int]:
    """Thêm khoảng trắng nền trắng tinh phía dưới khối câu hỏi và đồng bộ độ rộng để xếp dọc mượt trên 1 trang canvas."""
    from PIL import Image

    img = Image.open(io.BytesIO(png_bytes)).convert("RGB")
    w, h = img.size
    out_w = max(w, target_width) if target_width else w
    out_h = h + max(0, extra_height_px)
    if out_w == w and out_h == h:
        return png_bytes, w, h
    canvas = Image.new("RGB", (out_w, out_h), (255, 255, 255))
    canvas.paste(img, (0, 0))
    out = io.BytesIO()
    canvas.save(out, format="PNG", optimize=True)
    return out.getvalue(), out_w, out_h


def split_pdf_to_board_pages(
    pdf_path: str | Path,
    dpi: int = 180,
    question_gap_px: int = 220,
    split_by_question: bool = True,
    canvas_width: int = 860,
) -> list[dict[str, Any]]:
    """
    Quét toàn bộ các trang PDF bằng PyMuPDF, cắt từng khối câu hỏi (`Câu 1.`, `Câu 2.`..., `PHẦN I/II/III`)
    kèm khoảng trắng nền trắng ở phía dưới mỗi câu (`question_gap_px`) để giáo viên viết lời giải tay,
    và trả về danh sách khối nối tiếp theo chiều dọc kèm tọa độ `y` để hiển thị trên 1 trang Excalidraw duy nhất.
    """
    import pymupdf

    doc = pymupdf.open(str(pdf_path))
    zoom = dpi / 72.0
    mat = pymupdf.Matrix(zoom, zoom)
    raw_items: list[dict[str, Any]] = []
    max_raw_w = 0

    try:
        for page_idx in range(len(doc)):
            page = doc[page_idx]
            rect = page.rect
            anchors: list[tuple[float, str, str]] = []

            if split_by_question:
                # Quét ở cấp từng dòng (`lines`) trong `get_text("dict")` để không bỏ sót khi PyMuPDF gộp nhiều câu vào cùng 1 block
                text_dict = page.get_text("dict")
                lines: list[tuple[float, float, str]] = []
                for blk in text_dict.get("blocks", []):
                    if blk.get("type", 0) != 0:
                        continue
                    for ln in blk.get("lines", []):
                        ln_text = "".join(sp.get("text", "") for sp in ln.get("spans", [])).strip()
                        if not ln_text:
                            continue
                        x0, y0 = ln["bbox"][0], ln["bbox"][1]
                        lines.append((y0, x0, ln_text))
                lines.sort(key=lambda item: (round(item[0], 1), round(item[1], 1)))

                for y0, _x0, txt in lines:
                    m_sec = SECTION_RE.match(txt)
                    if m_sec:
                        label = f"PHẦN {m_sec.group(1).upper()}"
                        anchors.append((max(rect.y0, y0 - 6), label, "section"))
                        continue
                    m_q = QUESTION_RE.match(txt)
                    if m_q:
                        label = f"{m_q.group(1).capitalize()} {m_q.group(2)}"
                        anchors.append((max(rect.y0, y0 - 6), label, "question"))

            if len(anchors) >= 1:
                # Giữ lại phần đầu trang (ví dụ tiêu đề đề thi / phần đuôi câu từ trang trước) nếu có nội dung phía trên anchor đầu tiên
                first_y = anchors[0][0]
                if first_y - rect.y0 > 36:
                    top_clip = pymupdf.Rect(rect.x0 + 14, rect.y0 + 10, rect.x1 - 14, first_y - 2)
                    top_text = page.get_text("text", clip=top_clip).strip()
                    if top_text:
                        pix = page.get_pixmap(matrix=mat, clip=top_clip, alpha=False)
                        raw_png = pix.tobytes("png")
                        max_raw_w = max(max_raw_w, pix.width)
                        # Nếu là phần tiếp nối từ trang trước (page_idx > 0), chừa khoảng trắng viết lời giải; nếu là header trang 1, chừa gọn
                        pad_px = question_gap_px if page_idx > 0 else 48
                        raw_items.append(
                            {
                                "title": f"Tiêu đề trang {page_idx + 1}" if page_idx == 0 else f"Tiếp trang {page_idx + 1}",
                                "kind": "header" if page_idx == 0 else "question",
                                "pageNumber": page_idx + 1,
                                "png": raw_png,
                                "padPx": pad_px,
                            }
                        )

                for idx, (y_top, label, kind) in enumerate(anchors):
                    y_bot = anchors[idx + 1][0] - 3 if idx + 1 < len(anchors) else rect.y1 - 14
                    if y_bot - y_top < 18:
                        continue
                    clip = pymupdf.Rect(rect.x0 + 14, y_top, rect.x1 - 14, y_bot)
                    pix = page.get_pixmap(matrix=mat, clip=clip, alpha=False)
                    raw_png = pix.tobytes("png")
                    max_raw_w = max(max_raw_w, pix.width)
                    # Tiêu đề PHẦN chỉ cần khoảng cách nhỏ; mỗi Câu hỏi được chừa khoảng trắng rộng để viết lời giải
                    pad_px = 36 if kind == "section" else max(160, int(question_gap_px))
                    raw_items.append(
                        {
                            "title": label,
                            "kind": kind,
                            "pageNumber": page_idx + 1,
                            "png": raw_png,
                            "padPx": pad_px,
                        }
                    )
            else:
                # PDF scan hoặc trang không có nhãn Câu -> xuất nguyên trang với khoảng trắng giảng bài
                pix = page.get_pixmap(matrix=mat, alpha=False)
                raw_png = pix.tobytes("png")
                max_raw_w = max(max_raw_w, pix.width)
                pad_px = max(180, int(question_gap_px))
                raw_items.append(
                    {
                        "title": f"Trang PDF {page_idx + 1}",
                        "kind": "page",
                        "pageNumber": page_idx + 1,
                        "png": raw_png,
                        "padPx": pad_px,
                    }
                )
    finally:
        doc.close()

    # Đồng bộ độ rộng + tính sẵn tọa độ `y` tăng dần theo chiều dọc trên 1 trang Excalidraw duy nhất
    items: list[dict[str, Any]] = []
    cursor_y = 0
    for entry in raw_items:
        padded_png, pw, ph = _pad_png_bottom(entry["png"], entry["padPx"], target_width=max_raw_w)
        scale = canvas_width / pw if pw > 0 else 1.0
        disp_w = canvas_width if pw > 0 else pw
        disp_h = max(1, round(ph * scale))
        items.append(
            {
                "title": entry["title"],
                "kind": entry["kind"],
                "pageNumber": entry["pageNumber"],
                "dataURL": "data:image/png;base64," + base64.b64encode(padded_png).decode("ascii"),
                "width": pw,
                "height": ph,
                "displayWidth": disp_w,
                "displayHeight": disp_h,
                "y": cursor_y,
            }
        )
        cursor_y += disp_h

    return items


def extract_answers_local(pdf_path: str | Path) -> dict[str, Any]:
    """Bóc tách nhanh bảng đáp án từ lớp text của PDF bằng regex (không tốn API call)."""
    import pymupdf

    doc = pymupdf.open(str(pdf_path))
    full_text = "\n".join(page.get_text("text") for page in doc)
    doc.close()

    # Tìm vùng bắt đầu bảng đáp án nếu có
    marker = re.search(r"(ĐÁP ÁN|BẢNG ĐÁP ÁN|HƯỚNG DẪN CHẤM)", full_text, re.IGNORECASE)
    region = full_text[marker.start() :] if marker else full_text

    mcq: list[dict[str, str]] = []
    seen_mcq: set[str] = set()
    for m in MCQ_ANS_RE.finditer(region):
        q = f"Câu {m.group(1)}"
        if q not in seen_mcq:
            seen_mcq.add(q)
            mcq.append({"question": q, "answer": m.group(2).upper()})

    true_false: list[dict[str, str]] = []
    seen_tf: set[str] = set()
    for m in TF_ANS_RE.finditer(region):
        q = f"Câu {m.group(1)}"
        if q not in seen_tf:
            seen_tf.add(q)
            true_false.append(
                {
                    "question": q,
                    "a": "Đ" if m.group(2).upper() in ("Đ", "D") else "S",
                    "b": "Đ" if m.group(3).upper() in ("Đ", "D") else "S",
                    "c": "Đ" if m.group(4).upper() in ("Đ", "D") else "S",
                    "d": "Đ" if m.group(5).upper() in ("Đ", "D") else "S",
                }
            )

    return {"mcq": mcq, "true_false": true_false, "short_answer": []}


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

    if path.suffix.lower() == ".pdf":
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
    else:
        mime = "image/png" if path.suffix.lower() == ".png" else "image/jpeg"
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

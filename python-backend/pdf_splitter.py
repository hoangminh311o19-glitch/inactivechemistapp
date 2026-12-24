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
MCQ_ANS_RE = re.compile(r"(?:Câu\s*)?(\d+)\s*[\.\-:]\s*([A-D])\b")
TF_ANS_RE = re.compile(
    r"(?:Câu\s*)?(\d+)\s*[\.\-:]?\s*a\s*[\)\.\-:]?\s*([ĐDS])\s*[,;\s]+b\s*[\)\.\-:]?\s*([ĐDS])\s*[,;\s]+c\s*[\)\.\-:]?\s*([ĐDS])\s*[,;\s]+d\s*[\)\.\-:]?\s*([ĐDS])",
    re.IGNORECASE,
)


def _pad_png_bottom(png_bytes: bytes, extra_height_px: int) -> tuple[bytes, int, int]:
    """Thêm khoảng trắng phía dưới ảnh câu hỏi để giáo viên có không gian viết tay trong Teach Mode."""
    from PIL import Image

    img = Image.open(io.BytesIO(png_bytes)).convert("RGB")
    w, h = img.size
    if extra_height_px <= 0:
        return png_bytes, w, h
    canvas = Image.new("RGB", (w, h + extra_height_px), (255, 255, 255))
    canvas.paste(img, (0, 0))
    out = io.BytesIO()
    canvas.save(out, format="PNG", optimize=True)
    return out.getvalue(), w, h + extra_height_px


def split_pdf_to_board_pages(
    pdf_path: str | Path,
    dpi: int = 180,
    whitespace_ratio: float = 0.45,
    split_by_question: bool = True,
) -> list[dict[str, Any]]:
    """
    Cắt PDF thành từng câu hỏi (`Câu 1.`, `Câu 2.`...) hoặc từng trang nếu PDF không có lớp text,
    trả về danh sách ảnh PNG base64 (`dataURL`, `width`, `height`, `title`) sẵn sàng nạp lên Excalidraw.
    """
    import pymupdf

    doc = pymupdf.open(str(pdf_path))
    zoom = dpi / 72.0
    mat = pymupdf.Matrix(zoom, zoom)
    items: list[dict[str, Any]] = []

    try:
        for page_idx in range(len(doc)):
            page = doc[page_idx]
            rect = page.rect
            anchors: list[tuple[float, str]] = []

            if split_by_question:
                blocks = page.get_text("blocks")
                blocks.sort(key=lambda b: (round(b[1], 1), round(b[0], 1)))
                for b in blocks:
                    txt = (b[4] or "").strip()
                    m = QUESTION_RE.match(txt)
                    if m:
                        label = f"{m.group(1).capitalize()} {m.group(2)}"
                        anchors.append((max(rect.y0, b[1] - 6), label))

            if len(anchors) >= 1:
                for idx, (y_top, label) in enumerate(anchors):
                    y_bot = anchors[idx + 1][0] - 4 if idx + 1 < len(anchors) else rect.y1 - 18
                    if y_bot - y_top < 24:
                        continue
                    clip = pymupdf.Rect(rect.x0 + 18, y_top, rect.x1 - 18, y_bot)
                    pix = page.get_pixmap(matrix=mat, clip=clip, alpha=False)
                    raw_png = pix.tobytes("png")
                    pad_px = max(140, int(pix.height * whitespace_ratio))
                    padded_png, pw, ph = _pad_png_bottom(raw_png, pad_px)
                    items.append(
                        {
                            "title": label,
                            "pageNumber": page_idx + 1,
                            "dataURL": "data:image/png;base64," + base64.b64encode(padded_png).decode("ascii"),
                            "width": pw,
                            "height": ph,
                        }
                    )
            else:
                # PDF scan hoặc trang không có nhãn Câu -> xuất nguyên trang với khoảng trắng giảng bài
                pix = page.get_pixmap(matrix=mat, alpha=False)
                raw_png = pix.tobytes("png")
                pad_px = int(pix.height * 0.2)
                padded_png, pw, ph = _pad_png_bottom(raw_png, pad_px)
                items.append(
                    {
                        "title": f"Trang PDF {page_idx + 1}",
                        "pageNumber": page_idx + 1,
                        "dataURL": "data:image/png;base64," + base64.b64encode(padded_png).decode("ascii"),
                        "width": pw,
                        "height": ph,
                    }
                )
    finally:
        doc.close()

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

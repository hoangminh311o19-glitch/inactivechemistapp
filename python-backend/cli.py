"""
CLI cục bộ cho Electron gọi qua `child_process.spawn`:
  - `python cli.py check`
  - `python cli.py split-pdf --input <file.pdf> [--extract-answers] [--use-gemini]`
  - `python cli.py ocr-docx --input <file.pdf|png|jpg> --output <out.docx>`
  - `python cli.py extract-answers --input <file.pdf|png|jpg> [--use-gemini]`
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

from config import BackendConfig, load_config
from ocr_prompts import OCR_SYSTEM_PROMPT


def _emit(payload: dict[str, Any], exit_code: int = 0) -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stdout.write(json.dumps(payload, ensure_ascii=False))
    sys.stdout.flush()
    sys.exit(exit_code)


def cmd_check() -> None:
    status: dict[str, bool] = {}
    for mod, name in [
        ("fitz", "pymupdf"),
        ("docx", "python-docx"),
        ("lxml", "lxml"),
        ("google.genai", "google-genai"),
        ("PIL", "pillow"),
    ]:
        try:
            __import__(mod)
            status[name] = True
        except Exception:
            status[name] = False
    missing = [k for k, v in status.items() if not v]
    _emit({"ok": len(missing) == 0, "python": sys.version.split()[0], "packages": status, "missing": missing})


def cmd_split_pdf(args: argparse.Namespace, cfg: BackendConfig) -> None:
    from pdf_splitter import extract_answers_local, extract_answers_with_gemini, split_pdf_to_board_pages

    pages = split_pdf_to_board_pages(args.input, dpi=cfg.pdf_dpi)
    answers: dict[str, Any] = {"mcq": [], "true_false": [], "short_answer": []}
    if args.extract_answers:
        if args.use_gemini and cfg.api_key:
            answers = extract_answers_with_gemini(args.input, cfg)
        else:
            answers = extract_answers_local(args.input)
    _emit({"ok": True, "pages": pages, "answers": answers})


def cmd_extract_answers(args: argparse.Namespace, cfg: BackendConfig) -> None:
    from pdf_splitter import extract_answers_local, extract_answers_with_gemini

    if args.use_gemini and cfg.api_key:
        answers = extract_answers_with_gemini(args.input, cfg)
    elif Path(args.input).suffix.lower() == ".pdf":
        answers = extract_answers_local(args.input)
    else:
        raise ValueError("Cần GEMINI_API_KEY để bóc tách đáp án từ file ảnh.")
    _emit({"ok": True, "answers": answers})


def _ocr_file_to_blocks(input_path: Path, cfg: BackendConfig) -> tuple[list[dict[str, Any]], list[bytes]]:
    """Chuyển từng trang PDF / ảnh qua Gemini Vision API (300 DPI để crop hình sắc nét)."""
    if not cfg.api_key:
        raise ValueError("Chưa cấu hình GEMINI_API_KEY. Hãy nhập API key trong nút Cài đặt (⚙) ở Sidebar.")

    import fitz
    from google import genai
    from google.genai import types

    page_images: list[bytes] = []
    if input_path.suffix.lower() == ".pdf":
        doc = fitz.open(str(input_path))
        try:
            mat = fitz.Matrix(cfg.figure_dpi / 72.0, cfg.figure_dpi / 72.0)
            for page in doc:
                page_images.append(page.get_pixmap(matrix=mat, alpha=False).tobytes("png"))
        finally:
            doc.close()
    else:
        page_images.append(input_path.read_bytes())

    client = genai.Client(api_key=cfg.api_key)
    all_blocks: list[dict[str, Any]] = []
    mime = "image/png" if input_path.suffix.lower() in (".pdf", ".png") else "image/jpeg"

    for p_idx, img_bytes in enumerate(page_images):
        resp = client.models.generate_content(
            model=cfg.model,
            contents=[
                OCR_SYSTEM_PROMPT,
                types.Part.from_bytes(data=img_bytes, mime_type=mime),
            ],
            config=types.GenerateContentConfig(response_mime_type="application/json", temperature=0.0),
        )
        raw = (resp.text or "{}").strip()
        data = json.loads(raw)
        for blk in data.get("blocks") or []:
            if blk.get("type") == "figure" and "page_index" not in blk:
                blk["page_index"] = p_idx
            all_blocks.append(blk)

    return all_blocks, page_images


def cmd_ocr_docx(args: argparse.Namespace, cfg: BackendConfig) -> None:
    from docx_builder import build_docx

    input_path = Path(args.input)
    blocks, page_images = _ocr_file_to_blocks(input_path, cfg)
    summary = build_docx(blocks, args.output, source_page_images=page_images)
    _emit(summary)


def main() -> None:
    parser = argparse.ArgumentParser(description="ChemTeacher Python Backend CLI")
    parser.add_argument("--api-key", default=None)
    parser.add_argument("--model", default=None)
    sub = parser.add_subparsers(dest="command", required=True)

    sub.add_parser("check")

    p_split = sub.add_parser("split-pdf")
    p_split.add_argument("--input", required=True)
    p_split.add_argument("--extract-answers", action="store_true")
    p_split.add_argument("--use-gemini", action="store_true")

    p_ocr = sub.add_parser("ocr-docx")
    p_ocr.add_argument("--input", required=True)
    p_ocr.add_argument("--output", required=True)

    p_ans = sub.add_parser("extract-answers")
    p_ans.add_argument("--input", required=True)
    p_ans.add_argument("--use-gemini", action="store_true")

    args = parser.parse_args()
    cfg = load_config(args.api_key, args.model)
    try:
        if args.command == "check":
            cmd_check()
        elif args.command == "split-pdf":
            cmd_split_pdf(args, cfg)
        elif args.command == "ocr-docx":
            cmd_ocr_docx(args, cfg)
        elif args.command == "extract-answers":
            cmd_extract_answers(args, cfg)
    except Exception as exc:
        _emit({"ok": False, "error": str(exc)}, exit_code=1)


if __name__ == "__main__":
    main()

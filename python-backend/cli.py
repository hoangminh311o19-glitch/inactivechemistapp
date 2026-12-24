"""
CLI cục bộ cho Electron gọi qua `child_process.spawn`:
  - `python cli.py check`
  - `python cli.py split-pdf --input <file.pdf> [--extract-answers] [--use-gemini]`
  - `python cli.py ocr-docx --input <file.pdf|png|jpg> --output <out.docx>`
  - `python cli.py extract-answers --input <file.pdf|png|jpg> [--use-gemini]`
"""
from __future__ import annotations

import argparse
import contextlib
import json
import sys
import warnings
from pathlib import Path
from typing import Any

# Không để bất kỳ warning nào từ thư viện lọt sang stdout (stdout chỉ dành duy nhất cho JSON)
warnings.filterwarnings("ignore")

from config import BackendConfig, call_gemini_with_retry, load_config, safe_parse_llm_json
from ocr_prompts import OCR_SYSTEM_PROMPT


def _emit(payload: dict[str, Any], exit_code: int = 0) -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stdout.write(json.dumps(payload, ensure_ascii=False))
    sys.stdout.flush()
    sys.exit(exit_code)


def _run_check() -> dict[str, Any]:
    status: dict[str, bool] = {}
    for mod, name in [
        ("pymupdf", "pymupdf"),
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
    return {"ok": len(missing) == 0, "python": sys.version.split()[0], "packages": status, "missing": missing}


def _run_split_pdf(args: argparse.Namespace, cfg: BackendConfig) -> dict[str, Any]:
    from pdf_splitter import extract_answers_local, extract_answers_with_gemini, split_pdf_to_board_pages

    # Bước 1 (100% local, không phụ thuộc mạng): cắt đề thi + giãn khoảng trắng
    pages = split_pdf_to_board_pages(
        args.input,
        dpi=cfg.pdf_dpi,
        question_gap_px=args.gap_px,
    )

    # Bước 2 (tùy chọn): bóc tách đáp án — tuyệt đối không làm hỏng luồng Import PDF nếu mạng/Gemini bị gián đoạn
    answers: dict[str, Any] = {"mcq": [], "true_false": [], "short_answer": []}
    answer_key: dict[str, Any] | None = None
    warning: str | None = None
    if args.extract_answers and not args.skip_answers:
        if args.use_gemini and cfg.api_key:
            try:
                answers = extract_answers_with_gemini(args.input, cfg)
                answer_key = answers
            except Exception as exc:
                print(f"[Import PDF] Bóc tách đáp án Gemini thất bại: {exc}", file=sys.stderr, flush=True)
                # Thử fallback đọc đáp án offline bằng regex từ lớp text của PDF (nếu có)
                try:
                    local_ans = extract_answers_local(args.input)
                    if local_ans["mcq"] or local_ans["true_false"] or local_ans["short_answer"]:
                        answers = local_ans
                        answer_key = local_ans
                except Exception:
                    pass
                code_hint = " (10054)" if "10054" in str(exc) else ""
                warning = (
                    f"Đã import đề thi thành công nhưng chưa bóc tách được đáp án do kết nối Gemini bị gián đoạn{code_hint}."
                )
        else:
            try:
                answers = extract_answers_local(args.input)
                answer_key = answers
            except Exception as exc:
                print(f"[Import PDF] Đọc đáp án local thất bại: {exc}", file=sys.stderr, flush=True)

    payload: dict[str, Any] = {
        "ok": True,
        "fileName": Path(args.input).stem,
        "pages": pages,
        "answers": answers,
        "answerKey": answer_key,
    }
    if warning:
        payload["warning"] = warning
    return payload


def _run_export_answers_docx(args: argparse.Namespace) -> dict[str, Any]:
    from docx_builder import build_answers_docx

    raw = Path(args.input_json).read_text(encoding="utf-8")
    answers = json.loads(raw)
    return build_answers_docx(answers, args.output, title=args.title)


def _run_export_pdf(args: argparse.Namespace) -> dict[str, Any]:
    from pdf_splitter import export_pngs_to_pdf

    raw = Path(args.manifest).read_text(encoding="utf-8")
    data = json.loads(raw)
    images = data.get("images") or []
    return export_pngs_to_pdf(images, args.output, page_mode=args.page_mode)


def _run_parse_ctp(args: argparse.Namespace) -> dict[str, Any]:
    from ctp_parser import parse_ctp_file

    items = parse_ctp_file(args.input, args.out_dir)
    return {"ok": True, "items": items}


def _run_extract_answers(args: argparse.Namespace, cfg: BackendConfig) -> dict[str, Any]:
    from pdf_splitter import extract_answers_local, extract_answers_with_gemini

    if args.use_gemini and cfg.api_key:
        answers = extract_answers_with_gemini(args.input, cfg)
    elif Path(args.input).suffix.lower() == ".pdf":
        answers = extract_answers_local(args.input)
    else:
        raise ValueError("Cần GEMINI_API_KEY để bóc tách đáp án từ file ảnh.")
    return {"ok": True, "answers": answers}


def _ocr_file_to_blocks(
    input_path: Path, cfg: BackendConfig
) -> tuple[list[dict[str, Any]], list[bytes], dict[str, Any] | None]:
    """Chuyển từng trang PDF / ảnh qua Gemini Vision API (300 DPI để crop hình sắc nét)."""
    if not cfg.api_key:
        raise ValueError("Chưa cấu hình GEMINI_API_KEY. Hãy nhập API key trong nút Cài đặt (⚙) ở Sidebar.")

    import pymupdf
    from google import genai
    from google.genai import types

    page_images: list[bytes] = []
    if input_path.suffix.lower() == ".pdf":
        doc = pymupdf.open(str(input_path))
        try:
            mat = pymupdf.Matrix(cfg.figure_dpi / 72.0, cfg.figure_dpi / 72.0)
            for page in doc:
                page_images.append(page.get_pixmap(matrix=mat, alpha=False).tobytes("png"))
        finally:
            doc.close()
    else:
        page_images.append(input_path.read_bytes())

    client = genai.Client(api_key=cfg.api_key)
    all_blocks: list[dict[str, Any]] = []
    doc_header: dict[str, Any] | None = None
    mime = "image/png" if input_path.suffix.lower() in (".pdf", ".png") else "image/jpeg"

    for p_idx, img_bytes in enumerate(page_images):
        resp = call_gemini_with_retry(
            client,
            cfg,
            contents=[
                OCR_SYSTEM_PROMPT,
                types.Part.from_bytes(data=img_bytes, mime_type=mime),
            ],
            gen_config=types.GenerateContentConfig(response_mime_type="application/json", temperature=0.0),
        )
        raw = (resp.text or "{}").strip()
        data = safe_parse_llm_json(raw)
        if p_idx == 0 and isinstance(data.get("header"), dict):
            doc_header = data["header"]
        for blk in data.get("blocks") or []:
            if blk.get("type") == "figure" and "page_index" not in blk:
                blk["page_index"] = p_idx
            for mb in blk.get("middle_blocks") or []:
                if isinstance(mb, dict) and mb.get("type") == "figure" and "page_index" not in mb:
                    mb["page_index"] = p_idx
            all_blocks.append(blk)

    return all_blocks, page_images, doc_header


def _run_ocr_docx(args: argparse.Namespace, cfg: BackendConfig) -> dict[str, Any]:
    from docx_builder import build_docx

    input_path = Path(args.input)
    blocks, page_images, doc_header = _ocr_file_to_blocks(input_path, cfg)
    return build_docx(blocks, args.output, source_page_images=page_images, header=doc_header)


def main() -> None:
    parser = argparse.ArgumentParser(description="ChemTeacher Python Backend CLI")
    parser.add_argument("--api-key", default=None)
    parser.add_argument("--model", default=None)
    sub = parser.add_subparsers(dest="command", required=True)

    sub.add_parser("check")

    p_split = sub.add_parser("split-pdf")
    p_split.add_argument("--input", required=True)
    p_split.add_argument("--gap-px", type=int, default=140)
    p_split.add_argument("--extract-answers", action="store_true")
    p_split.add_argument("--skip-answers", action="store_true")
    p_split.add_argument("--use-gemini", action="store_true")

    p_ocr = sub.add_parser("ocr-docx")
    p_ocr.add_argument("--input", required=True)
    p_ocr.add_argument("--output", required=True)

    p_ans = sub.add_parser("extract-answers")
    p_ans.add_argument("--input", required=True)
    p_ans.add_argument("--use-gemini", action="store_true")

    p_exp = sub.add_parser("export-answers-docx")
    p_exp.add_argument("--input-json", required=True)
    p_exp.add_argument("--output", required=True)
    p_exp.add_argument("--title", default=None)

    p_pdf = sub.add_parser("export-pdf")
    p_pdf.add_argument("--manifest", required=True)
    p_pdf.add_argument("--output", required=True)
    p_pdf.add_argument("--page-mode", choices=("fit", "a4"), default="fit")

    p_ctp = sub.add_parser("parse-ctp")
    p_ctp.add_argument("--input", required=True)
    p_ctp.add_argument("--out-dir", required=True)

    args = parser.parse_args()
    cfg = load_config(args.api_key, args.model)
    try:
        # Mọi print/warning ngoài ý muốn trong lúc chạy thư viện đều đẩy sang stderr; chỉ _emit() ghi ra stdout
        with contextlib.redirect_stdout(sys.stderr):
            if args.command == "check":
                res = _run_check()
            elif args.command == "split-pdf":
                res = _run_split_pdf(args, cfg)
            elif args.command == "ocr-docx":
                res = _run_ocr_docx(args, cfg)
            elif args.command == "extract-answers":
                res = _run_extract_answers(args, cfg)
            elif args.command == "export-answers-docx":
                res = _run_export_answers_docx(args)
            elif args.command == "export-pdf":
                res = _run_export_pdf(args)
            elif args.command == "parse-ctp":
                res = _run_parse_ctp(args)
            else:
                res = {"ok": False, "error": f"Unknown command: {args.command}"}
        _emit(res, exit_code=0 if res.get("ok", True) else 1)
    except Exception as exc:
        _emit({"ok": False, "error": str(exc)}, exit_code=1)


if __name__ == "__main__":
    main()

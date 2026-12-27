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

# Đảm bảo Python Embeddable (chế độ isolated với ._pth) luôn tìm thấy các module trong python-backend/
_BACKEND_DIR = str(Path(__file__).resolve().parent)
if _BACKEND_DIR not in sys.path:
    sys.path.insert(0, _BACKEND_DIR)

from config import BackendConfig, call_gemini_with_retry, load_config, safe_parse_llm_json
from ocr_prompts import OCR_SYSTEM_PROMPT


_REAL_STDOUT = sys.stdout


def _emit_line(payload: dict[str, Any]) -> None:
    _REAL_STDOUT.reconfigure(encoding="utf-8")
    _REAL_STDOUT.write(json.dumps(payload, ensure_ascii=False) + "\n")
    _REAL_STDOUT.flush()


def _emit(payload: dict[str, Any], exit_code: int = 0) -> None:
    _emit_line(payload)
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
    from pdf_splitter import (
        extract_answers_local,
        extract_answers_with_gemini,
        is_exam_pdf,
        split_pdf_to_board_pages,
    )

    # Nếu bật --auto-detect: tự kiểm tra xem PDF có phải đề thi hay tài liệu PDF thường (Google/Cốc Cốc/WPS PDF...)
    detected_exam = True
    effective_gap = args.gap_px
    allow_answers = bool(args.extract_answers and not args.skip_answers)
    if args.auto_detect:
        detected_exam = is_exam_pdf(args.input)
        if not detected_exam:
            effective_gap = 0
            allow_answers = False

    # Bước 1 (100% local, không phụ thuộc mạng): cắt đề thi + giãn khoảng trắng (hoặc giữ nguyên bản / Full Resolution)
    full_res = bool(getattr(args, "full_res", False))
    gp1 = None if (full_res or not detected_exam) else getattr(args, "gap_p1", None)
    gp2 = None if (full_res or not detected_exam) else getattr(args, "gap_p2", None)
    gp3 = None if (full_res or not detected_exam) else getattr(args, "gap_p3", None)
    any_gap = (0 if full_res else effective_gap) > 0 or (gp1 or 0) > 0 or (gp2 or 0) > 0 or (gp3 or 0) > 0
    pages = split_pdf_to_board_pages(
        args.input,
        dpi=240 if full_res else cfg.pdf_dpi,
        question_gap_px=0 if full_res else effective_gap,
        split_by_question=False if full_res else any_gap,
        gap_part1_px=gp1,
        gap_part2_px=gp2,
        gap_part3_px=gp3,
    )

    # Bước 2 (tùy chọn): bóc tách đáp án — tuyệt đối không làm hỏng luồng Import PDF nếu mạng/Gemini bị gián đoạn
    answers: dict[str, Any] = {"mcq": [], "true_false": [], "short_answer": []}
    answer_key: dict[str, Any] | None = None
    warning: str | None = None
    if allow_answers:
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
        "isExam": detected_exam,
        "pages": pages,
        "answers": answers,
        "answerKey": answer_key,
    }
    if warning:
        payload["warning"] = warning
    return payload


def _run_export_answers_docx(args: argparse.Namespace) -> dict[str, Any]:
    from docx_builder import build_answers_docx

    raw = Path(args.input_json).read_text(encoding="utf-8-sig")
    answers = json.loads(raw)
    return build_answers_docx(answers, args.output, title=args.title)


def _run_export_pdf(args: argparse.Namespace) -> dict[str, Any]:
    from pdf_splitter import export_pngs_to_pdf

    raw = Path(args.manifest).read_text(encoding="utf-8-sig")
    data = json.loads(raw)
    images = data.get("images") or []
    return export_pngs_to_pdf(images, args.output, page_mode=args.page_mode)


def _run_overwrite_pdf(args: argparse.Namespace) -> dict[str, Any]:
    from pdf_splitter import overwrite_pdf_with_overlays

    raw = Path(args.manifest).read_text(encoding="utf-8-sig")
    data = json.loads(raw)
    overlays = data.get("overlays") or []
    return overwrite_pdf_with_overlays(args.source, overlays)


def _run_export_pdf_fullres(args: argparse.Namespace) -> dict[str, Any]:
    from pdf_splitter import export_pdf_full_resolution

    raw = Path(args.manifest).read_text(encoding="utf-8-sig")
    data = json.loads(raw)
    overlays = data.get("overlays") or []
    return export_pdf_full_resolution(args.source, overlays, args.output)


def _run_parse_ctp(args: argparse.Namespace) -> dict[str, Any]:
    from ctp_parser import parse_ctp_file

    items = parse_ctp_file(args.input, args.out_dir)
    return {"ok": True, "items": items}


def _run_extract_answers(args: argparse.Namespace, cfg: BackendConfig) -> dict[str, Any]:
    from pdf_splitter import (
        extract_answers_local,
        extract_answers_with_gemini,
        solve_exam_answers_with_gemini,
    )

    if getattr(args, "solve_with_ai", False):
        def _emit_prog(cur: int, tot: int, lbl: str) -> None:
            _emit_line({"event": "progress", "current": cur, "total": tot, "label": lbl})

        raw_res = solve_exam_answers_with_gemini(args.input, cfg, on_progress=_emit_prog)
        failed = raw_res.pop("failedBatches", []) or []
        out: dict[str, Any] = {"ok": True, "answers": raw_res, "solvedByAi": True}
        if failed:
            out["warning"] = f"Đã giải hầu hết đề thi, nhưng có {len(failed)} đợt trang lỗi mạng: {failed[0]}"
        return out
    if args.use_gemini and cfg.api_key:
        answers = extract_answers_with_gemini(args.input, cfg)
    elif Path(args.input).suffix.lower() == ".pdf":
        answers = extract_answers_local(args.input)
    else:
        raise ValueError("Cần GEMINI_API_KEY để bóc tách đáp án từ file Word (.docx) hoặc file ảnh.")
    return {"ok": True, "answers": answers, "solvedByAi": False}


def _mime_for_path(p: Path) -> str:
    ext = p.suffix.lower()
    if ext == ".png" or ext == ".pdf":
        return "image/png"
    if ext == ".webp":
        return "image/webp"
    return "image/jpeg"


def _ocr_files_to_blocks(
    input_paths: list[Path], cfg: BackendConfig, emit_progress: bool = True
) -> tuple[list[dict[str, Any]], list[bytes], dict[str, Any] | None, list[str]]:
    """
    Chuyển 1 PDF hoặc nhiều ảnh (`.png`/`.jpg`/`.webp`) tuần tự qua Gemini Vision API (ưu tiên `gemini-helium`),
    phát tiến trình `{"event": "progress", ...}` sau từng trang/ảnh, và giữ nguyên thứ tự vào 1 file `.docx`.
    Nếu 1 trang/ảnh lỗi mạng sau khi retry hết lượt, chèn ghi chú lỗi vào đúng vị trí đó và tiếp tục xử lý phần còn lại.
    """
    if not cfg.api_key:
        raise ValueError("Chưa cấu hình GEMINI_API_KEY. Hãy nhập API key trong nút Cài đặt (⚙) ở Sidebar.")

    import pymupdf
    from google import genai
    from google.genai import types

    page_entries: list[tuple[bytes, str, str]] = []
    for src in input_paths:
        if src.suffix.lower() == ".pdf":
            doc = pymupdf.open(str(src))
            try:
                mat = pymupdf.Matrix(cfg.figure_dpi / 72.0, cfg.figure_dpi / 72.0)
                for idx, page in enumerate(doc, start=1):
                    page_entries.append(
                        (page.get_pixmap(matrix=mat, alpha=False).tobytes("png"), "image/png", f"{src.name} (trang {idx})")
                    )
            finally:
                doc.close()
        else:
            page_entries.append((src.read_bytes(), _mime_for_path(src), src.name))

    if not page_entries:
        raise ValueError("Không tìm thấy trang hoặc ảnh nào để OCR.")

    client = genai.Client(api_key=cfg.api_key)
    all_blocks: list[dict[str, Any]] = []
    page_images: list[bytes] = [e[0] for e in page_entries]
    doc_header: dict[str, Any] | None = None
    failed_pages: list[str] = []
    total = len(page_entries)

    for p_idx, (img_bytes, mime, label) in enumerate(page_entries):
        if emit_progress:
            _emit_line({"event": "progress", "current": p_idx + 1, "total": total, "label": label})
        try:
            resp = call_gemini_with_retry(
                client,
                cfg,
                contents=[
                    OCR_SYSTEM_PROMPT,
                    types.Part.from_bytes(data=img_bytes, mime_type=mime),
                ],
                gen_config=types.GenerateContentConfig(response_mime_type="application/json", temperature=0.0),
                thinking_level=cfg.thinking_level,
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
        except Exception as exc:
            failed_pages.append(f"{label}: {exc}")
            print(f"[OCR] Lỗi tại {label}: {exc}", file=sys.stderr, flush=True)
            all_blocks.append(
                {
                    "type": "paragraph",
                    "alignment": "left",
                    "segments": [
                        {
                            "type": "text",
                            "text": f"[Lưu ý: Không thể OCR ảnh/trang {p_idx + 1} ({label}) do lỗi: {exc}]",
                            "italic": True,
                        }
                    ],
                }
            )

    return all_blocks, page_images, doc_header, failed_pages


def _run_ocr_docx(args: argparse.Namespace, cfg: BackendConfig) -> dict[str, Any]:
    from docx_builder import build_docx

    input_paths: list[Path] = []
    if args.inputs_json:
        raw = Path(args.inputs_json).read_text(encoding="utf-8-sig")
        data = json.loads(raw)
        input_paths = [Path(p) for p in (data.get("inputs") or []) if p]
    elif args.inputs:
        input_paths = [Path(p) for p in args.inputs if p]
    elif args.input:
        input_paths = [Path(args.input)]

    if not input_paths:
        raise ValueError("Cần truyền --input, --inputs hoặc --inputs-json cho lệnh ocr-docx.")

    blocks, page_images, doc_header, failed_pages = _ocr_files_to_blocks(input_paths, cfg, emit_progress=True)
    res = build_docx(blocks, args.output, source_page_images=page_images, header=doc_header)
    res["totalInputs"] = len(page_images)
    if failed_pages:
        res["failedPages"] = failed_pages
    return res


def main() -> None:
    parser = argparse.ArgumentParser(description="ChemTeacher Python Backend CLI")
    parser.add_argument("--api-key", default=None)
    parser.add_argument("--model", default=None)
    sub = parser.add_subparsers(dest="command", required=True)

    sub.add_parser("check")

    p_split = sub.add_parser("split-pdf")
    p_split.add_argument("--input", required=True)
    p_split.add_argument("--gap-px", type=int, default=140)
    p_split.add_argument("--gap-p1", type=int, default=None)
    p_split.add_argument("--gap-p2", type=int, default=None)
    p_split.add_argument("--gap-p3", type=int, default=None)
    p_split.add_argument("--auto-detect", action="store_true")
    p_split.add_argument("--full-res", action="store_true")
    p_split.add_argument("--extract-answers", action="store_true")
    p_split.add_argument("--skip-answers", action="store_true")
    p_split.add_argument("--use-gemini", action="store_true")

    p_ocr = sub.add_parser("ocr-docx")
    p_ocr.add_argument("--input", default=None)
    p_ocr.add_argument("--inputs", nargs="*", default=None)
    p_ocr.add_argument("--inputs-json", default=None)
    p_ocr.add_argument("--output", required=True)

    p_ans = sub.add_parser("extract-answers")
    p_ans.add_argument("--input", required=True)
    p_ans.add_argument("--use-gemini", action="store_true")
    p_ans.add_argument("--solve-with-ai", action="store_true")

    p_exp = sub.add_parser("export-answers-docx")
    p_exp.add_argument("--input-json", required=True)
    p_exp.add_argument("--output", required=True)
    p_exp.add_argument("--title", default=None)

    p_pdf = sub.add_parser("export-pdf")
    p_pdf.add_argument("--manifest", required=True)
    p_pdf.add_argument("--output", required=True)
    p_pdf.add_argument("--page-mode", choices=("fit", "a4"), default="fit")

    p_ov = sub.add_parser("overwrite-pdf")
    p_ov.add_argument("--source", required=True)
    p_ov.add_argument("--manifest", required=True)

    p_fr = sub.add_parser("export-pdf-fullres")
    p_fr.add_argument("--source", required=True)
    p_fr.add_argument("--manifest", required=True)
    p_fr.add_argument("--output", required=True)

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
            elif args.command == "overwrite-pdf":
                res = _run_overwrite_pdf(args)
            elif args.command == "export-pdf-fullres":
                res = _run_export_pdf_fullres(args)
            elif args.command == "parse-ctp":
                res = _run_parse_ctp(args)
            else:
                res = {"ok": False, "error": f"Unknown command: {args.command}"}
        _emit(res, exit_code=0 if res.get("ok", True) else 1)
    except Exception as exc:
        _emit({"ok": False, "error": str(exc)}, exit_code=1)


if __name__ == "__main__":
    main()

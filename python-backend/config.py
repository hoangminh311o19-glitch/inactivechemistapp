"""Cấu hình runtime cho python-backend (không bao giờ hardcode API key)."""
from __future__ import annotations

import json
import os
import re
import sys
import time
from dataclasses import dataclass
from typing import Any

FALLBACK_MODELS: tuple[str, ...] = (
    "gemini-3.5-flash-lite",
    "gemini-3.5-flash",
)
RETRY_DELAYS_SEC: tuple[int, ...] = (2, 5, 10)
_TRANSIENT_MARKERS = (
    "503",
    "429",
    "10054",
    "winerror",
    "unavailable",
    "resource_exhausted",
    "overloaded",
    "high demand",
    "temporarily unavailable",
    "timed out",
    "timeout",
    "forcibly closed",
    "connection reset",
    "connectionreseterror",
    "connection aborted",
    "connectionabortederror",
    "remotedisconnected",
    "protocolerror",
    "sslerror",
    "brokenpipeerror",
    "eof",
    "readerror",
    "connecterror",
    "httpx.readerror",
    "httpx.connecterror",
)

# Các lệnh LaTeX bắt đầu bằng chữ cái trùng escape JSON (\b, \f, \n, \r, \t)
_LATEX_CONFLICT_RE = re.compile(
    r"^\\(?:frac|forall|rightarrow|rightleftharpoons|right|rho|text|times|theta|tau|to(?![A-Za-z])|beta|bar|begin|neq|nu|nabla)"
)
_HEX4_RE = re.compile(r"^[0-9a-fA-F]{4}")


def _sanitize_llm_json_escapes(text: str) -> str:
    """Escape an toàn các dấu `\\` LaTeX chưa escape trong JSON mà không làm hỏng `\\\\`, `\\\"`, `\\n`, `\\uXXXX`."""
    out: list[str] = []
    i = 0
    n = len(text)
    in_str = False
    while i < n:
        ch = text[i]
        if not in_str:
            out.append(ch)
            if ch == '"':
                in_str = True
            i += 1
            continue

        if ch == '"':
            in_str = False
            out.append(ch)
            i += 1
        elif ch == "\\" and i + 1 < n:
            nxt = text[i + 1]
            if nxt == "\\":
                out.append("\\\\")
                i += 2
            elif _LATEX_CONFLICT_RE.match(text[i:]):
                out.append("\\\\" + nxt)
                i += 2
            elif nxt in '"/' or nxt in "bfnrt":
                out.append("\\" + nxt)
                i += 2
            elif nxt == "u" and _HEX4_RE.match(text[i + 2 : i + 6]):
                out.append("\\u")
                i += 2
            else:
                out.append("\\\\" + nxt)
                i += 2
        else:
            out.append(ch)
            i += 1
    return "".join(out)


def safe_parse_llm_json(raw_text: str) -> dict[str, Any]:
    """Parse JSON trả về từ Gemini một cách an toàn khi chứa lệnh LaTeX (`\\frac`, `\\rightarrow`, `\\text`, `\\Delta`...)."""
    s = (raw_text or "").strip()
    if s.startswith("```"):
        s = re.sub(r"^```(?:json)?\s*", "", s, flags=re.IGNORECASE)
        s = re.sub(r"\s*```$", "", s).strip()
    # Cắt phần thừa ngoài cặp ngoặc nhọn ngoài cùng nếu có
    first = s.find("{")
    last = s.rfind("}")
    if first != -1 and last > first:
        s = s[first : last + 1]

    # Luôn bảo vệ các lệnh LaTeX trùng ký tự điều khiển (\frac, \rightarrow, \text...) trước khi json.loads
    sanitized = _sanitize_llm_json_escapes(s)
    try:
        return json.loads(sanitized)
    except json.JSONDecodeError:
        # Fallback regex mở rộng cho mọi escape không hợp lệ còn lại
        fallback = re.sub(r'(?<!\\)\\(?!["\\/bfnrtu]|u[0-9a-fA-F]{4})', r"\\\\", sanitized)
        return json.loads(fallback)


@dataclass(frozen=True)
class BackendConfig:
    api_key: str
    model: str = "gemini-3.5-flash-lite"
    pdf_dpi: int = 200
    figure_dpi: int = 300


def load_config(cli_api_key: str | None = None, cli_model: str | None = None) -> BackendConfig:
    api_key = (cli_api_key or os.environ.get("GEMINI_API_KEY") or "").strip()
    model = (cli_model or os.environ.get("GEMINI_MODEL") or "gemini-3.5-flash-lite").strip()
    return BackendConfig(api_key=api_key, model=model)


def _is_transient_error(exc: Exception) -> bool:
    cur: BaseException | None = exc
    seen: set[int] = set()
    while cur is not None and id(cur) not in seen:
        seen.add(id(cur))
        cls_name = f"{type(cur).__module__}.{type(cur).__name__}".lower()
        msg = f"{cls_name} {cur}".lower()
        if any(marker in msg for marker in _TRANSIENT_MARKERS):
            return True
        cur = cur.__cause__ or cur.__context__
    return False


def call_gemini_with_retry(
    client: Any,
    cfg: BackendConfig,
    contents: Any,
    gen_config: Any,
) -> Any:
    """
    Gọi `client.models.generate_content` kèm Exponential Backoff (2s -> 5s -> 10s)
    và tự động chuyển sang model dự phòng trong `FALLBACK_MODELS` khi gặp lỗi 503/429 tạm thời.
    """
    models: list[str] = [cfg.model]
    for fb in FALLBACK_MODELS:
        if fb not in models:
            models.append(fb)

    last_exc: Exception | None = None
    saw_overload = False

    for m_idx, model_name in enumerate(models):
        for attempt in range(len(RETRY_DELAYS_SEC) + 1):
            try:
                return client.models.generate_content(
                    model=model_name,
                    contents=contents,
                    config=gen_config,
                )
            except Exception as exc:
                last_exc = exc
                msg_low = str(exc).lower()
                if _is_transient_error(exc):
                    saw_overload = True
                    if attempt < len(RETRY_DELAYS_SEC):
                        delay = RETRY_DELAYS_SEC[attempt]
                        print(
                            f"[Gemini] {model_name} quá tải tạm thời, thử lại lần {attempt + 1}/{len(RETRY_DELAYS_SEC)} sau {delay}s...",
                            file=sys.stderr,
                            flush=True,
                        )
                        time.sleep(delay)
                        continue
                    if m_idx + 1 < len(models):
                        print(
                            f"[Gemini] {model_name} vẫn bận, chuyển sang model dự phòng {models[m_idx + 1]}...",
                            file=sys.stderr,
                            flush=True,
                        )
                    break
                # Nếu model dự phòng không tồn tại (404) thì thử model tiếp theo; lỗi xác thực/khác thì báo ngay
                if ("404" in msg_low or "not_found" in msg_low) and m_idx + 1 < len(models):
                    print(
                        f"[Gemini] Model {model_name} không khả dụng (404), thử {models[m_idx + 1]}...",
                        file=sys.stderr,
                        flush=True,
                    )
                    break
                if saw_overload and ("404" in msg_low or "not_found" in msg_low):
                    break
                raise

    if saw_overload:
        detail = str(last_exc) if last_exc is not None else ""
        if any(k in detail.lower() for k in ("10054", "winerror", "forcibly closed", "connection", "ssl", "eof", "timeout", "timed out")):
            raise RuntimeError(
                "Kết nối tới máy chủ Gemini bị gián đoạn tạm thời (WinError 10054 / lỗi mạng). Đã thử lại tự động nhưng chưa thành công."
            )
        raise RuntimeError(
            "Máy chủ Gemini đang quá tải tạm thời (503). Đã thử lại tự động nhưng chưa thành công, bạn chờ 1–2 phút rồi bấm lại nhé."
        )
    if last_exc is not None:
        raise last_exc
    raise RuntimeError("Không thể gọi Gemini API.")

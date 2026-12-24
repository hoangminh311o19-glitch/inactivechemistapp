"""Cấu hình runtime cho python-backend (không bao giờ hardcode API key)."""
from __future__ import annotations

import json
import os
import re
from dataclasses import dataclass
from typing import Any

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

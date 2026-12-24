"""Cấu hình runtime cho python-backend (không bao giờ hardcode API key)."""
from __future__ import annotations

import os
from dataclasses import dataclass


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

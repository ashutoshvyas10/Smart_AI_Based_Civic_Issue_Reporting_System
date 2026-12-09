"""Multilingual text preprocessing utilities supporting English, Hindi (Devanagari), and Hinglish."""

from __future__ import annotations

import re
import unicodedata

# Matches whitespace-delimited tokens while keeping Devanagari combining marks intact
MULTILINGUAL_TOKEN_PATTERN = r"(?u)[a-zA-Z0-9\u0900-\u097F]+(?:[-'][a-zA-Z0-9\u0900-\u097F]+)*"

_ZERO_WIDTH_RE = re.compile(r"[\u200b-\u200f\ufeff]")
_WHITESPACE_RE = re.compile(r"\s+")
_PUNCT_TRIM_RE = re.compile(r"[^\w\s\u0900-\u097F-]", flags=re.UNICODE)


def normalize_multilingual_text(text: str) -> str:
    """Normalize English, Hinglish, and Devanagari Hindi text without stripping script characters."""
    if not isinstance(text, str):
        return ""
    cleaned = unicodedata.normalize("NFC", text)
    cleaned = _ZERO_WIDTH_RE.sub("", cleaned)
    cleaned = cleaned.lower()
    cleaned = _PUNCT_TRIM_RE.sub(" ", cleaned)
    cleaned = _WHITESPACE_RE.sub(" ", cleaned).strip()
    return cleaned

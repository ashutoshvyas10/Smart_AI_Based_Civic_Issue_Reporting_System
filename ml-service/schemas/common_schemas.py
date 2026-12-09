"""Shared Pydantic schemas for consistent ML API responses and errors."""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel


class ErrorDetail(BaseModel):
    code: str
    message: str
    details: Any = None


class ErrorResponse(BaseModel):
    success: bool = False
    error: ErrorDetail
    request_id: str | None = None


class HealthResponse(BaseModel):
    status: str
    version: str
    image_model_loaded: bool
    image_classes: list[str]
    text_models_loaded: bool
    errors: dict[str, str | None]

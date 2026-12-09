"""Pydantic schemas for image classification responses."""

from __future__ import annotations

from pydantic import BaseModel


class ImagePredictionData(BaseModel):
    predicted_category: str
    confidence: float
    probabilities: dict[str, float]
    confidence_threshold: float
    low_confidence_warning: bool
    manual_review_required: bool
    warning_message: str | None = None


class ImagePredictionResponse(BaseModel):
    success: bool = True
    data: ImagePredictionData

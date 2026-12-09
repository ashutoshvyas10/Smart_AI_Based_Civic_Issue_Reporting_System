"""Pydantic schemas for text classification requests and responses."""

from __future__ import annotations

from pydantic import BaseModel, Field, field_validator

from services.text_preprocessing import normalize_multilingual_text


class TextPredictionRequest(BaseModel):
    complaint_text: str = Field(..., min_length=1, max_length=3000)

    @field_validator("complaint_text")
    @classmethod
    def validate_non_empty_meaningful(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("complaint_text cannot be empty or whitespace only.")
        normalized = normalize_multilingual_text(stripped)
        if len(normalized) < 5:
            raise ValueError("complaint_text must contain at least 5 meaningful characters.")
        return stripped


class TextPredictionData(BaseModel):
    predicted_category: str
    predicted_priority: str
    category_confidence: float
    priority_confidence: float
    category_probabilities: dict[str, float]
    priority_probabilities: dict[str, float]
    recommended_department: str
    confidence_threshold: float
    low_confidence_warning: bool
    manual_review_required: bool
    warning_message: str | None = None


class TextPredictionResponse(BaseModel):
    success: bool = True
    data: TextPredictionData

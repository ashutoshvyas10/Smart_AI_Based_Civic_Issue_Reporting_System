"""Pydantic schemas for combined multimodal (image + text) prediction responses."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel


class CombinedPredictionData(BaseModel):
    image_predicted_category: str
    text_predicted_category: str
    image_confidence: float
    text_confidence: float
    image_probabilities: dict[str, float]
    text_category_probabilities: dict[str, float]
    text_predicted_priority: str
    text_priority_confidence: float
    text_priority_probabilities: dict[str, float]
    recommended_department: str
    candidate_departments: dict[str, str]
    agreement_status: Literal["agreed", "disagreed"]
    models_agree: bool
    conflict_status: Literal["none", "category_disagreement"]
    classification_verified: bool
    manual_review_required: bool
    manual_review_reasons: list[str]
    final_category: str | None = None
    warning_message: str | None = None


class CombinedPredictionResponse(BaseModel):
    success: bool = True
    data: CombinedPredictionData

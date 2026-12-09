"""Text classification inference service for civic issue category, priority, and department routing."""

from __future__ import annotations

from typing import Any

import numpy as np

from repositories.text_model_repository import TextModelRepository
from services.text_preprocessing import normalize_multilingual_text
from utils.exceptions import InvalidInputError, ModelNotLoadedError

DEFAULT_CATEGORY_DEPARTMENT_MAP = {
    "Pothole": "Roads and Public Works Department",
    "Garbage": "Sanitation and Solid Waste Department",
    "Water Leakage": "Water Supply Department",
    "Streetlight Damage": "Electrical and Street Lighting Department",
}


class TextPredictionService:
    """Runs independent TF-IDF + Logistic Regression models for category and priority."""

    def __init__(
        self,
        repository: TextModelRepository,
        confidence_threshold: float = 0.60,
        category_department_map: dict[str, str] | None = None,
    ) -> None:
        self.repository = repository
        self.confidence_threshold = confidence_threshold
        self.category_department_map = category_department_map or dict(DEFAULT_CATEGORY_DEPARTMENT_MAP)

    def predict(self, complaint_text: str) -> dict[str, Any]:
        if not self.repository.is_loaded:
            raise ModelNotLoadedError(
                "Text classification models are not loaded.",
                details={"reason": self.repository.load_error},
            )

        if not isinstance(complaint_text, str) or not complaint_text.strip():
            raise InvalidInputError("complaint_text cannot be empty or whitespace only.")

        cleaned = complaint_text.strip()
        if len(normalize_multilingual_text(cleaned)) < 5:
            raise InvalidInputError("complaint_text must contain at least 5 meaningful characters.")

        cat_probs = self.repository.category_model.predict_proba([cleaned])[0]
        cat_classes = list(self.repository.category_model.classes_)
        cat_idx = int(np.argmax(cat_probs))
        predicted_category = str(cat_classes[cat_idx])
        category_confidence = float(cat_probs[cat_idx])

        prio_probs = self.repository.priority_model.predict_proba([cleaned])[0]
        prio_classes = list(self.repository.priority_model.classes_)
        prio_idx = int(np.argmax(prio_probs))
        predicted_priority = str(prio_classes[prio_idx])
        priority_confidence = float(prio_probs[prio_idx])

        low_confidence = category_confidence < self.confidence_threshold
        recommended_department = self.category_department_map.get(
            predicted_category, "Unassigned Municipal Review"
        )

        return {
            "predicted_category": predicted_category,
            "predicted_priority": predicted_priority,
            "category_confidence": round(category_confidence, 4),
            "priority_confidence": round(priority_confidence, 4),
            "category_probabilities": {
                str(cls): round(float(cat_probs[i]), 4) for i, cls in enumerate(cat_classes)
            },
            "priority_probabilities": {
                str(cls): round(float(prio_probs[i]), 4) for i, cls in enumerate(prio_classes)
            },
            "recommended_department": recommended_department,
            "confidence_threshold": self.confidence_threshold,
            "low_confidence_warning": low_confidence,
            "manual_review_required": low_confidence,
            "warning_message": (
                f"Low category confidence ({category_confidence:.2%} < {self.confidence_threshold:.0%}); "
                "flagged for manual review."
                if low_confidence
                else None
            ),
        }

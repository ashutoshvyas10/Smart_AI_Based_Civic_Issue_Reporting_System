"""Combined multimodal fusion service uniting MobileNetV2 image and Logistic Regression text models."""

from __future__ import annotations

from typing import Any

from services.image_prediction_service import ImagePredictionService
from services.text_prediction_service import (
    DEFAULT_CATEGORY_DEPARTMENT_MAP,
    TextPredictionService,
)


class CombinedPredictionService:
    """Evaluates image and text predictions independently and enforces conservative fusion rules."""

    def __init__(
        self,
        image_service: ImagePredictionService,
        text_service: TextPredictionService,
        category_department_map: dict[str, str] | None = None,
    ) -> None:
        self.image_service = image_service
        self.text_service = text_service
        self.category_department_map = category_department_map or dict(DEFAULT_CATEGORY_DEPARTMENT_MAP)

    def predict(self, complaint_text: str, image_bytes: bytes) -> dict[str, Any]:
        image_result = self.image_service.predict(image_bytes)
        text_result = self.text_service.predict(complaint_text)

        image_cat = image_result["predicted_category"]
        text_cat = text_result["predicted_category"]
        image_conf = float(image_result["confidence"])
        text_conf = float(text_result["category_confidence"])

        models_agree = image_cat == text_cat
        image_low_conf = bool(image_result["low_confidence_warning"])
        text_low_conf = bool(text_result["low_confidence_warning"])

        manual_review_reasons: list[str] = []
        if not models_agree:
            manual_review_reasons.append("category_disagreement")
        if image_low_conf:
            manual_review_reasons.append("low_image_confidence")
        if text_low_conf:
            manual_review_reasons.append("low_text_confidence")

        manual_review_required = len(manual_review_reasons) > 0
        classification_verified = models_agree and not image_low_conf and not text_low_conf

        agreement_status = "agreed" if models_agree else "disagreed"
        conflict_status = "none" if models_agree else "category_disagreement"

        # Never silently override a conflicting or unverified classification
        if classification_verified:
            final_category: str | None = image_cat
            recommended_department = self.category_department_map.get(
                image_cat, "Manual Review Required"
            )
        elif models_agree:
            final_category = None
            recommended_department = "Manual Review Required"
        else:
            final_category = None
            recommended_department = "Manual Review Required"

        candidate_departments = {
            "from_image": self.category_department_map.get(image_cat, "Unassigned"),
            "from_text": self.category_department_map.get(text_cat, "Unassigned"),
        }

        warnings: list[str] = []
        if not models_agree:
            warnings.append(
                f"Image model predicted '{image_cat}' ({image_conf:.2%}) while text model predicted "
                f"'{text_cat}' ({text_conf:.2%}); manual review required."
            )
        if image_low_conf:
            warnings.append(
                f"Image prediction confidence ({image_conf:.2%}) is below threshold "
                f"({self.image_service.confidence_threshold:.0%})."
            )
        if text_low_conf:
            warnings.append(
                f"Text category confidence ({text_conf:.2%}) is below threshold "
                f"({self.text_service.confidence_threshold:.0%})."
            )

        return {
            "image_predicted_category": image_cat,
            "text_predicted_category": text_cat,
            "image_confidence": image_conf,
            "text_confidence": text_conf,
            "image_probabilities": image_result["probabilities"],
            "text_category_probabilities": text_result["category_probabilities"],
            "text_predicted_priority": text_result["predicted_priority"],
            "text_priority_confidence": text_result["priority_confidence"],
            "text_priority_probabilities": text_result["priority_probabilities"],
            "recommended_department": recommended_department,
            "candidate_departments": candidate_departments,
            "agreement_status": agreement_status,
            "models_agree": models_agree,
            "conflict_status": conflict_status,
            "classification_verified": classification_verified,
            "manual_review_required": manual_review_required,
            "manual_review_reasons": manual_review_reasons,
            "final_category": final_category,
            "warning_message": " ".join(warnings) if warnings else None,
        }

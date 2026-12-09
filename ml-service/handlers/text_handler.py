"""HTTP handler for text classification requests."""

from __future__ import annotations

from schemas.text_schemas import TextPredictionRequest
from services.text_prediction_service import TextPredictionService


def handle_text_prediction(
    payload: TextPredictionRequest,
    service: TextPredictionService,
) -> dict:
    result = service.predict(payload.complaint_text)
    return {"success": True, "data": result}

"""FastAPI router for text classification endpoint."""

from __future__ import annotations

from fastapi import APIRouter, Request

from handlers.text_handler import handle_text_prediction
from schemas.text_schemas import TextPredictionRequest, TextPredictionResponse

router = APIRouter(prefix="/api/v1/predict", tags=["Text Prediction"])


@router.post("/text", response_model=TextPredictionResponse)
def predict_text(request: Request, payload: TextPredictionRequest) -> dict:
    service = request.app.state.text_prediction_service
    return handle_text_prediction(payload, service)

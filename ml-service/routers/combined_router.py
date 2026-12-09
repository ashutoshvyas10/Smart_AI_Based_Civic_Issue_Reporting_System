"""FastAPI router for combined multimodal prediction endpoint."""

from __future__ import annotations

from fastapi import APIRouter, File, Form, Request, UploadFile

from handlers.combined_handler import handle_combined_prediction
from schemas.combined_schemas import CombinedPredictionResponse

router = APIRouter(prefix="/api/v1/predict", tags=["Combined Prediction"])


@router.post("/combined", response_model=CombinedPredictionResponse)
async def predict_combined(
    request: Request,
    complaint_text: str = Form(...),
    file: UploadFile = File(...),
) -> dict:
    service = request.app.state.combined_prediction_service
    return await handle_combined_prediction(complaint_text, file, service)

"""FastAPI router for image classification endpoint."""

from __future__ import annotations

from fastapi import APIRouter, File, Request, UploadFile

from handlers.image_handler import handle_image_prediction
from schemas.image_schemas import ImagePredictionResponse

router = APIRouter(prefix="/api/v1/predict", tags=["Image Prediction"])


@router.post("/image", response_model=ImagePredictionResponse)
async def predict_image(request: Request, file: UploadFile = File(...)) -> dict:
    service = request.app.state.image_prediction_service
    return await handle_image_prediction(file, service)

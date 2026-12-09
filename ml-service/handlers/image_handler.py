"""HTTP handler for image classification requests."""

from __future__ import annotations

from fastapi import UploadFile

from config import settings
from services.image_prediction_service import ImagePredictionService
from utils.image_validation import read_and_validate_image_upload


async def handle_image_prediction(
    file: UploadFile,
    service: ImagePredictionService,
) -> dict:
    payload = await read_and_validate_image_upload(file, settings.ML_MAX_FILE_SIZE_BYTES)
    result = service.predict(payload)
    return {"success": True, "data": result}

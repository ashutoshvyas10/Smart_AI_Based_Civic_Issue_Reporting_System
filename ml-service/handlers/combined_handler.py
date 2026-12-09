"""HTTP handler for combined multimodal (image + text) prediction requests."""

from __future__ import annotations

from fastapi import UploadFile

from config import settings
from services.combined_prediction_service import CombinedPredictionService
from services.text_preprocessing import normalize_multilingual_text
from utils.exceptions import InvalidInputError
from utils.image_validation import read_and_validate_image_upload


async def handle_combined_prediction(
    complaint_text: str,
    file: UploadFile,
    service: CombinedPredictionService,
) -> dict:
    cleaned_text = (complaint_text or "").strip()
    if not cleaned_text:
        raise InvalidInputError("complaint_text cannot be empty or whitespace only.")
    if len(cleaned_text) > 3000:
        raise InvalidInputError("complaint_text exceeds maximum length of 3000 characters.")
    if len(normalize_multilingual_text(cleaned_text)) < 5:
        raise InvalidInputError("complaint_text must contain at least 5 meaningful characters.")

    image_bytes = await read_and_validate_image_upload(file, settings.ML_MAX_FILE_SIZE_BYTES)
    result = service.predict(cleaned_text, image_bytes)
    return {"success": True, "data": result}

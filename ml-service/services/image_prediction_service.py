"""Image preprocessing and inference service using trained MobileNetV2."""

from __future__ import annotations

import io
from typing import Any

import numpy as np
import tensorflow as tf
from PIL import Image, UnidentifiedImageError

from repositories.image_model_repository import ImageModelRepository
from utils.exceptions import InvalidInputError, ModelNotLoadedError

TARGET_SIZE = (224, 224)


def preprocess_image_bytes(image_bytes: bytes) -> np.ndarray:
    """Decode uploaded image bytes into a MobileNetV2-preprocessed (1, 224, 224, 3) tensor."""
    if not image_bytes:
        raise InvalidInputError("Uploaded image file is empty.")
    try:
        with Image.open(io.BytesIO(image_bytes)) as img:
            img.verify()
        with Image.open(io.BytesIO(image_bytes)) as img_loaded:
            rgb_img = img_loaded.convert("RGB").resize(TARGET_SIZE, Image.Resampling.LANCZOS)
            arr = np.asarray(rgb_img, dtype=np.float32)
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        raise InvalidInputError("Invalid or corrupted image file.") from exc

    preprocessed = tf.keras.applications.mobilenet_v2.preprocess_input(arr)
    return np.expand_dims(preprocessed, axis=0)


class ImagePredictionService:
    """Runs MobileNetV2 predictions with configurable low-confidence flagging."""

    def __init__(self, repository: ImageModelRepository, confidence_threshold: float = 0.65) -> None:
        self.repository = repository
        self.confidence_threshold = confidence_threshold

    def predict(self, image_bytes: bytes) -> dict[str, Any]:
        if not self.repository.is_loaded:
            raise ModelNotLoadedError(
                "Image classification model is not loaded.",
                details={"reason": self.repository.load_error},
            )

        batch_tensor = preprocess_image_bytes(image_bytes)
        probs_batch = self.repository.model.predict(batch_tensor, verbose=0)
        probs = probs_batch[0]

        class_names = self.repository.class_names
        best_idx = int(np.argmax(probs))
        predicted_category = class_names[best_idx]
        confidence = float(probs[best_idx])

        probability_map = {
            cls_name: round(float(probs[idx]), 4)
            for idx, cls_name in enumerate(class_names)
        }

        low_confidence = confidence < self.confidence_threshold
        return {
            "predicted_category": predicted_category,
            "confidence": round(confidence, 4),
            "probabilities": probability_map,
            "confidence_threshold": self.confidence_threshold,
            "low_confidence_warning": low_confidence,
            "manual_review_required": low_confidence,
            "warning_message": (
                f"Low prediction confidence ({confidence:.2%} < {self.confidence_threshold:.0%}); "
                "flagged for manual review."
                if low_confidence
                else None
            ),
        }

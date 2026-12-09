"""Repository responsible for loading trained image model artifacts once at startup."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import tensorflow as tf


class ImageModelRepository:
    """Loads and caches the MobileNetV2 Keras model and class labels."""

    def __init__(self, artifacts_dir: Path) -> None:
        self.artifacts_dir = artifacts_dir
        self.model_path = artifacts_dir / "mobilenetv2_model.keras"
        self.class_names_path = artifacts_dir / "image_class_names.json"
        self.model: Any = None
        self.class_names: list[str] = []
        self.load_error: str | None = None

    def load(self) -> None:
        try:
            if not self.model_path.exists():
                raise FileNotFoundError(f"Trained image model not found: {self.model_path}")
            if not self.class_names_path.exists():
                raise FileNotFoundError(f"Class names file not found: {self.class_names_path}")

            self.model = tf.keras.models.load_model(self.model_path)
            self.class_names = json.loads(self.class_names_path.read_text(encoding="utf-8"))
            self.load_error = None
        except Exception as exc:  # noqa: BLE001
            self.model = None
            self.class_names = []
            self.load_error = str(exc)
            raise

    @property
    def is_loaded(self) -> bool:
        return self.model is not None and len(self.class_names) > 0

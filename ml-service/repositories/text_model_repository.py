"""Repository responsible for loading TF-IDF + Logistic Regression pipelines once at startup."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import joblib


class TextModelRepository:
    """Loads and caches category and priority classification pipelines."""

    def __init__(self, artifacts_dir: Path) -> None:
        self.artifacts_dir = artifacts_dir
        self.category_model_path = artifacts_dir / "category_classifier.joblib"
        self.priority_model_path = artifacts_dir / "priority_classifier.joblib"
        self.category_model: Any = None
        self.priority_model: Any = None
        self.load_error: str | None = None

    def load(self) -> None:
        try:
            if not self.category_model_path.exists():
                raise FileNotFoundError(f"Category classifier not found: {self.category_model_path}")
            if not self.priority_model_path.exists():
                raise FileNotFoundError(f"Priority classifier not found: {self.priority_model_path}")

            self.category_model = joblib.load(self.category_model_path)
            self.priority_model = joblib.load(self.priority_model_path)
            self.load_error = None
        except Exception as exc:  # noqa: BLE001
            self.category_model = None
            self.priority_model = None
            self.load_error = str(exc)
            raise

    @property
    def is_loaded(self) -> bool:
        return self.category_model is not None and self.priority_model is not None

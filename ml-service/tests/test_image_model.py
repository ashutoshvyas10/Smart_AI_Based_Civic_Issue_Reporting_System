"""Phase 2 tests: dataset leakage checks, MobileNetV2 artifacts, inference, and FastAPI startup loading."""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path

ML_SERVICE_DIR = Path(__file__).resolve().parents[1]
_CACHE_DIR = ML_SERVICE_DIR / ".cache" / "keras"
_CACHE_DIR.mkdir(parents=True, exist_ok=True)
os.environ.setdefault("KERAS_HOME", str(_CACHE_DIR))
os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "2")
if str(ML_SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(ML_SERVICE_DIR))

import numpy as np
from fastapi.testclient import TestClient

from main import app  # noqa: E402
from repositories.image_model_repository import ImageModelRepository  # noqa: E402
from services.image_prediction_service import (  # noqa: E402
    ImagePredictionService,
    preprocess_image_bytes,
)

ARTIFACTS_DIR = ML_SERVICE_DIR / "artifacts"
PROCESSED_DIR = ML_SERVICE_DIR / "datasets" / "processed"
MANIFEST_PATH = PROCESSED_DIR / "split_manifest.json"
RAW_DIR = ML_SERVICE_DIR / "datasets" / "raw" / "civic_issues_roboflow"


def test_raw_dataset_preserved_and_zero_split_leakage() -> None:
    raw_images = list(RAW_DIR.rglob("*.jpg"))
    assert len(raw_images) == 462, "Original raw dataset must remain untouched (462 images)."

    assert MANIFEST_PATH.exists()
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    leakage = manifest["leakage_verification"]
    assert leakage["train_val_group_overlap"] == 0
    assert leakage["train_test_group_overlap"] == 0
    assert leakage["val_test_group_overlap"] == 0
    assert leakage["train_val_md5_overlap"] == 0
    assert leakage["train_test_md5_overlap"] == 0
    assert leakage["val_test_md5_overlap"] == 0
    assert leakage["cross_split_same_class_dhash_le_8"] == 0


def test_image_artifacts_exist_and_valid() -> None:
    required_files = [
        "mobilenetv2_model.keras",
        "image_class_names.json",
        "training_history.json",
        "image_classification_report.json",
        "image_confusion_matrix.png",
    ]
    for fname in required_files:
        path = ARTIFACTS_DIR / fname
        assert path.exists() and path.stat().st_size > 0, f"Missing or empty artifact: {fname}"

    class_names = json.loads((ARTIFACTS_DIR / "image_class_names.json").read_text(encoding="utf-8"))
    assert set(class_names) == {"Garbage", "Pothole", "Streetlight Damage", "Water Leakage"}


def test_image_preprocessing_and_invalid_input() -> None:
    sample_img = next((PROCESSED_DIR / "test").rglob("*.jpg"))
    tensor = preprocess_image_bytes(sample_img.read_bytes())
    assert tensor.shape == (1, 224, 224, 3)
    assert tensor.dtype == np.float32
    assert float(tensor.min()) >= -1.01 and float(tensor.max()) <= 1.01

    for bad_bytes in (b"", b"not-an-image-payload"):
        try:
            preprocess_image_bytes(bad_bytes)
            raise AssertionError("Expected ValueError for invalid image bytes")
        except ValueError:
            pass


def test_inference_across_all_four_categories_and_low_confidence_flag() -> None:
    repo = ImageModelRepository(ARTIFACTS_DIR)
    repo.load()
    assert repo.is_loaded

    service = ImagePredictionService(repo, confidence_threshold=0.65)
    for category in repo.class_names:
        sample_path = sorted((PROCESSED_DIR / "test" / category).glob("*.jpg"))[0]
        pred = service.predict(sample_path.read_bytes())
        assert pred["predicted_category"] in repo.class_names
        assert 0.0 <= pred["confidence"] <= 1.0
        assert set(pred["probabilities"].keys()) == set(repo.class_names)
        assert abs(sum(pred["probabilities"].values()) - 1.0) < 0.02
        assert isinstance(pred["low_confidence_warning"], bool)
        assert pred["manual_review_required"] == pred["low_confidence_warning"]

    strict_service = ImagePredictionService(repo, confidence_threshold=1.01)
    sample_path = sorted((PROCESSED_DIR / "test" / repo.class_names[0]).glob("*.jpg"))[0]
    strict_pred = strict_service.predict(sample_path.read_bytes())
    assert strict_pred["low_confidence_warning"] is True
    assert strict_pred["manual_review_required"] is True
    assert strict_pred["warning_message"] is not None


def test_fastapi_startup_loads_model_and_serves_predictions() -> None:
    with TestClient(app) as client:
        health_res = client.get("/health")
        assert health_res.status_code == 200
        health_body = health_res.json()
        assert health_body["status"] == "ok"
        assert health_body["image_model_loaded"] is True
        assert len(health_body["image_classes"]) == 4

        for category in health_body["image_classes"]:
            sample_path = sorted((PROCESSED_DIR / "test" / category).glob("*.jpg"))[0]
            with sample_path.open("rb") as f:
                res = client.post(
                    "/api/v1/predict/image",
                    files={"file": (sample_path.name, f, "image/jpeg")},
                )
            assert res.status_code == 200
            body = res.json()
            assert body["success"] is True
            assert body["data"]["predicted_category"] in health_body["image_classes"]
            assert set(body["data"]["probabilities"].keys()) == set(health_body["image_classes"])

        bad_res = client.post(
            "/api/v1/predict/image",
            files={"file": ("test.txt", b"hello", "text/plain")},
        )
        assert bad_res.status_code == 415

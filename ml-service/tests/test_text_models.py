"""Phase 3 tests: 5,000-record dataset quality, duplicates, Logistic Regression models, and FastAPI /predict/text."""

from __future__ import annotations

import json
import os
import re
import sys
from pathlib import Path

ML_SERVICE_DIR = Path(__file__).resolve().parents[1]
_CACHE_DIR = ML_SERVICE_DIR / ".cache"
(_CACHE_DIR / "keras").mkdir(parents=True, exist_ok=True)
(_CACHE_DIR / "matplotlib").mkdir(parents=True, exist_ok=True)
os.environ.setdefault("KERAS_HOME", str(_CACHE_DIR / "keras"))
os.environ.setdefault("MPLCONFIGDIR", str(_CACHE_DIR / "matplotlib"))
os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "2")
if str(ML_SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(ML_SERVICE_DIR))

import pandas as pd  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from main import app  # noqa: E402
from repositories.text_model_repository import TextModelRepository  # noqa: E402
from services.text_prediction_service import TextPredictionService  # noqa: E402
from services.text_preprocessing import normalize_multilingual_text  # noqa: E402
from training.generate_text_dataset import CATEGORY_TO_DEPARTMENT, derive_priority  # noqa: E402

DATASET_PATH = ML_SERVICE_DIR / "datasets" / "civic_complaints_5000.csv"
ARTIFACTS_DIR = ML_SERVICE_DIR / "artifacts"
METADATA_PATH = ARTIFACTS_DIR / "text_training_metadata.json"
REPORT_PATH = ARTIFACTS_DIR / "text_classification_report.json"


def test_dataset_schema_quality_consistency_and_multilingual() -> None:
    assert DATASET_PATH.exists()
    df = pd.read_csv(DATASET_PATH, encoding="utf-8")
    assert list(df.columns) == [
        "complaint_id",
        "complaint_text",
        "issue_category",
        "priority",
        "severity",
        "urgency",
        "department",
    ]
    assert len(df) == 5000
    assert int(df.isna().sum().sum()) == 0
    assert df["complaint_id"].nunique() == 5000

    assert set(df["issue_category"].unique()) == {"Pothole", "Garbage", "Water Leakage", "Streetlight Damage"}
    assert set(df["priority"].unique()) == {"Low", "Medium", "High"}
    assert set(df["severity"].unique()) == {"Minor", "Moderate", "Severe"}
    assert set(df["urgency"].unique()) == {"Low", "Medium", "High"}

    pii_phone = re.compile(r"\b\d{10,12}\b")
    pii_email = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")

    devanagari_count = 0
    for row in df.itertuples(index=False):
        assert row.priority == derive_priority(row.severity, row.urgency)
        assert row.department == CATEGORY_TO_DEPARTMENT[row.issue_category]
        assert not pii_phone.search(row.complaint_text)
        assert not pii_email.search(row.complaint_text)
        if re.search(r"[\u0900-\u097F]", row.complaint_text):
            devanagari_count += 1

    assert devanagari_count >= 1000, "Dataset must include substantial Hindi Devanagari complaints."


def test_dataset_duplicates_and_zero_split_leakage() -> None:
    df = pd.read_csv(DATASET_PATH, encoding="utf-8")
    norm = df["complaint_text"].map(normalize_multilingual_text)
    assert norm.nunique() == 5000, "All 5000 normalized complaint texts must be unique."

    assert METADATA_PATH.exists()
    meta = json.loads(METADATA_PATH.read_text(encoding="utf-8"))
    splits = meta["split_counts"]
    assert splits["train"] + splits["val"] + splits["test"] == 5000
    leakage = meta["leakage_verification"]
    for key, val in leakage.items():
        assert val == 0, f"Leakage detected for {key}: {val}"


def test_text_artifacts_exist_and_load() -> None:
    for fname in (
        "category_classifier.joblib",
        "priority_classifier.joblib",
        "text_classification_report.json",
        "text_confusion_matrix.png",
        "text_training_metadata.json",
    ):
        p = ARTIFACTS_DIR / fname
        assert p.exists() and p.stat().st_size > 0, f"Missing artifact: {fname}"

    repo = TextModelRepository(ARTIFACTS_DIR)
    repo.load()
    assert repo.is_loaded


def test_multilingual_category_priority_and_low_confidence_service() -> None:
    repo = TextModelRepository(ARTIFACTS_DIR)
    repo.load()
    service = TextPredictionService(repo, confidence_threshold=0.60)

    samples = [
        ("Massive deep pothole near school gate caused two bike accidents today.", "Pothole", "High"),
        ("सब्जी मंडी के बाहर सड़ते कचरे का विशाल ढेर लगा है जिससे बीमारी फैलने का खतरा है।", "Garbage", "High"),
        ("Gali ke pipe joint se subah paani ris raha hai, please plumber bhej dein.", "Water Leakage", "Medium"),
        ("A single dim street lamp at the quiet cul-de-sac corner needs routine bulb replacement.", "Streetlight Damage", "Low"),
    ]
    for text, expected_cat, expected_prio in samples:
        res = service.predict(text)
        assert res["predicted_category"] == expected_cat
        assert res["predicted_priority"] == expected_prio
        assert res["recommended_department"] == CATEGORY_TO_DEPARTMENT[expected_cat]
        assert 0.0 <= res["category_confidence"] <= 1.0
        assert 0.0 <= res["priority_confidence"] <= 1.0
        assert abs(sum(res["category_probabilities"].values()) - 1.0) < 0.02
        assert abs(sum(res["priority_probabilities"].values()) - 1.0) < 0.02

    strict_service = TextPredictionService(repo, confidence_threshold=1.01)
    flagged = strict_service.predict("Deep pothole near bus stand causing traffic jam.")
    assert flagged["low_confidence_warning"] is True
    assert flagged["manual_review_required"] is True
    assert flagged["warning_message"] is not None


def test_fastapi_predict_text_endpoint_and_validation() -> None:
    with TestClient(app) as client:
        health = client.get("/health")
        assert health.status_code == 200
        assert health.json()["text_models_loaded"] is True

        res = client.post(
            "/api/v1/predict/text",
            json={"complaint_text": "Main water supply pipe burst near Sector 7, flooding homes since morning!"},
        )
        assert res.status_code == 200
        body = res.json()
        assert body["success"] is True
        data = body["data"]
        for key in (
            "predicted_category",
            "predicted_priority",
            "category_confidence",
            "priority_confidence",
            "category_probabilities",
            "priority_probabilities",
            "recommended_department",
            "manual_review_required",
        ):
            assert key in data
        assert data["predicted_category"] == "Water Leakage"
        assert data["recommended_department"] == "Water Supply Department"

        # Invalid inputs
        for bad_payload in (
            {"complaint_text": ""},
            {"complaint_text": "   "},
            {"complaint_text": "!!!"},
            {},
        ):
            bad_res = client.post("/api/v1/predict/text", json=bad_payload)
            assert bad_res.status_code in (400, 422)

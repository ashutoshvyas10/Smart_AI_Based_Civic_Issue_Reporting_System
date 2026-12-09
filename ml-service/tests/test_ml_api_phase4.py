"""Phase 4 comprehensive API tests for image, text, combined fusion, errors, and model-load failures."""

from __future__ import annotations

import os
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

from fastapi.testclient import TestClient  # noqa: E402

from main import app, create_app  # noqa: E402
from services.combined_prediction_service import CombinedPredictionService  # noqa: E402
from services.image_prediction_service import ImagePredictionService  # noqa: E402
from services.text_prediction_service import TextPredictionService  # noqa: E402

TEST_IMAGES_DIR = ML_SERVICE_DIR / "datasets" / "processed" / "test"


def _pick_confident_pothole_image() -> Path:
    # Return first test pothole image (test evaluation showed 100% recall on Pothole)
    return sorted((TEST_IMAGES_DIR / "Pothole").glob("*.jpg"))[0]


def _pick_confident_garbage_image() -> Path:
    return sorted((TEST_IMAGES_DIR / "Garbage").glob("*.jpg"))[0]


def test_health_and_v1_health_endpoints() -> None:
    with TestClient(app) as client:
        for route in ("/health", "/api/v1/health"):
            res = client.get(route)
            assert res.status_code == 200
            assert "X-Request-ID" in res.headers
            body = res.json()
            assert body["status"] == "ok"
            assert body["image_model_loaded"] is True
            assert body["text_models_loaded"] is True
            assert set(body["image_classes"]) == {"Garbage", "Pothole", "Streetlight Damage", "Water Leakage"}


def test_combined_prediction_agreement_and_disagreement() -> None:
    pothole_img = _pick_confident_pothole_image()
    garbage_img = _pick_confident_garbage_image()

    with TestClient(app) as client:
        # 1. Agreement case: Pothole image + Pothole text
        with pothole_img.open("rb") as f:
            agree_res = client.post(
                "/api/v1/predict/combined",
                data={
                    "complaint_text": (
                        "Huge deep pothole in the middle of Sector 7 road causing two-wheeler "
                        "accidents and ambulance delays since yesterday."
                    )
                },
                files={"file": (pothole_img.name, f, "image/jpeg")},
            )
        assert agree_res.status_code == 200
        agree_data = agree_res.json()["data"]
        assert agree_data["image_predicted_category"] == "Pothole"
        assert agree_data["text_predicted_category"] == "Pothole"
        assert agree_data["agreement_status"] == "agreed"
        assert agree_data["models_agree"] is True
        assert agree_data["conflict_status"] == "none"
        assert agree_data["text_predicted_priority"] in {"Low", "Medium", "High"}

        # If both confidences exceed thresholds, verified and routed
        if not agree_data["manual_review_required"]:
            assert agree_data["classification_verified"] is True
            assert agree_data["final_category"] == "Pothole"
            assert agree_data["recommended_department"] == "Roads and Public Works Department"

        # 2. Disagreement case: Garbage image + Streetlight Damage text
        with garbage_img.open("rb") as f:
            disagree_res = client.post(
                "/api/v1/predict/combined",
                data={
                    "complaint_text": (
                        "All 12 streetlights along the isolated highway stretch are completely dead "
                        "leaving pitch darkness and sparking wires."
                    )
                },
                files={"file": (garbage_img.name, f, "image/jpeg")},
            )
        assert disagree_res.status_code == 200
        disagree_data = disagree_res.json()["data"]
        assert disagree_data["image_predicted_category"] != disagree_data["text_predicted_category"]
        assert disagree_data["agreement_status"] == "disagreed"
        assert disagree_data["models_agree"] is False
        assert disagree_data["conflict_status"] == "category_disagreement"
        assert disagree_data["classification_verified"] is False
        assert disagree_data["manual_review_required"] is True
        assert "category_disagreement" in disagree_data["manual_review_reasons"]
        assert disagree_data["final_category"] is None
        assert disagree_data["recommended_department"] == "Manual Review Required"
        assert "from_image" in disagree_data["candidate_departments"]
        assert "from_text" in disagree_data["candidate_departments"]


def test_combined_low_confidence_never_marks_verified() -> None:
    pothole_img = _pick_confident_pothole_image()
    with TestClient(app):
        img_repo = app.state.image_model_repository
        txt_repo = app.state.text_model_repository
        strict_combined = CombinedPredictionService(
            image_service=ImagePredictionService(img_repo, confidence_threshold=1.01),
            text_service=TextPredictionService(txt_repo, confidence_threshold=1.01),
        )
        res = strict_combined.predict(
            "Deep pothole near school gate causing traffic jam.",
            pothole_img.read_bytes(),
        )
        assert res["models_agree"] is True
        assert res["classification_verified"] is False
        assert res["manual_review_required"] is True
        assert "low_image_confidence" in res["manual_review_reasons"]
        assert "low_text_confidence" in res["manual_review_reasons"]
        assert res["final_category"] is None
        assert res["recommended_department"] == "Manual Review Required"


def test_invalid_inputs_and_missing_fields_error_responses() -> None:
    pothole_img = _pick_confident_pothole_image()
    with TestClient(app) as client:
        # Corrupt JPEG bytes
        bad_img = client.post(
            "/api/v1/predict/image",
            files={"file": ("corrupt.jpg", b"not-real-jpeg-bytes", "image/jpeg")},
        )
        assert bad_img.status_code == 400
        assert bad_img.json()["success"] is False
        assert bad_img.json()["error"]["code"] == "INVALID_INPUT"

        # Empty file
        empty_img = client.post(
            "/api/v1/predict/image",
            files={"file": ("empty.jpg", b"", "image/jpeg")},
        )
        assert empty_img.status_code == 400
        assert empty_img.json()["error"]["code"] == "INVALID_INPUT"

        # Unsupported MIME
        bad_mime = client.post(
            "/api/v1/predict/image",
            files={"file": ("doc.pdf", b"%PDF-1.4", "application/pdf")},
        )
        assert bad_mime.status_code == 415
        assert bad_mime.json()["error"]["code"] == "UNSUPPORTED_MEDIA_TYPE"

        # Oversized payload (>5MB)
        oversized = client.post(
            "/api/v1/predict/image",
            files={"file": ("big.jpg", b"x" * (5 * 1024 * 1024 + 10), "image/jpeg")},
        )
        assert oversized.status_code == 413
        assert oversized.json()["error"]["code"] == "PAYLOAD_TOO_LARGE"

        # Combined: empty text
        with pothole_img.open("rb") as f:
            empty_txt_combined = client.post(
                "/api/v1/predict/combined",
                data={"complaint_text": "   "},
                files={"file": (pothole_img.name, f, "image/jpeg")},
            )
        assert empty_txt_combined.status_code == 400
        assert empty_txt_combined.json()["error"]["code"] == "INVALID_INPUT"

        # Combined: missing image
        missing_img = client.post(
            "/api/v1/predict/combined",
            data={"complaint_text": "Deep pothole near railway crossing."},
        )
        assert missing_img.status_code == 422
        assert missing_img.json()["error"]["code"] == "VALIDATION_ERROR"

        # Combined: missing text
        with pothole_img.open("rb") as f:
            missing_txt = client.post(
                "/api/v1/predict/combined",
                files={"file": (pothole_img.name, f, "image/jpeg")},
            )
        assert missing_txt.status_code == 422
        assert missing_txt.json()["error"]["code"] == "VALIDATION_ERROR"


def test_model_loading_failure_returns_degraded_health_and_503(tmp_path: Path) -> None:
    broken_app = create_app(artifacts_dir=tmp_path)
    pothole_img = _pick_confident_pothole_image()

    with TestClient(broken_app) as client:
        health = client.get("/api/v1/health")
        assert health.status_code == 200
        h_body = health.json()
        assert h_body["status"] == "degraded"
        assert h_body["image_model_loaded"] is False
        assert h_body["text_models_loaded"] is False
        assert h_body["errors"]["image_model"] is not None
        assert h_body["errors"]["text_models"] is not None

        with pothole_img.open("rb") as f:
            img_res = client.post(
                "/api/v1/predict/image",
                files={"file": (pothole_img.name, f, "image/jpeg")},
            )
        assert img_res.status_code == 503
        assert img_res.json()["error"]["code"] == "MODEL_UNAVAILABLE"

        txt_res = client.post(
            "/api/v1/predict/text",
            json={"complaint_text": "Deep pothole near bus stand causing traffic jam."},
        )
        assert txt_res.status_code == 503
        assert txt_res.json()["error"]["code"] == "MODEL_UNAVAILABLE"

        with pothole_img.open("rb") as f:
            comb_res = client.post(
                "/api/v1/predict/combined",
                data={"complaint_text": "Deep pothole near bus stand causing traffic jam."},
                files={"file": (pothole_img.name, f, "image/jpeg")},
            )
        assert comb_res.status_code == 503
        assert comb_res.json()["error"]["code"] == "MODEL_UNAVAILABLE"

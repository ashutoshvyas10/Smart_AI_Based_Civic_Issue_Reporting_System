"""Live Uvicorn server probe exercising real HTTP requests across all Phase 4 endpoints."""

from __future__ import annotations

import json
import os
import subprocess
import sys
import time
from pathlib import Path

import httpx

ML_SERVICE_DIR = Path(__file__).resolve().parents[1]
TEST_IMAGES_DIR = ML_SERVICE_DIR / "datasets" / "processed" / "test"
PORT = 8019
BASE_URL = f"http://127.0.0.1:{PORT}"


def wait_for_health(client: httpx.Client, timeout_s: float = 45.0) -> dict:
    deadline = time.time() + timeout_s
    while time.time() < deadline:
        try:
            r = client.get(f"{BASE_URL}/api/v1/health", timeout=3.0)
            if r.status_code == 200:
                return r.json()
        except Exception:  # noqa: BLE001
            pass
        time.sleep(0.5)
    raise TimeoutError("Uvicorn server did not become healthy in time.")


def main() -> None:
    env = os.environ.copy()
    env["PYTHONPATH"] = str(ML_SERVICE_DIR)

    proc = subprocess.Popen(
        [sys.executable, "-m", "uvicorn", "main:app", "--host", "127.0.0.1", "--port", str(PORT)],
        cwd=str(ML_SERVICE_DIR),
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
    )

    try:
        with httpx.Client(timeout=20.0) as client:
            health = wait_for_health(client)
            print("=== LIVE /api/v1/health ===")
            print(json.dumps(health, indent=2))
            assert health["status"] == "ok"
            assert health["image_model_loaded"] is True
            assert health["text_models_loaded"] is True

            pothole_img = sorted((TEST_IMAGES_DIR / "Pothole").glob("*.jpg"))[0]
            garbage_img = sorted((TEST_IMAGES_DIR / "Garbage").glob("*.jpg"))[0]

            # 1. Image-only
            with pothole_img.open("rb") as f:
                r_img = client.post(
                    f"{BASE_URL}/api/v1/predict/image",
                    files={"file": (pothole_img.name, f, "image/jpeg")},
                )
            print("=== LIVE /api/v1/predict/image ===")
            print(r_img.status_code, json.dumps(r_img.json(), indent=2))
            assert r_img.status_code == 200

            # 2. Text-only
            r_txt = client.post(
                f"{BASE_URL}/api/v1/predict/text",
                json={"complaint_text": "सब्जी मंडी के बाहर सड़ते कचरे का विशाल ढेर लगा है जिससे बीमारी फैलने का खतरा है।"},
            )
            print("=== LIVE /api/v1/predict/text ===")
            print(r_txt.status_code, json.dumps(r_txt.json(), indent=2, ensure_ascii=False))
            assert r_txt.status_code == 200

            # 3. Combined Agreement
            with pothole_img.open("rb") as f:
                r_agree = client.post(
                    f"{BASE_URL}/api/v1/predict/combined",
                    data={
                        "complaint_text": (
                            "Deep crater-like pothole near Ward 12 main road causing two-wheelers "
                            "to skid since yesterday."
                        )
                    },
                    files={"file": (pothole_img.name, f, "image/jpeg")},
                )
            print("=== LIVE /api/v1/predict/combined (AGREEMENT) ===")
            print(r_agree.status_code, json.dumps(r_agree.json(), indent=2))
            assert r_agree.status_code == 200
            assert r_agree.json()["data"]["agreement_status"] == "agreed"

            # 4. Combined Disagreement
            with garbage_img.open("rb") as f:
                r_disagree = client.post(
                    f"{BASE_URL}/api/v1/predict/combined",
                    data={
                        "complaint_text": (
                            "Main water supply pipeline burst wide open flooding houses "
                            "near Sector 7 chowk since morning."
                        )
                    },
                    files={"file": (garbage_img.name, f, "image/jpeg")},
                )
            print("=== LIVE /api/v1/predict/combined (DISAGREEMENT) ===")
            print(r_disagree.status_code, json.dumps(r_disagree.json(), indent=2))
            assert r_disagree.status_code == 200
            assert r_disagree.json()["data"]["agreement_status"] == "disagreed"
            assert r_disagree.json()["data"]["manual_review_required"] is True

            # 5. Error test (empty text)
            r_err = client.post(
                f"{BASE_URL}/api/v1/predict/text",
                json={"complaint_text": "   "},
            )
            print("=== LIVE /api/v1/predict/text (INVALID INPUT) ===")
            print(r_err.status_code, json.dumps(r_err.json(), indent=2))
            assert r_err.status_code == 422

            print("ALL LIVE UVICORN PROBES PASSED!")
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=10)
        except subprocess.TimeoutExpired:
            proc.kill()


if __name__ == "__main__":
    main()

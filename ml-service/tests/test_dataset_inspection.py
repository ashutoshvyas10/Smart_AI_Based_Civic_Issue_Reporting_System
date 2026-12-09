"""Phase 1 verification tests for workspace layout and raw image dataset inspection."""

from __future__ import annotations

import json
import sys
import unittest
from pathlib import Path

ML_SERVICE_DIR = Path(__file__).resolve().parents[1]
PROJECT_ROOT = ML_SERVICE_DIR.parent
if str(ML_SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(ML_SERVICE_DIR))

from training.inspect_image_dataset import RAW_DATASET_DIR, REPORT_PATH, inspect_dataset  # noqa: E402


class TestPhase1WorkspaceAndDataset(unittest.TestCase):
    def test_required_project_directories_exist(self) -> None:
        expected_dirs = [
            "frontend/src/app",
            "frontend/src/components",
            "frontend/src/lib",
            "backend/src/config",
            "backend/src/routes",
            "backend/src/middleware",
            "backend/src/handlers",
            "backend/src/services",
            "backend/src/repositories",
            "backend/src/models",
            "backend/src/validators",
            "backend/src/utils",
            "backend/src/constants",
            "ml-service/routers",
            "ml-service/middleware",
            "ml-service/handlers",
            "ml-service/services",
            "ml-service/repositories",
            "ml-service/training",
            "ml-service/artifacts",
            "ml-service/datasets/raw/civic_issues_roboflow",
            "ml-service/datasets/processed",
            "ml-service/tests",
        ]
        for rel in expected_dirs:
            self.assertTrue((PROJECT_ROOT / rel).is_dir(), f"Missing directory: {rel}")

    def test_raw_image_dataset_integrity(self) -> None:
        self.assertTrue(RAW_DATASET_DIR.exists())
        report = inspect_dataset(RAW_DATASET_DIR)
        self.assertEqual(report["total_images"], 462)
        self.assertEqual(report["corrupt_images_count"], 0)
        self.assertEqual(
            report["class_counts"],
            {
                "broken streetlights": 127,
                "garbage": 115,
                "potholes": 119,
                "water pipe leakage": 101,
            },
        )
        self.assertEqual(report["split_counts"], {"test": 19, "train": 404, "valid": 39})
        self.assertEqual(report["unique_roboflow_source_groups_total"], 193)

        self.assertTrue(REPORT_PATH.exists(), "inspection_report.json must exist")
        saved = json.loads(REPORT_PATH.read_text(encoding="utf-8"))
        self.assertEqual(saved["total_images"], report["total_images"])


if __name__ == "__main__":
    unittest.main()

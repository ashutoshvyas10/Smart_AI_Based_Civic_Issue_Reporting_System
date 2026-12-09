"""Inspect raw Roboflow civic issues image dataset for integrity, splits, and duplicates."""

from __future__ import annotations

import collections
import hashlib
import json
import re
from pathlib import Path
from typing import Any

from PIL import Image

RAW_DATASET_DIR = Path(__file__).resolve().parents[1] / "datasets" / "raw" / "civic_issues_roboflow"
REPORT_PATH = Path(__file__).resolve().parents[1] / "datasets" / "raw" / "inspection_report.json"

IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}


def compute_dhash(image: Image.Image, hash_size: int = 8) -> int:
    """Compute 64-bit difference hash (dHash) for near-duplicate detection."""
    gray = image.convert("L").resize((hash_size + 1, hash_size), Image.Resampling.LANCZOS)
    pixels = list(gray.getdata())
    bits = 0
    for row in range(hash_size):
        row_offset = row * (hash_size + 1)
        for col in range(hash_size):
            bits = (bits << 1) | (1 if pixels[row_offset + col] > pixels[row_offset + col + 1] else 0)
    return bits


def hamming_distance(h1: int, h2: int) -> int:
    return (h1 ^ h2).bit_count()


def extract_roboflow_base_name(filename: str) -> str:
    """Strip Roboflow `.rf.<hash>.<ext>` suffix to identify augmented siblings."""
    return re.sub(r"\.rf\.[a-f0-9]+\.[^.]+$", "", filename, flags=re.IGNORECASE)


def inspect_dataset(dataset_dir: Path = RAW_DATASET_DIR) -> dict[str, Any]:
    if not dataset_dir.exists():
        raise FileNotFoundError(f"Raw dataset directory not found: {dataset_dir}")

    split_counts: collections.Counter[str] = collections.Counter()
    class_counts: collections.Counter[str] = collections.Counter()
    split_class_counts: dict[str, dict[str, int]] = collections.defaultdict(lambda: collections.defaultdict(int))
    color_modes: collections.Counter[str] = collections.Counter()
    dimensions: collections.Counter[str] = collections.Counter()
    extensions: collections.Counter[str] = collections.Counter()

    corrupt_files: list[dict[str, str]] = []
    md5_groups: dict[str, list[str]] = collections.defaultdict(list)
    dhash_groups: dict[int, list[str]] = collections.defaultdict(list)
    base_name_groups: dict[str, list[dict[str, str]]] = collections.defaultdict(list)
    image_records: list[dict[str, Any]] = []

    for split_dir in sorted(p for p in dataset_dir.iterdir() if p.is_dir()):
        split_name = split_dir.name
        for class_dir in sorted(p for p in split_dir.iterdir() if p.is_dir()):
            class_name = class_dir.name
            for file_path in sorted(p for p in class_dir.iterdir() if p.is_file()):
                ext = file_path.suffix.lower()
                if ext not in IMAGE_EXTENSIONS:
                    continue

                rel_path = file_path.relative_to(dataset_dir).as_posix()
                split_counts[split_name] += 1
                class_counts[class_name] += 1
                split_class_counts[split_name][class_name] += 1
                extensions[ext] += 1

                raw_bytes = file_path.read_bytes()
                md5_hex = hashlib.md5(raw_bytes).hexdigest()
                md5_groups[md5_hex].append(rel_path)

                base_name = extract_roboflow_base_name(file_path.name)
                group_key = f"{class_name}::{base_name}"
                base_name_groups[group_key].append({"split": split_name, "path": rel_path})

                try:
                    with Image.open(file_path) as img:
                        img.verify()
                    with Image.open(file_path) as img_loaded:
                        color_modes[img_loaded.mode] += 1
                        dimensions[f"{img_loaded.width}x{img_loaded.height}"] += 1
                        dhash_val = compute_dhash(img_loaded)
                        dhash_groups[dhash_val].append(rel_path)
                        image_records.append(
                            {
                                "path": rel_path,
                                "split": split_name,
                                "class": class_name,
                                "base_group": group_key,
                                "md5": md5_hex,
                                "dhash": dhash_val,
                            }
                        )
                except Exception as exc:  # noqa: BLE001
                    corrupt_files.append({"path": rel_path, "error": str(exc)})

    exact_md5_duplicates = [paths for paths in md5_groups.values() if len(paths) > 1]
    exact_dhash_duplicates = [paths for paths in dhash_groups.values() if len(paths) > 1]

    near_duplicate_pairs: list[dict[str, Any]] = []
    near_threshold = 6
    for i in range(len(image_records)):
        rec_a = image_records[i]
        for j in range(i + 1, len(image_records)):
            rec_b = image_records[j]
            dist = hamming_distance(rec_a["dhash"], rec_b["dhash"])
            if 0 < dist <= near_threshold:
                near_duplicate_pairs.append(
                    {
                        "distance": dist,
                        "file_a": rec_a["path"],
                        "file_b": rec_b["path"],
                        "same_class": rec_a["class"] == rec_b["class"],
                        "cross_split": rec_a["split"] != rec_b["split"],
                    }
                )

    cross_split_base_overlaps = [
        {"group": key, "splits": sorted({item["split"] for item in items})}
        for key, items in base_name_groups.items()
        if len({item["split"] for item in items}) > 1
    ]

    unique_base_by_class: collections.Counter[str] = collections.Counter()
    for key in base_name_groups:
        cls_name = key.split("::", 1)[0]
        unique_base_by_class[cls_name] += 1

    report: dict[str, Any] = {
        "dataset_dir": str(dataset_dir),
        "total_images": sum(split_counts.values()),
        "split_counts": dict(sorted(split_counts.items())),
        "class_counts": dict(sorted(class_counts.items())),
        "split_class_counts": {k: dict(sorted(v.items())) for k, v in sorted(split_class_counts.items())},
        "extensions": dict(extensions),
        "color_modes": dict(color_modes),
        "dimensions": dict(dimensions),
        "corrupt_images_count": len(corrupt_files),
        "corrupt_images": corrupt_files,
        "exact_md5_duplicate_groups_count": len(exact_md5_duplicates),
        "exact_md5_duplicate_groups": exact_md5_duplicates,
        "exact_dhash_duplicate_groups_count": len(exact_dhash_duplicates),
        "near_duplicate_pairs_hamming_1_to_6_count": len(near_duplicate_pairs),
        "cross_split_near_duplicate_pairs_count": sum(1 for p in near_duplicate_pairs if p["cross_split"]),
        "unique_roboflow_source_groups_total": len(base_name_groups),
        "unique_roboflow_source_groups_by_class": dict(sorted(unique_base_by_class.items())),
        "cross_split_base_name_overlaps_count": len(cross_split_base_overlaps),
        "recommendations": [
            "Original test split has only 19 images (only 2 for broken streetlights), which is too small for reliable evaluation.",
            "Dataset contains augmented Roboflow siblings sharing source base names and identical/near-identical perceptual hashes.",
            "Phase 2 must group images by source cluster (MD5, dHash <= 6, and Roboflow base name) BEFORE performing a stratified 70/15/15 split so zero augmented siblings leak across train/val/test.",
        ],
    }
    return report


def main() -> None:
    report = inspect_dataset()
    REPORT_PATH.parent.mkdir(parents=True, exist_ok=True)
    REPORT_PATH.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(f"Inspection report saved to: {REPORT_PATH}")
    print(f"Total images: {report['total_images']}")
    print(f"Splits: {report['split_counts']}")
    print(f"Classes: {report['class_counts']}")
    print(f"Corrupt images: {report['corrupt_images_count']}")
    print(f"Exact MD5 duplicate groups: {report['exact_md5_duplicate_groups_count']}")
    print(f"Exact dHash duplicate groups: {report['exact_dhash_duplicate_groups_count']}")
    print(f"Near-duplicate pairs (dHash 1..6): {report['near_duplicate_pairs_hamming_1_to_6_count']}")
    print(f"Unique Roboflow source groups: {report['unique_roboflow_source_groups_total']}")


if __name__ == "__main__":
    main()

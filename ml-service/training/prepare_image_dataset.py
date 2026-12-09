"""Prepare leakage-free, class-stratified 70/15/15 image dataset from raw Roboflow export.

Preserves `ml-service/datasets/raw/civic_issues_roboflow` untouched and writes
processed RGB 224x224 images to `ml-service/datasets/processed/{train,val,test}/<category>/`.
"""

from __future__ import annotations

import collections
import hashlib
import json
import re
import shutil
from pathlib import Path
from typing import Any

import imagehash
import numpy as np
from PIL import Image, ImageOps
from sklearn.model_selection import StratifiedShuffleSplit

ML_SERVICE_DIR = Path(__file__).resolve().parents[1]
RAW_DATASET_DIR = ML_SERVICE_DIR / "datasets" / "raw" / "civic_issues_roboflow"
PROCESSED_DATASET_DIR = ML_SERVICE_DIR / "datasets" / "processed"
MANIFEST_PATH = PROCESSED_DATASET_DIR / "split_manifest.json"

RAW_TO_CANONICAL_CLASS = {
    "broken streetlights": "Streetlight Damage",
    "garbage": "Garbage",
    "potholes": "Pothole",
    "water pipe leakage": "Water Leakage",
}

TARGET_SIZE = (224, 224)
NEAR_DUPLICATE_DHASH_THRESHOLD = 8
RANDOM_SEED = 42
TRAIN_RATIO = 0.70
VAL_RATIO = 0.15
TEST_RATIO = 0.15
MIN_GROUPS_PER_CLASS_REQUIRED = 10


def extract_roboflow_base_name(filename: str) -> str:
    """Strip Roboflow `.rf.<hash>.<ext>` suffix to identify augmented siblings."""
    return re.sub(r"\.rf\.[a-f0-9]+\.[^.]+$", "", filename, flags=re.IGNORECASE)


class UnionFind:
    """Disjoint-set structure for transitive source-image clustering."""

    def __init__(self, n: int) -> None:
        self.parent = list(range(n))

    def find(self, x: int) -> int:
        while self.parent[x] != x:
            self.parent[x] = self.parent[self.parent[x]]
            x = self.parent[x]
        return x

    def union(self, a: int, b: int) -> None:
        ra, rb = self.find(a), self.find(b)
        if ra != rb:
            self.parent[rb] = ra


def prepare_dataset(
    raw_dir: Path = RAW_DATASET_DIR,
    processed_dir: Path = PROCESSED_DATASET_DIR,
    seed: int = RANDOM_SEED,
) -> dict[str, Any]:
    if not raw_dir.exists():
        raise FileNotFoundError(f"Raw dataset directory not found: {raw_dir}")

    # Step 1: Load and validate all raw images without modifying raw_dir
    raw_records: list[dict[str, Any]] = []
    corrupt_files: list[dict[str, str]] = []
    seen_md5: dict[str, str] = {}
    dropped_exact_md5: list[dict[str, str]] = []

    for split_dir in sorted(p for p in raw_dir.iterdir() if p.is_dir()):
        for class_dir in sorted(p for p in split_dir.iterdir() if p.is_dir()):
            raw_cls = class_dir.name.strip().lower()
            if raw_cls not in RAW_TO_CANONICAL_CLASS:
                raise ValueError(f"Unexpected class folder '{class_dir.name}' in {split_dir.name}")
            canonical_cls = RAW_TO_CANONICAL_CLASS[raw_cls]

            for img_path in sorted(p for p in class_dir.iterdir() if p.is_file()):
                if img_path.suffix.lower() not in {".jpg", ".jpeg", ".png", ".webp", ".bmp"}:
                    continue
                rel_path = img_path.relative_to(raw_dir).as_posix()
                raw_bytes = img_path.read_bytes()
                md5_hex = hashlib.md5(raw_bytes).hexdigest()

                try:
                    with Image.open(img_path) as im:
                        im.verify()
                    with Image.open(img_path) as im_loaded:
                        rgb_im = im_loaded.convert("RGB")
                        dhash_normal = imagehash.dhash(rgb_im, hash_size=8)
                        dhash_flipped = imagehash.dhash(ImageOps.mirror(rgb_im), hash_size=8)
                except Exception as exc:  # noqa: BLE001
                    corrupt_files.append({"path": rel_path, "error": str(exc)})
                    continue

                if md5_hex in seen_md5:
                    dropped_exact_md5.append(
                        {
                            "dropped": rel_path,
                            "kept": seen_md5[md5_hex],
                            "md5": md5_hex,
                            "class": canonical_cls,
                        }
                    )
                    continue
                seen_md5[md5_hex] = rel_path

                raw_records.append(
                    {
                        "abs_path": img_path,
                        "rel_path": rel_path,
                        "original_split": split_dir.name,
                        "canonical_class": canonical_cls,
                        "base_name": extract_roboflow_base_name(img_path.name),
                        "md5": md5_hex,
                        "dhash": dhash_normal,
                        "dhash_flipped": dhash_flipped,
                    }
                )

    # Step 2: Build documented source-image clusters (same-class base name OR dHash <= threshold)
    n = len(raw_records)
    uf = UnionFind(n)

    base_index: dict[tuple[str, str], int] = {}
    for idx, rec in enumerate(raw_records):
        key = (rec["canonical_class"], rec["base_name"])
        if key in base_index:
            uf.union(base_index[key], idx)
        else:
            base_index[key] = idx

    near_dup_merges: list[dict[str, Any]] = []
    for i in range(n):
        rec_a = raw_records[i]
        for j in range(i + 1, n):
            rec_b = raw_records[j]
            # Never merge across different civic issue classes
            if rec_a["canonical_class"] != rec_b["canonical_class"]:
                continue
            dist = min(
                rec_a["dhash"] - rec_b["dhash"],
                rec_a["dhash"] - rec_b["dhash_flipped"],
            )
            if dist <= NEAR_DUPLICATE_DHASH_THRESHOLD:
                if uf.find(i) != uf.find(j):
                    near_dup_merges.append(
                        {
                            "file_a": rec_a["rel_path"],
                            "file_b": rec_b["rel_path"],
                            "class": rec_a["canonical_class"],
                            "dhash_distance": int(dist),
                        }
                    )
                uf.union(i, j)

    clusters_map: dict[int, list[dict[str, Any]]] = collections.defaultdict(list)
    for idx, rec in enumerate(raw_records):
        root = uf.find(idx)
        clusters_map[root].append(rec)

    clusters = []
    for cluster_idx, (root_id, members) in enumerate(sorted(clusters_map.items(), key=lambda kv: kv[1][0]["rel_path"])):
        classes_in_cluster = {m["canonical_class"] for m in members}
        if len(classes_in_cluster) != 1:
            raise RuntimeError(f"Cluster {cluster_idx} spans multiple classes: {classes_in_cluster}")
        cls_name = next(iter(classes_in_cluster))
        group_id = f"grp_{cluster_idx:03d}"
        for m in members:
            m["group_id"] = group_id
        clusters.append(
            {
                "group_id": group_id,
                "class": cls_name,
                "members": sorted(members, key=lambda x: x["rel_path"]),
            }
        )

    # Step 3: Validate stratified split feasibility
    group_counts_by_class = collections.Counter(c["class"] for c in clusters)
    for cls_name, count in group_counts_by_class.items():
        if count < MIN_GROUPS_PER_CLASS_REQUIRED:
            raise ValueError(
                f"Class '{cls_name}' has only {count} unique source groups; "
                f"at least {MIN_GROUPS_PER_CLASS_REQUIRED} required for 70/15/15 split."
            )

    # Step 4: Stratified 70 / 15 / 15 split on unique source-image clusters
    group_indices = np.arange(len(clusters))
    group_labels = np.array([c["class"] for c in clusters])

    sss_train = StratifiedShuffleSplit(n_splits=1, test_size=(VAL_RATIO + TEST_RATIO), random_state=seed)
    train_idx, temp_idx = next(sss_train.split(group_indices, group_labels))

    temp_labels = group_labels[temp_idx]
    val_relative_ratio = TEST_RATIO / (VAL_RATIO + TEST_RATIO)
    sss_val_test = StratifiedShuffleSplit(n_splits=1, test_size=val_relative_ratio, random_state=seed)
    val_sub_idx, test_sub_idx = next(sss_val_test.split(temp_idx, temp_labels))

    val_idx = temp_idx[val_sub_idx]
    test_idx = temp_idx[test_sub_idx]

    split_assignments = {}
    for idx in train_idx:
        split_assignments[clusters[int(idx)]["group_id"]] = "train"
    for idx in val_idx:
        split_assignments[clusters[int(idx)]["group_id"]] = "val"
    for idx in test_idx:
        split_assignments[clusters[int(idx)]["group_id"]] = "test"

    # Step 5: Materialize processed dataset cleanly (preserve raw_dir untouched)
    for split_name in ("train", "val", "test"):
        split_path = processed_dir / split_name
        if split_path.exists():
            shutil.rmtree(split_path)
        for canonical_cls in RAW_TO_CANONICAL_CLASS.values():
            (split_path / canonical_cls).mkdir(parents=True, exist_ok=True)

    split_image_counts: dict[str, dict[str, int]] = {
        "train": collections.Counter(),
        "val": collections.Counter(),
        "test": collections.Counter(),
    }
    split_group_counts: dict[str, dict[str, int]] = {
        "train": collections.Counter(),
        "val": collections.Counter(),
        "test": collections.Counter(),
    }
    manifest_records: list[dict[str, Any]] = []

    for cluster in clusters:
        split_name = split_assignments[cluster["group_id"]]
        split_group_counts[split_name][cluster["class"]] += 1

        for member_idx, rec in enumerate(cluster["members"]):
            dest_name = f"{cluster['group_id']}_{member_idx:02d}_{rec['abs_path'].name}"
            dest_path = processed_dir / split_name / rec["canonical_class"] / dest_name
            with Image.open(rec["abs_path"]) as im:
                rgb_resized = im.convert("RGB").resize(TARGET_SIZE, Image.Resampling.LANCZOS)
                rgb_resized.save(dest_path, format="JPEG", quality=95)

            split_image_counts[split_name][rec["canonical_class"]] += 1
            manifest_records.append(
                {
                    "processed_path": dest_path.relative_to(processed_dir).as_posix(),
                    "raw_path": rec["rel_path"],
                    "split": split_name,
                    "class": rec["canonical_class"],
                    "group_id": cluster["group_id"],
                    "md5": rec["md5"],
                    "dhash": str(rec["dhash"]),
                }
            )

    # Step 6: Rigorous cross-split leakage verification
    groups_by_split: dict[str, set[str]] = collections.defaultdict(set)
    md5_by_split: dict[str, set[str]] = collections.defaultdict(set)
    records_by_split: dict[str, list[dict[str, Any]]] = collections.defaultdict(list)
    for rec in raw_records:
        sp = split_assignments[rec["group_id"]]
        groups_by_split[sp].add(rec["group_id"])
        md5_by_split[sp].add(rec["md5"])
        records_by_split[sp].append(rec)

    cross_split_dhash_le_8 = 0
    for s1, s2 in (("train", "val"), ("train", "test"), ("val", "test")):
        for r1 in records_by_split[s1]:
            for r2 in records_by_split[s2]:
                if r1["canonical_class"] == r2["canonical_class"]:
                    dist = min(r1["dhash"] - r2["dhash"], r1["dhash"] - r2["dhash_flipped"])
                    if dist <= NEAR_DUPLICATE_DHASH_THRESHOLD:
                        cross_split_dhash_le_8 += 1

    leakage_checks = {
        "train_val_group_overlap": len(groups_by_split["train"] & groups_by_split["val"]),
        "train_test_group_overlap": len(groups_by_split["train"] & groups_by_split["test"]),
        "val_test_group_overlap": len(groups_by_split["val"] & groups_by_split["test"]),
        "train_val_md5_overlap": len(md5_by_split["train"] & md5_by_split["val"]),
        "train_test_md5_overlap": len(md5_by_split["train"] & md5_by_split["test"]),
        "val_test_md5_overlap": len(md5_by_split["val"] & md5_by_split["test"]),
        "cross_split_same_class_dhash_le_8": cross_split_dhash_le_8,
    }

    for check_name, val in leakage_checks.items():
        if val != 0:
            raise RuntimeError(f"Leakage check failed: {check_name}={val}")

    manifest: dict[str, Any] = {
        "random_seed": seed,
        "target_ratios": {"train": TRAIN_RATIO, "val": VAL_RATIO, "test": TEST_RATIO},
        "grouping_criteria": {
            "exact_md5_deduplication": "Dropped exact byte-identical duplicates (kept deterministic first file).",
            "source_group_rules": [
                "Same canonical class AND identical Roboflow source base filename (stripping .rf.<hash>.<ext>).",
                f"Same canonical class AND 64-bit dHash (normal or horizontally mirrored) Hamming distance <= {NEAR_DUPLICATE_DHASH_THRESHOLD}.",
            ],
            "cross_class_merging_prevented": True,
        },
        "raw_total_images": len(raw_records) + len(dropped_exact_md5),
        "corrupt_images_count": len(corrupt_files),
        "dropped_exact_md5_count": len(dropped_exact_md5),
        "dropped_exact_md5": dropped_exact_md5,
        "cross_base_near_duplicate_merges": near_dup_merges,
        "processed_total_images": len(manifest_records),
        "total_unique_source_groups": len(clusters),
        "group_counts_by_class": dict(sorted(group_counts_by_class.items())),
        "split_image_totals": {sp: sum(cnt.values()) for sp, cnt in split_image_counts.items()},
        "split_image_counts_by_class": {sp: dict(sorted(cnt.items())) for sp, cnt in split_image_counts.items()},
        "split_group_totals": {sp: sum(cnt.values()) for sp, cnt in split_group_counts.items()},
        "split_group_counts_by_class": {sp: dict(sorted(cnt.items())) for sp, cnt in split_group_counts.items()},
        "leakage_verification": leakage_checks,
        "dataset_limitations": [
            "After deduplicating exact MD5 copies and grouping Roboflow-augmented siblings, the dataset has 193 unique source image groups (43 to 51 per class) totaling 460 unique-MD5 images.",
            "Val and test splits contain ~29 unique source groups (~65-75 images including Roboflow variants); evaluation reports both full test split metrics and 1-image-per-group deduplicated test metrics.",
        ],
        "records": manifest_records,
    }

    MANIFEST_PATH.parent.mkdir(parents=True, exist_ok=True)
    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    return manifest


def main() -> None:
    manifest = prepare_dataset()
    print(f"Manifest saved to: {MANIFEST_PATH}")
    print(f"Processed total images: {manifest['processed_total_images']} (dropped MD5 dups: {manifest['dropped_exact_md5_count']})")
    print(f"Unique source groups: {manifest['total_unique_source_groups']}")
    print(f"Split image totals: {manifest['split_image_totals']}")
    print(f"Split image counts by class: {manifest['split_image_counts_by_class']}")
    print(f"Split group totals: {manifest['split_group_totals']}")
    print(f"Leakage checks: {manifest['leakage_verification']}")


if __name__ == "__main__":
    main()

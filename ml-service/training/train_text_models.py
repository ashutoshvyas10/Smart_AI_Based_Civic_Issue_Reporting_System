"""Train and evaluate multilingual TF-IDF + Logistic Regression models for category and priority."""

from __future__ import annotations

import collections
import json
from pathlib import Path
from typing import Any

import joblib
import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import seaborn as sns
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    classification_report,
    confusion_matrix,
    f1_score,
    precision_recall_fscore_support,
)
from sklearn.model_selection import StratifiedShuffleSplit
from sklearn.pipeline import FeatureUnion, Pipeline

from services.text_preprocessing import (
    MULTILINGUAL_TOKEN_PATTERN,
    normalize_multilingual_text,
)
from training.generate_text_dataset import (
    CATEGORY_TO_DEPARTMENT,
    derive_priority,
)

ML_SERVICE_DIR = Path(__file__).resolve().parents[1]
DATASET_PATH = ML_SERVICE_DIR / "datasets" / "civic_complaints_5000.csv"
ARTIFACTS_DIR = ML_SERVICE_DIR / "artifacts"

CATEGORY_MODEL_PATH = ARTIFACTS_DIR / "category_classifier.joblib"
PRIORITY_MODEL_PATH = ARTIFACTS_DIR / "priority_classifier.joblib"
TEXT_REPORT_PATH = ARTIFACTS_DIR / "text_classification_report.json"
TEXT_CONFUSION_MATRIX_PATH = ARTIFACTS_DIR / "text_confusion_matrix.png"
TEXT_METADATA_PATH = ARTIFACTS_DIR / "text_training_metadata.json"

RANDOM_SEED = 42
NEAR_DUP_COSINE_THRESHOLD = 0.85


class UnionFind:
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


def validate_dataset_df(df: pd.DataFrame) -> dict[str, Any]:
    required_cols = [
        "complaint_id",
        "complaint_text",
        "issue_category",
        "priority",
        "severity",
        "urgency",
        "department",
    ]
    missing_cols = [c for c in required_cols if c not in df.columns]
    if missing_cols:
        raise ValueError(f"Missing required columns: {missing_cols}")

    if len(df) != 5000:
        raise ValueError(f"Expected 5000 records, found {len(df)}")
    if df[required_cols].isna().any().any():
        raise ValueError("Dataset contains null/missing values")
    if df["complaint_id"].nunique() != len(df):
        raise ValueError("Duplicate complaint_id values found")

    norm_texts = df["complaint_text"].map(normalize_multilingual_text)
    if (norm_texts.str.len() < 10).any():
        raise ValueError("Dataset contains empty or too-short complaint texts")
    if norm_texts.nunique() != len(df):
        raise ValueError("Dataset contains duplicate normalized complaint texts")

    for row in df.itertuples(index=False):
        expected_priority = derive_priority(row.severity, row.urgency)
        if row.priority != expected_priority:
            raise ValueError(
                f"Inconsistent priority for {row.complaint_id}: got {row.priority}, expected {expected_priority}"
            )
        expected_dept = CATEGORY_TO_DEPARTMENT.get(row.issue_category)
        if row.department != expected_dept:
            raise ValueError(
                f"Inconsistent department for {row.complaint_id}: got {row.department}, expected {expected_dept}"
            )

    return {
        "row_count": int(len(df)),
        "unique_ids": int(df["complaint_id"].nunique()),
        "unique_normalized_texts": int(norm_texts.nunique()),
        "missing_values": 0,
    }


def cluster_near_duplicates(texts: list[str], threshold: float = NEAR_DUP_COSINE_THRESHOLD) -> tuple[list[int], int]:
    """Identify any near-duplicate pairs (TF-IDF cosine >= threshold) so clusters never split."""
    vec = TfidfVectorizer(
        preprocessor=normalize_multilingual_text,
        token_pattern=MULTILINGUAL_TOKEN_PATTERN,
        ngram_range=(1, 2),
        min_df=2,
    )
    mat = vec.fit_transform(texts)
    sim = (mat @ mat.T).toarray()
    np.fill_diagonal(sim, 0.0)
    rows, cols = np.where(sim >= threshold)
    uf = UnionFind(len(texts))
    pair_count = 0
    for r, c in zip(rows.tolist(), cols.tolist()):
        if r < c:
            uf.union(r, c)
            pair_count += 1
    group_ids = [uf.find(i) for i in range(len(texts))]
    return group_ids, pair_count


def stratified_group_split(
    df: pd.DataFrame,
    group_ids: list[int],
    seed: int = RANDOM_SEED,
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Split 70/15/15 stratified on (issue_category, priority) while keeping clusters intact."""
    df = df.copy()
    df["_group"] = group_ids
    df["_strat_key"] = df["issue_category"] + "||" + df["priority"]

    # Map each unique group to its majority strat_key and member indices
    group_to_indices: dict[int, list[int]] = collections.defaultdict(list)
    for idx, gid in enumerate(group_ids):
        group_to_indices[gid].append(idx)

    unique_groups = sorted(group_to_indices.keys())
    group_strat_labels = [
        collections.Counter(df.loc[group_to_indices[gid], "_strat_key"]).most_common(1)[0][0]
        for gid in unique_groups
    ]

    g_arr = np.arange(len(unique_groups))
    y_arr = np.array(group_strat_labels)

    sss1 = StratifiedShuffleSplit(n_splits=1, test_size=0.30, random_state=seed)
    tr_g, temp_g = next(sss1.split(g_arr, y_arr))

    sss2 = StratifiedShuffleSplit(n_splits=1, test_size=0.50, random_state=seed)
    val_sub_g, test_sub_g = next(sss2.split(temp_g, y_arr[temp_g]))
    val_g = temp_g[val_sub_g]
    test_g = temp_g[test_sub_g]

    def expand(g_indices: np.ndarray) -> np.ndarray:
        out: list[int] = []
        for gi in g_indices:
            out.extend(group_to_indices[unique_groups[int(gi)]])
        return np.array(sorted(out), dtype=np.int64)

    return expand(tr_g), expand(val_g), expand(test_g)


def build_text_pipeline(C: float = 1.0, class_weight: str | None = None, min_df: int = 2) -> Pipeline:
    """Create independent multilingual TF-IDF (word + char_wb) + LogisticRegression pipeline."""
    features = FeatureUnion(
        transformer_list=[
            (
                "word_tfidf",
                TfidfVectorizer(
                    preprocessor=normalize_multilingual_text,
                    token_pattern=MULTILINGUAL_TOKEN_PATTERN,
                    ngram_range=(1, 2),
                    min_df=min_df,
                    max_features=20000,
                    sublinear_tf=True,
                ),
            ),
            (
                "char_tfidf",
                TfidfVectorizer(
                    preprocessor=normalize_multilingual_text,
                    analyzer="char_wb",
                    ngram_range=(3, 5),
                    min_df=min_df,
                    max_features=25000,
                    sublinear_tf=True,
                ),
            ),
        ]
    )
    clf = LogisticRegression(
        C=C,
        class_weight=class_weight,
        max_iter=2000,
        random_state=RANDOM_SEED,
    )
    return Pipeline([("features", features), ("clf", clf)])


def tune_on_validation(
    X_train: pd.Series,
    y_train: pd.Series,
    X_val: pd.Series,
    y_val: pd.Series,
    label_name: str,
) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    trials: list[dict[str, Any]] = []
    best_score = -1.0
    best_params: dict[str, Any] = {}

    for C in (0.25, 0.5, 1.0, 2.0, 4.0):
        for class_weight in (None, "balanced"):
            for min_df in (2, 3):
                pipe = build_text_pipeline(C=C, class_weight=class_weight, min_df=min_df)
                pipe.fit(X_train, y_train)
                val_preds = pipe.predict(X_val)
                val_acc = float(accuracy_score(y_val, val_preds))
                val_f1 = float(f1_score(y_val, val_preds, average="macro", zero_division=0))
                trial = {
                    "C": C,
                    "class_weight": class_weight,
                    "min_df": min_df,
                    "val_accuracy": round(val_acc, 4),
                    "val_macro_f1": round(val_f1, 4),
                }
                trials.append(trial)
                if val_f1 > best_score:
                    best_score = val_f1
                    best_params = {"C": C, "class_weight": class_weight, "min_df": min_df}

    print(f"[{label_name}] Best validation macro-F1={best_score:.4f} with params={best_params}")
    return best_params, trials


def evaluate_classifier(
    model: Pipeline,
    X_test: pd.Series,
    y_test: pd.Series,
    labels: list[str],
) -> dict[str, Any]:
    y_pred = model.predict(X_test)
    acc = float(accuracy_score(y_test, y_pred))
    macro_p, macro_r, macro_f1, _ = precision_recall_fscore_support(
        y_test, y_pred, labels=labels, average="macro", zero_division=0
    )
    weighted_p, weighted_r, weighted_f1, _ = precision_recall_fscore_support(
        y_test, y_pred, labels=labels, average="weighted", zero_division=0
    )
    cls_rep = classification_report(
        y_test,
        y_pred,
        labels=labels,
        output_dict=True,
        zero_division=0,
    )
    cm = confusion_matrix(y_test, y_pred, labels=labels)
    return {
        "num_samples": int(len(y_test)),
        "labels": labels,
        "accuracy": round(acc, 4),
        "macro_precision": round(float(macro_p), 4),
        "macro_recall": round(float(macro_r), 4),
        "macro_f1": round(float(macro_f1), 4),
        "weighted_precision": round(float(weighted_p), 4),
        "weighted_recall": round(float(weighted_r), 4),
        "weighted_f1": round(float(weighted_f1), 4),
        "per_class": cls_rep,
        "confusion_matrix": cm.tolist(),
    }


def save_combined_confusion_matrices(
    cat_eval: dict[str, Any],
    prio_eval: dict[str, Any],
    output_path: Path,
) -> None:
    fig, axes = plt.subplots(1, 2, figsize=(15, 6))

    sns.heatmap(
        np.array(cat_eval["confusion_matrix"]),
        annot=True,
        fmt="d",
        cmap="Blues",
        xticklabels=cat_eval["labels"],
        yticklabels=cat_eval["labels"],
        ax=axes[0],
    )
    axes[0].set_title(f"Category Classifier Test CM (Acc: {cat_eval['accuracy']:.2%})")
    axes[0].set_ylabel("Actual Category")
    axes[0].set_xlabel("Predicted Category")
    axes[0].tick_params(axis="x", rotation=20)

    sns.heatmap(
        np.array(prio_eval["confusion_matrix"]),
        annot=True,
        fmt="d",
        cmap="Greens",
        xticklabels=prio_eval["labels"],
        yticklabels=prio_eval["labels"],
        ax=axes[1],
    )
    axes[1].set_title(f"Priority Classifier Test CM (Acc: {prio_eval['accuracy']:.2%})")
    axes[1].set_ylabel("Actual Priority")
    axes[1].set_xlabel("Predicted Priority")

    plt.tight_layout()
    plt.savefig(output_path, dpi=180)
    plt.close(fig)


def train_and_evaluate() -> dict[str, Any]:
    ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
    df = pd.read_csv(DATASET_PATH, encoding="utf-8")
    validation_stats = validate_dataset_df(df)

    texts = df["complaint_text"].tolist()
    group_ids, near_dup_pairs = cluster_near_duplicates(texts, threshold=NEAR_DUP_COSINE_THRESHOLD)
    train_idx, val_idx, test_idx = stratified_group_split(df, group_ids, seed=RANDOM_SEED)

    # Verify zero text & group leakage across splits
    norm_series = df["complaint_text"].map(normalize_multilingual_text)
    tr_texts, va_texts, te_texts = set(norm_series.iloc[train_idx]), set(norm_series.iloc[val_idx]), set(norm_series.iloc[test_idx])
    tr_grps, va_grps, te_grps = set(np.array(group_ids)[train_idx]), set(np.array(group_ids)[val_idx]), set(np.array(group_ids)[test_idx])
    leakage_checks = {
        "train_val_text_overlap": len(tr_texts & va_texts),
        "train_test_text_overlap": len(tr_texts & te_texts),
        "val_test_text_overlap": len(va_texts & te_texts),
        "train_val_cluster_overlap": len(tr_grps & va_grps),
        "train_test_cluster_overlap": len(tr_grps & te_grps),
        "val_test_cluster_overlap": len(va_grps & te_grps),
    }
    for k, v in leakage_checks.items():
        if v != 0:
            raise RuntimeError(f"Split leakage check failed: {k}={v}")

    X_train = df.iloc[train_idx]["complaint_text"]
    X_val = df.iloc[val_idx]["complaint_text"]
    X_test = df.iloc[test_idx]["complaint_text"]
    X_train_val = pd.concat([X_train, X_val], axis=0)

    # 1. Category Classifier
    y_cat_train = df.iloc[train_idx]["issue_category"]
    y_cat_val = df.iloc[val_idx]["issue_category"]
    y_cat_test = df.iloc[test_idx]["issue_category"]
    y_cat_train_val = pd.concat([y_cat_train, y_cat_val], axis=0)

    cat_best_params, cat_trials = tune_on_validation(X_train, y_cat_train, X_val, y_cat_val, "Category")
    cat_model = build_text_pipeline(**cat_best_params)
    cat_model.fit(X_train_val, y_cat_train_val)
    cat_labels = ["Garbage", "Pothole", "Streetlight Damage", "Water Leakage"]
    cat_eval = evaluate_classifier(cat_model, X_test, y_cat_test, cat_labels)

    # 2. Priority Classifier
    y_prio_train = df.iloc[train_idx]["priority"]
    y_prio_val = df.iloc[val_idx]["priority"]
    y_prio_test = df.iloc[test_idx]["priority"]
    y_prio_train_val = pd.concat([y_prio_train, y_prio_val], axis=0)

    prio_best_params, prio_trials = tune_on_validation(X_train, y_prio_train, X_val, y_prio_val, "Priority")
    prio_model = build_text_pipeline(**prio_best_params)
    prio_model.fit(X_train_val, y_prio_train_val)
    prio_labels = ["Low", "Medium", "High"]
    prio_eval = evaluate_classifier(prio_model, X_test, y_prio_test, prio_labels)

    # Save artifacts
    joblib.dump(cat_model, CATEGORY_MODEL_PATH)
    joblib.dump(prio_model, PRIORITY_MODEL_PATH)

    report = {
        "disclaimer": (
            "Metrics below are measured on the held-out test split of our synthetic 5,000-record dataset "
            "and do not substitute for field evaluation on real municipal complaints."
        ),
        "category_classifier": {
            "best_hyperparameters": cat_best_params,
            "test_evaluation": cat_eval,
        },
        "priority_classifier": {
            "best_hyperparameters": prio_best_params,
            "test_evaluation": prio_eval,
        },
    }
    TEXT_REPORT_PATH.write_text(json.dumps(report, indent=2), encoding="utf-8")

    metadata = {
        "dataset_path": str(DATASET_PATH),
        "dataset_validation": validation_stats,
        "near_duplicate_cosine_threshold": NEAR_DUP_COSINE_THRESHOLD,
        "near_duplicate_pairs_detected": near_dup_pairs,
        "unique_clusters": len(set(group_ids)),
        "split_counts": {
            "train": int(len(train_idx)),
            "val": int(len(val_idx)),
            "test": int(len(test_idx)),
        },
        "split_category_distribution": {
            "train": df.iloc[train_idx]["issue_category"].value_counts().to_dict(),
            "val": df.iloc[val_idx]["issue_category"].value_counts().to_dict(),
            "test": df.iloc[test_idx]["issue_category"].value_counts().to_dict(),
        },
        "split_priority_distribution": {
            "train": df.iloc[train_idx]["priority"].value_counts().to_dict(),
            "val": df.iloc[val_idx]["priority"].value_counts().to_dict(),
            "test": df.iloc[test_idx]["priority"].value_counts().to_dict(),
        },
        "leakage_verification": leakage_checks,
        "category_tuning_trials": cat_trials,
        "priority_tuning_trials": prio_trials,
        "category_labels": cat_labels,
        "priority_labels": prio_labels,
    }
    TEXT_METADATA_PATH.write_text(json.dumps(metadata, indent=2), encoding="utf-8")
    save_combined_confusion_matrices(cat_eval, prio_eval, TEXT_CONFUSION_MATRIX_PATH)

    print("=== Category Classifier Test Evaluation ===")
    print(json.dumps(cat_eval, indent=2))
    print("=== Priority Classifier Test Evaluation ===")
    print(json.dumps(prio_eval, indent=2))
    return report


if __name__ == "__main__":
    train_and_evaluate()

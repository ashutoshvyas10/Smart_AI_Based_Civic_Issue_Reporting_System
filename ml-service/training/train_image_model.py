"""Train and evaluate MobileNetV2 transfer learning classifier on processed civic issues dataset."""

from __future__ import annotations

import collections
import json
import os
from pathlib import Path
from typing import Any

os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "2")
_ML_ROOT = Path(__file__).resolve().parents[1]
_CACHE_DIR = _ML_ROOT / ".cache"
(_CACHE_DIR / "keras").mkdir(parents=True, exist_ok=True)
(_CACHE_DIR / "matplotlib").mkdir(parents=True, exist_ok=True)
os.environ.setdefault("KERAS_HOME", str(_CACHE_DIR / "keras"))
os.environ.setdefault("MPLCONFIGDIR", str(_CACHE_DIR / "matplotlib"))

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import seaborn as sns
import tensorflow as tf
from PIL import Image
from sklearn.metrics import (
    accuracy_score,
    classification_report,
    confusion_matrix,
    precision_recall_fscore_support,
)

ML_SERVICE_DIR = Path(__file__).resolve().parents[1]
PROCESSED_DIR = ML_SERVICE_DIR / "datasets" / "processed"
MANIFEST_PATH = PROCESSED_DIR / "split_manifest.json"
ARTIFACTS_DIR = ML_SERVICE_DIR / "artifacts"

MODEL_PATH = ARTIFACTS_DIR / "mobilenetv2_model.keras"
CLASS_NAMES_PATH = ARTIFACTS_DIR / "image_class_names.json"
HISTORY_PATH = ARTIFACTS_DIR / "training_history.json"
REPORT_PATH = ARTIFACTS_DIR / "image_classification_report.json"
CONFUSION_MATRIX_PATH = ARTIFACTS_DIR / "image_confusion_matrix.png"

IMAGE_SIZE = (224, 224)
BATCH_SIZE = 16
SEED = 42
STAGE1_EPOCHS = 18
STAGE2_EPOCHS = 15


def set_reproducibility(seed: int = SEED) -> None:
    np.random.seed(seed)
    tf.keras.utils.set_random_seed(seed)


def build_datasets(
    processed_dir: Path = PROCESSED_DIR,
) -> tuple[tf.data.Dataset, tf.data.Dataset, tf.data.Dataset, list[str], dict[int, float]]:
    train_raw = tf.keras.utils.image_dataset_from_directory(
        processed_dir / "train",
        label_mode="int",
        image_size=IMAGE_SIZE,
        batch_size=BATCH_SIZE,
        shuffle=True,
        seed=SEED,
    )
    class_names: list[str] = list(train_raw.class_names)

    val_raw = tf.keras.utils.image_dataset_from_directory(
        processed_dir / "val",
        label_mode="int",
        class_names=class_names,
        image_size=IMAGE_SIZE,
        batch_size=BATCH_SIZE,
        shuffle=False,
    )
    test_raw = tf.keras.utils.image_dataset_from_directory(
        processed_dir / "test",
        label_mode="int",
        class_names=class_names,
        image_size=IMAGE_SIZE,
        batch_size=BATCH_SIZE,
        shuffle=False,
    )

    # Compute balanced class weights from training directory counts
    train_counts: list[int] = []
    for cls_name in class_names:
        cls_files = list((processed_dir / "train" / cls_name).glob("*.jpg"))
        train_counts.append(len(cls_files))
    total_train = sum(train_counts)
    num_classes = len(class_names)
    class_weights = {
        idx: float(total_train / (num_classes * count))
        for idx, count in enumerate(train_counts)
    }

    # Augmentation applied ONLY to training data
    data_augmentation = tf.keras.Sequential(
        [
            tf.keras.layers.RandomFlip("horizontal", seed=SEED),
            tf.keras.layers.RandomRotation(0.10, seed=SEED),
            tf.keras.layers.RandomZoom(0.10, seed=SEED),
            tf.keras.layers.RandomContrast(0.15, seed=SEED),
        ],
        name="train_augmentation",
    )

    preprocess_fn = tf.keras.applications.mobilenet_v2.preprocess_input

    autotune = tf.data.AUTOTUNE
    train_ds = (
        train_raw.cache()
        .map(
            lambda x, y: (preprocess_fn(data_augmentation(x, training=True)), y),
            num_parallel_calls=autotune,
        )
        .prefetch(autotune)
    )
    val_ds = (
        val_raw.map(
            lambda x, y: (preprocess_fn(tf.cast(x, tf.float32)), y),
            num_parallel_calls=autotune,
        )
        .cache()
        .prefetch(autotune)
    )
    test_ds = (
        test_raw.map(
            lambda x, y: (preprocess_fn(tf.cast(x, tf.float32)), y),
            num_parallel_calls=autotune,
        )
        .prefetch(autotune)
    )
    return train_ds, val_ds, test_ds, class_names, class_weights


def build_mobilenetv2_model(num_classes: int) -> tuple[tf.keras.Model, tf.keras.Model]:
    base_model = tf.keras.applications.MobileNetV2(
        input_shape=(224, 224, 3),
        include_top=False,
        weights="imagenet",
        pooling="avg",
    )
    base_model.trainable = False

    inputs = tf.keras.Input(shape=(224, 224, 3), name="image_input")
    features = base_model(inputs, training=False)
    x = tf.keras.layers.Dropout(0.35, name="head_dropout_1")(features)
    x = tf.keras.layers.Dense(128, activation="relu", name="head_dense")(x)
    x = tf.keras.layers.Dropout(0.25, name="head_dropout_2")(x)
    outputs = tf.keras.layers.Dense(num_classes, activation="softmax", name="category_probs")(x)
    model = tf.keras.Model(inputs=inputs, outputs=outputs, name="civic_mobilenetv2")
    return model, base_model


def load_preprocessed_image(path: Path) -> np.ndarray:
    with Image.open(path) as img:
        rgb = img.convert("RGB").resize(IMAGE_SIZE, Image.Resampling.LANCZOS)
        arr = np.asarray(rgb, dtype=np.float32)
    return tf.keras.applications.mobilenet_v2.preprocess_input(arr)


def compute_metrics_bundle(
    y_true: np.ndarray,
    y_pred: np.ndarray,
    class_names: list[str],
) -> dict[str, Any]:
    acc = float(accuracy_score(y_true, y_pred))
    macro_p, macro_r, macro_f1, _ = precision_recall_fscore_support(
        y_true, y_pred, average="macro", zero_division=0
    )
    weighted_p, weighted_r, weighted_f1, _ = precision_recall_fscore_support(
        y_true, y_pred, average="weighted", zero_division=0
    )
    cls_rep = classification_report(
        y_true,
        y_pred,
        target_names=class_names,
        output_dict=True,
        zero_division=0,
    )
    cm = confusion_matrix(y_true, y_pred, labels=list(range(len(class_names))))
    return {
        "num_samples": int(len(y_true)),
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


def save_confusion_matrix_plot(
    cm: list[list[int]],
    class_names: list[str],
    output_path: Path,
    accuracy: float,
) -> None:
    plt.figure(figsize=(8, 6))
    sns.heatmap(
        np.array(cm),
        annot=True,
        fmt="d",
        cmap="Blues",
        xticklabels=class_names,
        yticklabels=class_names,
    )
    plt.title(f"MobileNetV2 Test Confusion Matrix (Accuracy: {accuracy:.2%})")
    plt.ylabel("Actual Category")
    plt.xlabel("Predicted Category")
    plt.xticks(rotation=20, ha="right")
    plt.yticks(rotation=0)
    plt.tight_layout()
    plt.savefig(output_path, dpi=180)
    plt.close()


def evaluate_on_test_set(
    model: tf.keras.Model,
    class_names: list[str],
    processed_dir: Path = PROCESSED_DIR,
    manifest_path: Path = MANIFEST_PATH,
) -> dict[str, Any]:
    class_to_idx = {name: idx for idx, name in enumerate(class_names)}

    # Gather deterministic test file paths
    test_items: list[tuple[Path, int, str]] = []
    for cls_name in class_names:
        cls_dir = processed_dir / "test" / cls_name
        for p in sorted(cls_dir.glob("*.jpg")):
            rel = p.relative_to(processed_dir).as_posix()
            test_items.append((p, class_to_idx[cls_name], rel))

    x_test = np.stack([load_preprocessed_image(p) for p, _, _ in test_items], axis=0)
    y_true = np.array([lbl for _, lbl, _ in test_items], dtype=np.int64)
    probs = model.predict(x_test, batch_size=BATCH_SIZE, verbose=0)
    y_pred = np.argmax(probs, axis=1)

    full_metrics = compute_metrics_bundle(y_true, y_pred, class_names)

    # Also compute 1-representative-image-per-source-group test evaluation
    unique_group_metrics: dict[str, Any] = {}
    if manifest_path.exists():
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        path_to_group = {r["processed_path"]: r["group_id"] for r in manifest["records"]}
        seen_groups: set[str] = set()
        sel_indices: list[int] = []
        for idx, (_, _, rel) in enumerate(test_items):
            gid = path_to_group.get(rel, rel)
            if gid not in seen_groups:
                seen_groups.add(gid)
                sel_indices.append(idx)
        unique_group_metrics = compute_metrics_bundle(
            y_true[sel_indices], y_pred[sel_indices], class_names
        )

    return {
        "class_names": class_names,
        "full_test_evaluation": full_metrics,
        "unique_group_test_evaluation": unique_group_metrics,
    }


def train_and_evaluate() -> dict[str, Any]:
    set_reproducibility()
    ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)

    train_ds, val_ds, _test_ds, class_names, class_weights = build_datasets()
    model, base_model = build_mobilenetv2_model(num_classes=len(class_names))

    # Stage 1: Train classification head with frozen MobileNetV2 backbone
    model.compile(
        optimizer=tf.keras.optimizers.Adam(learning_rate=1e-3),
        loss="sparse_categorical_crossentropy",
        metrics=["accuracy"],
    )

    stage1_callbacks = [
        tf.keras.callbacks.EarlyStopping(
            monitor="val_loss",
            patience=5,
            restore_best_weights=True,
            verbose=1,
        ),
        tf.keras.callbacks.ReduceLROnPlateau(
            monitor="val_loss",
            factor=0.5,
            patience=2,
            min_lr=1e-6,
            verbose=1,
        ),
        tf.keras.callbacks.ModelCheckpoint(
            filepath=str(MODEL_PATH),
            monitor="val_loss",
            save_best_only=True,
            verbose=1,
        ),
    ]

    print("=== Stage 1: Feature Extraction (Frozen MobileNetV2) ===")
    hist1 = model.fit(
        train_ds,
        validation_data=val_ds,
        epochs=STAGE1_EPOCHS,
        class_weight=class_weights,
        callbacks=stage1_callbacks,
        verbose=2,
    )

    # Stage 2: Fine-tune top MobileNetV2 layers while keeping BatchNorm frozen
    base_model.trainable = True
    fine_tune_from = len(base_model.layers) - 35
    for idx, layer in enumerate(base_model.layers):
        if idx < fine_tune_from or isinstance(layer, tf.keras.layers.BatchNormalization):
            layer.trainable = False
        else:
            layer.trainable = True

    model.compile(
        optimizer=tf.keras.optimizers.Adam(learning_rate=5e-5),
        loss="sparse_categorical_crossentropy",
        metrics=["accuracy"],
    )

    best_stage1_val_loss = float(min(hist1.history["val_loss"]))
    stage2_callbacks = [
        tf.keras.callbacks.EarlyStopping(
            monitor="val_loss",
            patience=5,
            restore_best_weights=True,
            verbose=1,
        ),
        tf.keras.callbacks.ReduceLROnPlateau(
            monitor="val_loss",
            factor=0.5,
            patience=2,
            min_lr=1e-7,
            verbose=1,
        ),
        tf.keras.callbacks.ModelCheckpoint(
            filepath=str(MODEL_PATH),
            monitor="val_loss",
            save_best_only=True,
            initial_value_threshold=best_stage1_val_loss,
            verbose=1,
        ),
    ]

    print("=== Stage 2: Fine-Tuning Top MobileNetV2 Layers ===")
    hist2 = model.fit(
        train_ds,
        validation_data=val_ds,
        epochs=STAGE2_EPOCHS,
        class_weight=class_weights,
        callbacks=stage2_callbacks,
        verbose=2,
    )

    # Save class names
    CLASS_NAMES_PATH.write_text(json.dumps(class_names, indent=2), encoding="utf-8")

    # Combine & save training history
    history_payload = {
        "stage1": {k: [float(v) for v in vals] for k, vals in hist1.history.items()},
        "stage2": {k: [float(v) for v in vals] for k, vals in hist2.history.items()},
        "combined": {
            "loss": [float(v) for v in hist1.history["loss"] + hist2.history["loss"]],
            "accuracy": [float(v) for v in hist1.history["accuracy"] + hist2.history["accuracy"]],
            "val_loss": [float(v) for v in hist1.history["val_loss"] + hist2.history["val_loss"]],
            "val_accuracy": [float(v) for v in hist1.history["val_accuracy"] + hist2.history["val_accuracy"]],
        },
        "best_val_loss": float(min(hist1.history["val_loss"] + hist2.history["val_loss"])),
        "best_val_accuracy": float(max(hist1.history["val_accuracy"] + hist2.history["val_accuracy"])),
    }
    HISTORY_PATH.write_text(json.dumps(history_payload, indent=2), encoding="utf-8")

    # Reload best checkpointed model from disk and evaluate on untouched test set
    best_model = tf.keras.models.load_model(MODEL_PATH)
    eval_report = evaluate_on_test_set(best_model, class_names)
    eval_report["training_summary"] = {
        "stage1_epochs_ran": len(hist1.history["loss"]),
        "stage2_epochs_ran": len(hist2.history["loss"]),
        "best_val_loss": round(history_payload["best_val_loss"], 4),
        "best_val_accuracy": round(history_payload["best_val_accuracy"], 4),
        "final_train_loss": round(history_payload["combined"]["loss"][-1], 4),
        "final_train_accuracy": round(history_payload["combined"]["accuracy"][-1], 4),
    }

    REPORT_PATH.write_text(json.dumps(eval_report, indent=2), encoding="utf-8")
    save_confusion_matrix_plot(
        eval_report["full_test_evaluation"]["confusion_matrix"],
        class_names,
        CONFUSION_MATRIX_PATH,
        eval_report["full_test_evaluation"]["accuracy"],
    )

    print("=== Evaluation on Untouched Test Set ===")
    print(json.dumps(eval_report["full_test_evaluation"], indent=2))
    print("=== Unique-Group Deduplicated Test Evaluation ===")
    print(json.dumps(eval_report["unique_group_test_evaluation"], indent=2))
    return eval_report


if __name__ == "__main__":
    train_and_evaluate()

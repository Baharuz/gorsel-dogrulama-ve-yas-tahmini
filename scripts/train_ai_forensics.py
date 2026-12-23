"""CIFAKE (veya real/fake) veri setiyle iki AI sahtecilik algoritmasını eğitir ve karşılaştırır.

Kullanım:
    python scripts/train_ai_forensics.py --data-dir data/cifake --max-per-class 2000
"""
from __future__ import annotations

import argparse
import json
import random
import sys
import time
from pathlib import Path

import joblib
import numpy as np
from PIL import Image, ImageOps
from sklearn.ensemble import HistGradientBoostingClassifier, RandomForestClassifier
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)
from sklearn.model_selection import train_test_split

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from app.ai_forensics import (
    ANALYSIS_SIZE,
    DEFAULT_MODEL_DIR,
    SPATIAL_MODEL_FILENAME,
    SPECTRAL_MODEL_FILENAME,
    extract_spatial_residual_features,
    extract_spectral_features,
)

IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}


def collect_image_paths(data_dir: Path, max_per_class: int, seed: int) -> tuple[list[Path], list[int]]:
    """Klasör içindeki REAL/real (0) ve FAKE/fake (1) görsellerini dengeli toplar."""
    real_paths: list[Path] = []
    fake_paths: list[Path] = []

    for path in data_dir.rglob("*"):
        if not path.is_file() or path.suffix.lower() not in IMAGE_EXTS:
            continue
        parent_name = path.parent.name.lower()
        if parent_name in {"real", "natural", "authentic"}:
            real_paths.append(path)
        elif parent_name in {"fake", "ai", "synthetic", "generated"}:
            fake_paths.append(path)

    if not real_paths or not fake_paths:
        raise FileNotFoundError(
            f"'{data_dir}' altında REAL ve FAKE (veya real/fake) klasörlerinde görsel bulunamadı."
        )

    rng = random.Random(seed)
    rng.shuffle(real_paths)
    rng.shuffle(fake_paths)

    limit = min(len(real_paths), len(fake_paths), max_per_class)
    selected_real = real_paths[:limit]
    selected_fake = fake_paths[:limit]

    paths = selected_real + selected_fake
    labels = [0] * limit + [1] * limit
    return paths, labels


def build_feature_matrices(paths: list[Path]) -> tuple[np.ndarray, np.ndarray, list[int]]:
    """Her görsel için hem frekans (Algo 1) hem gürültü artığı (Algo 2) özniteliklerini çıkarır."""
    spectral_rows: list[np.ndarray] = []
    spatial_rows: list[np.ndarray] = []
    valid_indices: list[int] = []

    total = len(paths)
    for idx, img_path in enumerate(paths, start=1):
        try:
            with Image.open(img_path) as img:
                img.seek(0)
                rgb = ImageOps.exif_transpose(img).convert("RGB").resize(
                    ANALYSIS_SIZE, Image.Resampling.BICUBIC
                )
            f_spec = np.nan_to_num(extract_spectral_features(rgb), nan=0.0, posinf=0.0, neginf=0.0)
            f_spat = np.nan_to_num(extract_spatial_residual_features(rgb), nan=0.0, posinf=0.0, neginf=0.0)
            spectral_rows.append(f_spec)
            spatial_rows.append(f_spat)
            valid_indices.append(idx - 1)
        except Exception as exc:  # noqa: BLE001
            print(f"[Uyarı] Atlandı ({img_path.name}): {exc}")

        if idx % 250 == 0 or idx == total:
            print(f"Öznitelik çıkarımı: {idx}/{total}")

    return np.vstack(spectral_rows), np.vstack(spatial_rows), valid_indices


def tune_threshold(y_val: np.ndarray, probs_val: np.ndarray) -> float:
    """Validasyon kümesinde F1 skorunu maksimize eden karar eşiğini seçer."""
    best_t = 0.50
    best_f1 = -1.0
    for t in np.linspace(0.30, 0.70, 41):
        preds = (probs_val >= t).astype(int)
        score = f1_score(y_val, preds, zero_division=0)
        if score > best_f1:
            best_f1 = score
            best_t = float(round(t, 2))
    return best_t


def evaluate_model(model, x_test: np.ndarray, y_test: np.ndarray, threshold: float) -> dict:
    """Aynı test kümesi üzerinde tüm başarı metriklerini ve çıkarım süresini ölçer."""
    t0 = time.perf_counter()
    probs = model.predict_proba(x_test)[:, 1]
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    preds = (probs >= threshold).astype(int)
    tn, fp, fn, tp = confusion_matrix(y_test, preds).ravel()

    return {
        "threshold": threshold,
        "accuracy": round(float(accuracy_score(y_test, preds)), 4),
        "precision": round(float(precision_score(y_test, preds, zero_division=0)), 4),
        "recall": round(float(recall_score(y_test, preds, zero_division=0)), 4),
        "f1_score": round(float(f1_score(y_test, preds, zero_division=0)), 4),
        "roc_auc": round(float(roc_auc_score(y_test, probs)), 4),
        "confusion_matrix": {"tn": int(tn), "fp": int(fp), "fn": int(fn), "tp": int(tp)},
        "avg_inference_ms_per_image": round(elapsed_ms / len(y_test), 4),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="AI Sahtecilik Tespiti Eğitim ve Karşılaştırma Betiği")
    parser.add_argument("--data-dir", type=Path, default=ROOT_DIR / "data" / "cifake")
    parser.add_argument("--output-dir", type=Path, default=DEFAULT_MODEL_DIR)
    parser.add_argument("--max-per-class", type=int, default=2000)
    parser.add_argument("--dataset-name", type=str, default="CIFAKE (Real vs Stable Diffusion)")
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()

    print(f"Veri seti taranıyor: {args.data_dir}")
    paths, labels = collect_image_paths(args.data_dir, args.max_per_class, args.seed)
    print(f"Toplam seçilen görsel: {len(paths)} (Sınıf başına {len(paths) // 2})")

    x_spec, x_spat, valid_idx = build_feature_matrices(paths)
    y = np.asarray([labels[i] for i in valid_idx], dtype=int)

    # Sabit %70 Eğitim, %15 Validasyon, %15 Test ayrımı (iki algoritma için birebir aynı indeksler)
    indices = np.arange(len(y))
    idx_train, idx_temp, y_train, y_temp = train_test_split(
        indices, y, test_size=0.30, stratify=y, random_state=args.seed
    )
    idx_val, idx_test, y_val, y_test = train_test_split(
        idx_temp, y_temp, test_size=0.50, stratify=y_temp, random_state=args.seed
    )

    print(f"\nVeri Ayrımı -> Eğitim: {len(idx_train)} | Validasyon: {len(idx_val)} | Test: {len(idx_test)}")

    # --- Algoritma 1: 2D-FFT Frekans Spektrumu + HistGradientBoosting ---
    print("\n[1/2] Algoritma 1 (2D-FFT + HistGradientBoosting) eğitiliyor...")
    t0 = time.perf_counter()
    clf_spec = HistGradientBoostingClassifier(
        max_iter=300, learning_rate=0.06, max_leaf_nodes=31, random_state=args.seed
    )
    clf_spec.fit(x_spec[idx_train], y_train)
    spec_train_sec = round(time.perf_counter() - t0, 2)
    spec_thresh = tune_threshold(y_val, clf_spec.predict_proba(x_spec[idx_val])[:, 1])
    spec_metrics = evaluate_model(clf_spec, x_spec[idx_test], y_test, spec_thresh)
    spec_metrics["train_seconds"] = spec_train_sec

    # --- Algoritma 2: Uzamsal Gürültü Artığı + Random Forest ---
    print("[2/2] Algoritma 2 (Noise Residual + Random Forest) eğitiliyor...")
    t0 = time.perf_counter()
    clf_spat = RandomForestClassifier(
        n_estimators=300, max_depth=18, min_samples_leaf=2, n_jobs=-1, random_state=args.seed
    )
    clf_spat.fit(x_spat[idx_train], y_train)
    spat_train_sec = round(time.perf_counter() - t0, 2)
    spat_thresh = tune_threshold(y_val, clf_spat.predict_proba(x_spat[idx_val])[:, 1])
    spat_metrics = evaluate_model(clf_spat, x_spat[idx_test], y_test, spat_thresh)
    spat_metrics["train_seconds"] = spat_train_sec

    # Modelleri ve değerlendirme özetini kaydet
    args.output_dir.mkdir(parents=True, exist_ok=True)
    joblib.dump(
        {"model": clf_spec, "threshold": spec_thresh, "dataset": args.dataset_name, "metrics": spec_metrics},
        args.output_dir / SPECTRAL_MODEL_FILENAME,
        compress=3,
    )
    joblib.dump(
        {"model": clf_spat, "threshold": spat_thresh, "dataset": args.dataset_name, "metrics": spat_metrics},
        args.output_dir / SPATIAL_MODEL_FILENAME,
        compress=3,
    )

    summary = {
        "dataset": args.dataset_name,
        "seed": args.seed,
        "split_counts": {
            "total": int(len(y)),
            "train": int(len(idx_train)),
            "validation": int(len(idx_val)),
            "test": int(len(idx_test)),
        },
        "algorithm_1_spectral_2dfft_hgb": spec_metrics,
        "algorithm_2_spatial_residual_rf": spat_metrics,
    }
    summary_path = args.output_dir / "evaluation_summary.json"
    summary_path.write_text(json.dumps(summary, indent=2, ensure_ascii=False), encoding="utf-8")

    print("\n=== AYNI TEST KÜMESİ BAŞARI KARŞILAŞTIRMASI ===")
    print("| Algoritma | Accuracy | Precision | Recall | F1-Score | ROC-AUC | Eşik |")
    print("|---|---:|---:|---:|---:|---:|---:|")
    print(
        f"| 1. 2D-FFT Spectral (HGB) | {spec_metrics['accuracy']:.4f} | {spec_metrics['precision']:.4f} | "
        f"{spec_metrics['recall']:.4f} | {spec_metrics['f1_score']:.4f} | {spec_metrics['roc_auc']:.4f} | {spec_thresh:.2f} |"
    )
    print(
        f"| 2. Noise Residual (RF) | {spat_metrics['accuracy']:.4f} | {spat_metrics['precision']:.4f} | "
        f"{spat_metrics['recall']:.4f} | {spat_metrics['f1_score']:.4f} | {spat_metrics['roc_auc']:.4f} | {spat_thresh:.2f} |"
    )
    print(f"\nModeller ve rapor kaydedildi: {args.output_dir}")


if __name__ == "__main__":
    main()

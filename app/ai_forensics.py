"""AI tabanlı görsel sahtecilik tespiti modülü

Üç bağımsız yöntem kullanır:
1. Detectra v3: ONNX sınıflandırıcı (model varsa ana sonuç)
2. Frekans Alanı Analizi: 2D-FFT Azimuthal Power Spectrum + HistGradientBoosting
3. Uzamsal Gürültü Artığı Analizi: Multi-Scale High-Pass Noise Residual + Random Forest

Detectra modeli varsa ana sonuç Detectra olarak kalır; 2+3 numaralı eğitilmiş ikili
aynı istekte paralel çalıştırılıp `comparison` alanında kendi tam sonuç nesnesi
(status/result/evidence/limitations) olarak sunulur. Detectra yoksa eski ana akış
(2+3 ikilisi) birebir korunur. İki kol birbirinden izoledir: biri çökse diğeri raporlanır.
"""
from __future__ import annotations

import io
import math
from concurrent.futures import Future, ThreadPoolExecutor
from functools import lru_cache
from threading import Lock
from pathlib import Path
from typing import Any

import joblib
import numpy as np
from PIL import Image, ImageFilter, ImageOps
from scipy import fftpack, stats

try:
    import onnxruntime as ort
except (ImportError, OSError):
    ort = None

DEFAULT_MODEL_DIR = Path(__file__).resolve().parent.parent / "models"
SPECTRAL_MODEL_FILENAME = "spectral_2dfft_hgb.joblib"
SPATIAL_MODEL_FILENAME = "spatial_residual_rf.joblib"
ANALYSIS_SIZE = (256, 256)
DETECTRA_MODEL_FILENAME = "detectra.onnx"
DETECTRA_THRESHOLD = 0.65


_MODEL_LOCK = Lock()


@lru_cache(maxsize=3)
def _load_cached(path, _version, loader):
    """Keep one working set per process. The version invalidates replaced files."""
    if loader is joblib.load:
        return loader(path)
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    return loader(str(path), sess_options=options, providers=["CPUExecutionProvider"])


def _load_model(path: Path, loader):
    path = path.resolve()
    # lru_cache alone can initialize twice on concurrent cold requests.
    with _MODEL_LOCK:
        stat = path.stat()
        return _load_cached(path, (stat.st_ino, stat.st_mtime_ns, stat.st_size), loader)


def _analyze_detectra(data: bytes, model_path: Path) -> dict[str, Any]:
    """Detectra model kartındaki 440 kısa kenar / 384 merkez kırpma dönüşümü."""
    with Image.open(io.BytesIO(data)) as source:
        frames = getattr(source, "n_frames", 1)
        if frames > 1:
            return {"status": "unavailable", "method": "Detectra v3", "result": None,
                    "evidence": [f"Hareketli GIF ({frames} kare) için tek kareden yüzde üretilmez."],
                    "limitations": LIMITATIONS_NOTE}
        image = ImageOps.exif_transpose(source).convert("RGB")
    width, height = image.size
    scale = 440 / min(width, height)
    resized = image.resize((round(width * scale), round(height * scale)), Image.Resampling.BILINEAR)
    left = (resized.width - 384) // 2
    top = (resized.height - 384) // 2
    crop = resized.crop((left, top, left + 384, top + 384))
    pixels = np.asarray(crop, dtype=np.float32) / 255.0
    pixels = (pixels - np.array([0.485, 0.456, 0.406], dtype=np.float32)) / np.array(
        [0.229, 0.224, 0.225], dtype=np.float32)
    tensor = np.transpose(pixels, (2, 0, 1))[None].astype(np.float32)
    session = _load_model(model_path, ort.InferenceSession)
    logit = float(session.run(["logit"], {"pixel_values": tensor})[0][0, 0])
    if not math.isfinite(logit):
        raise ValueError("Detectra logiti sonlu değil.")
    probability = float(1 / (1 + np.exp(-np.clip(logit, -80, 80))))
    if not math.isfinite(probability):
        raise ValueError("Detectra olasılığı sonlu değil.")
    return {"status": "ok", "method": "Detectra v3 (ONNX)",
            "result": {"ai_probability": probability,
                       "label": "ai_generated_suspect" if probability >= DETECTRA_THRESHOLD else "natural_like",
                       "threshold": DETECTRA_THRESHOLD, "model": "Detectra v3"},
            "evidence": ["Skor görüntünün merkezinden alınan 384×384 kırpma için hesaplandı."],
            "limitations": LIMITATIONS_NOTE}

LIMITATIONS_NOTE = (
    "Bu çıktılar istatistiksel ve makine öğrenmesi tabanlı olasılık tahminleridir; "
    "görselin kesin olarak yapay zekâ üretimi veya gerçek olduğunu kanıtlamaz. "
    "Aşırı JPEG sıkıştırması, yeniden boyutlandırma, ekran görüntüsü alma veya "
    "filtreleme işlemleri spektral ve gürültü izlerini zayıflatabilir. "
    "GIF dosyalarında yalnızca ilk kare analiz edilir."
)


def _prepare_first_frame(data: bytes) -> Image.Image:
    """Ham görsel baytlarını açar, EXIF yönünü düzeltir ve ilk kareyi RGB döner."""
    with Image.open(io.BytesIO(data)) as img:
        img.seek(0)
        img.load()
        rgb = ImageOps.exif_transpose(img).convert("RGB")
        return rgb.resize(ANALYSIS_SIZE, Image.Resampling.BICUBIC)


def _source_size(data: bytes) -> tuple[int, int]:
    with Image.open(io.BytesIO(data)) as img:
        return img.size


def extract_spectral_features(rgb_image: Image.Image) -> np.ndarray:
    """Algoritma 1 Öznitelikleri: 2D-FFT Azimuthal Power Spectrum ve frekans bant oranları."""
    gray = np.asarray(rgb_image.convert("L"), dtype=np.float64) / 255.0
    gray = gray - np.mean(gray)

    # 2D Hann penceresi ile kenar sızıntısını (spectral leakage) azalt
    h, w = gray.shape
    win_y = np.hanning(h)
    win_x = np.hanning(w)
    windowed = gray * np.outer(win_y, win_x)

    f_transform = fftpack.fftshift(fftpack.fft2(windowed))
    magnitude_spectrum = np.log1p(np.abs(f_transform))

    cy, cx = h // 2, w // 2
    y_idx, x_idx = np.indices((h, w))
    r = np.sqrt((x_idx - cx) ** 2 + (y_idx - cy) ** 2)
    max_r = min(cx, cy)

    # 32 radyal frekans halkası (Azimuthal radial profile)
    num_bins = 32
    bin_edges = np.linspace(0, max_r, num_bins + 1)
    radial_profile = np.zeros(num_bins, dtype=np.float64)
    for i in range(num_bins):
        mask = (r >= bin_edges[i]) & (r < bin_edges[i + 1])
        radial_profile[i] = float(np.mean(magnitude_spectrum[mask])) if np.any(mask) else 0.0

    # Düşük / orta / yüksek frekans enerji oranları ve spektral eğim
    total_energy = float(np.sum(radial_profile)) + 1e-8
    low_ratio = float(np.sum(radial_profile[:8])) / total_energy
    mid_ratio = float(np.sum(radial_profile[8:20])) / total_energy
    high_ratio = float(np.sum(radial_profile[20:])) / total_energy
    high_to_low = high_ratio / (low_ratio + 1e-8)

    # Radyal profilin doğrusal eğimi ve yüksek frekans standart sapması
    x_bins = np.arange(num_bins, dtype=np.float64)
    slope = float(np.polyfit(x_bins, radial_profile, 1)[0])
    hf_std = float(np.std(radial_profile[20:]))
    hf_peak_ratio = float(np.max(radial_profile[20:]) / (np.mean(radial_profile[20:]) + 1e-8))

    extra_stats = np.array(
        [low_ratio, mid_ratio, high_ratio, high_to_low, slope, hf_std, hf_peak_ratio],
        dtype=np.float64,
    )
    return np.concatenate([radial_profile, extra_stats])


def extract_spatial_residual_features(rgb_image: Image.Image) -> np.ndarray:
    """Algoritma 2 Öznitelikleri: Çok ölçekli yüksek geçiren gürültü artığı ve kanal korelasyonları."""
    arr = np.asarray(rgb_image, dtype=np.float64) / 255.0

    # Medyan ve Gaussian süzgeçlerle sahne içeriğini bastırıp gürültü artığını çıkar
    median_img = np.asarray(rgb_image.filter(ImageFilter.MedianFilter(size=3)), dtype=np.float64) / 255.0
    gauss_img = np.asarray(rgb_image.filter(ImageFilter.GaussianBlur(radius=1.2)), dtype=np.float64) / 255.0

    res_median = arr - median_img
    res_gauss = arr - gauss_img

    features: list[float] = []
    for ch in range(3):
        rm = res_median[:, :, ch].ravel()
        rg = res_gauss[:, :, ch].ravel()
        features.extend([
            float(np.mean(np.abs(rm))),
            float(np.std(rm)),
            float(stats.kurtosis(rm, fisher=True, bias=False)),
            float(stats.skew(rm, bias=False)),
            float(np.mean(np.abs(rg))),
            float(np.std(rg)),
            float(stats.kurtosis(rg, fisher=True, bias=False)),
        ])

    # RGB kanalları arası gürültü artığı korelasyonları (AI üreteçlerde doğal sensör CFA korelasyonundan sapar)
    r_flat = res_median[:, :, 0].ravel()
    g_flat = res_median[:, :, 1].ravel()
    b_flat = res_median[:, :, 2].ravel()

    def _safe_corr(a: np.ndarray, b: np.ndarray) -> float:
        if np.std(a) < 1e-9 or np.std(b) < 1e-9:
            return 0.0
        val = float(np.corrcoef(a, b)[0, 1])
        return 0.0 if np.isnan(val) else val

    features.extend([
        _safe_corr(r_flat, g_flat),
        _safe_corr(r_flat, b_flat),
        _safe_corr(g_flat, b_flat),
    ])

    # Yerel blok (16x16) gürültü varyans homojenliği
    gray_res = np.mean(res_median, axis=2)
    blocks = gray_res.reshape(16, 16, 16, 16).swapaxes(1, 2).reshape(-1, 256)
    block_stds = np.std(blocks, axis=1)
    features.extend([
        float(np.mean(block_stds)),
        float(np.std(block_stds)),
        float(np.percentile(block_stds, 90) - np.percentile(block_stds, 10)),
    ])

    return np.asarray(features, dtype=np.float64)


def _finite_number(value: Any, label: str) -> float:
    """Sayısal ve sonlu bir değeri float olarak döner; değilse ValueError."""
    if value is None or isinstance(value, (str, bytes)):
        raise ValueError(f"{label} sayısal değil: {value!r}")
    try:
        number = float(value)
    except (TypeError, ValueError):
        raise ValueError(f"{label} sayısal değil: {value!r}") from None
    if not math.isfinite(number):
        raise ValueError(f"{label} sonlu değil: {value!r}")
    return number


def _format_single_prediction(
    name: str,
    paradigm: str,
    ai_probability: float,
    threshold: float = 0.50,
) -> dict[str, Any]:
    probability = _finite_number(ai_probability, "AI olasılığı")
    threshold_value = _finite_number(threshold, "Karar eşiği")
    if not 0.0 <= threshold_value <= 1.0:
        raise ValueError(f"Karar eşiği 0–1 aralığında olmalı: {threshold!r}")
    prob = float(np.clip(probability, 0.0, 1.0))
    is_ai = prob >= threshold_value
    confidence = prob if is_ai else (1.0 - prob)
    return {
        "algorithm": name,
        "paradigm": paradigm,
        "label": "ai_generated_suspect" if is_ai else "natural_like",
        "label_tr": "AI Üretimi Şüphesi" if is_ai else "Doğal Görsel Eğilimi",
        "ai_probability": round(prob, 4),
        "natural_probability": round(1.0 - prob, 4),
        "confidence": round(confidence, 4),
        "threshold": threshold_value,
    }


def _pair_method_desc() -> str:
    return (
        "Çift Yöntemli AI Sahtecilik Analizi: "
        "(1) 2D-FFT Frekans Spektrumu + HistGradientBoosting ve "
        "(2) Çok Ölçekli Gürültü Artığı (Noise Residual) + Random Forest"
    )


def _analyze_trained_pair(
    data: bytes, base_dir: Path, allow_unvalidated_input: bool = False
) -> dict[str, Any]:
    """Eğitilmiş ikili (2D-FFT HGB + Spatial Residual RF) — eski ana akış.

    Detectra yoksa bu çıktı ana sonuçtur; Detectra varsa aynı çıktı `comparison`
    alanında sunulur. Davranış ve metinler eski akışla birebir aynıdır.

    `allow_unvalidated_input=True` yalnızca Detectra yanındaki karşılaştırma
    yolunda kullanılır: 32×32 CIFAKE dışı girdilerde de model gerçekten
    çalıştırılır, ancak sonuç `validated_input: False` ve `inconclusive`
    etiketiyle "doğrulanmamış girdi" olarak işaretlenir.
    """
    method_desc = _pair_method_desc()
    spectral_path = base_dir / SPECTRAL_MODEL_FILENAME
    spatial_path = base_dir / SPATIAL_MODEL_FILENAME

    if not spectral_path.exists() or not spatial_path.exists():
        missing = [
            p.name for p in (spectral_path, spatial_path) if not p.exists()
        ]
        return {
            "status": "unavailable",
            "method": method_desc,
            "result": None,
            "evidence": [
                f"Eğitilmiş model ağırlıkları bulunamadı: {', '.join(missing)}. "
                "Önce `python scripts/train_ai_forensics.py` komutunu çalıştırın."
            ],
            "limitations": LIMITATIONS_NOTE,
        }

    try:
        with Image.open(io.BytesIO(data)) as source:
            source_size = source.size
            frame_count = getattr(source, "n_frames", 1)
            source_format = source.format
        if source_format == "GIF" and frame_count > 1:
            return {
                "status": "unavailable", "method": method_desc, "result": None,
                "evidence": [f"Hareketli GIF ({frame_count} kare): ilk kare tüm animasyonu temsil etmez; AI yüzdesi hesaplanmadı."],
                "limitations": LIMITATIONS_NOTE,
            }
        validated_input = max(source_size) <= 32
        if not validated_input and not allow_unvalidated_input:
            return {
                "status": "unavailable", "method": method_desc, "result": None,
                "evidence": ["Model yalnızca 32×32 kaynaklı CIFAKE görselleriyle eğitildi; bu görsel için güvenilir AI yüzdesi hesaplanmadı."],
                "limitations": LIMITATIONS_NOTE,
            }
        rgb_image = _prepare_first_frame(data)
    except (OSError, ValueError) as exc:
        return {
            "status": "error",
            "method": method_desc,
            "result": None,
            "evidence": [f"Görsel çözümlenemedi: {exc}"],
            "limitations": LIMITATIONS_NOTE,
        }

    try:
        spectral_bundle = _load_model(spectral_path, joblib.load)
        spatial_bundle = _load_model(spatial_path, joblib.load)

        spectral_vec = extract_spectral_features(rgb_image).reshape(1, -1)
        spatial_vec = extract_spatial_residual_features(rgb_image).reshape(1, -1)

        spectral_prob = float(spectral_bundle["model"].predict_proba(spectral_vec)[0][1])
        spatial_prob = float(spatial_bundle["model"].predict_proba(spatial_vec)[0][1])

        if not math.isfinite(spectral_prob):
            raise ValueError("Frekans modeli sonlu olmayan olasılık üretti.")
        if not math.isfinite(spatial_prob):
            raise ValueError("Gürültü artığı modeli sonlu olmayan olasılık üretti.")

        spectral_thresh = float(spectral_bundle.get("threshold", 0.50))
        spatial_thresh = float(spatial_bundle.get("threshold", 0.50))

        algo1 = _format_single_prediction(
            name="2D-FFT Spectral Analyzer (HistGradientBoosting)",
            paradigm="Frekans / Spektral Alan Analizi",
            ai_probability=spectral_prob,
            threshold=spectral_thresh,
        )
        algo2 = _format_single_prediction(
            name="Multi-Scale Noise Residual Analyzer (Random Forest)",
            paradigm="Uzamsal Doku ve Gürültü Artığı Analizi",
            ai_probability=spatial_prob,
            threshold=spatial_thresh,
        )

        ensemble_prob = round((spectral_prob + spatial_prob) / 2.0, 4)
        agreement = algo1["label"] == algo2["label"]

        evidence = [
            f"Frekans modeli (2D-FFT) AI olasılığı: %{spectral_prob * 100:.1f} ({algo1['label_tr']}).",
            f"Gürültü artığı modeli (Spatial Residual) AI olasılığı: %{spatial_prob * 100:.1f} ({algo2['label_tr']}).",
            (
                "İki bağımsız algoritma aynı yönde karar verdi (Uzlaşı sağlandı)."
                if agreement
                else "İki algoritma farklı eğilimler gösterdi; sonuç düşük güvenle yorumlanmalıdır."
            ),
            f"Yüksek/Düşük frekans enerji oranı: {spectral_vec[0, -4]:.4f}; "
            f"R-G kanal gürültü korelasyonu: {spatial_vec[0, -6]:.4f}.",
        ]
        if not validated_input:
            evidence.append(
                "Doğrulanmamış girdi: modeller yalnızca 32×32 kaynaklı CIFAKE "
                "görselleriyle eğitildi; bu görsel yeniden boyutlandırılarak "
                "değerlendirildi ve sonuç kesin karar olarak yorumlanmamalıdır."
            )
            evidence.append(
                "Bu skorlar ham deneysel çıktıdır; ana AI kararına (Detectra) "
                "katılmaz, yalnız bilgi amaçlı raporlanır."
            )

        result: dict[str, Any] = {
            "algorithm_1": algo1,
            "algorithm_2": algo2,
            "ensemble_ai_probability": ensemble_prob,
            "consensus": agreement,
            "validated_input": validated_input,
            "summary_label": (
                ("ai_generated_suspect" if ensemble_prob >= 0.50 else "natural_like")
                if validated_input else "inconclusive"
            ),
        }
        if not validated_input:
            # Ham deneysel skor: ana karara (Detectra) katılmaz.
            result["experimental"] = True
            result["contributes_to_decision"] = False

        return {
            "status": "ok",
            "method": method_desc,
            "result": result,
            "evidence": evidence,
            "limitations": LIMITATIONS_NOTE,
        }
    except Exception as exc:  # noqa: BLE001
        return {
            "status": "error",
            "method": method_desc,
            "result": None,
            "evidence": [f"Model çıkarımı sırasında hata oluştu: {exc}"],
            "limitations": LIMITATIONS_NOTE,
        }


def _safe_detectra(data: bytes, detectra_path: Path) -> dict[str, Any]:
    """Detectra ana sonucu; hata olsa bile istisna sızdırmaz."""
    if ort is None:
        return {
            "status": "unavailable", "method": "Detectra v3", "result": None,
            "evidence": ["ONNX Runtime yüklenemedi. Kurulumu kontrol edin."],
            "limitations": LIMITATIONS_NOTE,
        }
    try:
        return _analyze_detectra(data, detectra_path)
    except (OSError, ValueError):
        return {
            "status": "error",
            "method": "Detectra v3",
            "result": None,
            "evidence": ["Detectra görseli veya model çıktısını işleyemedi."],
            "limitations": LIMITATIONS_NOTE,
        }
    except Exception:  # noqa: BLE001
        return {
            "status": "error",
            "method": "Detectra v3",
            "result": None,
            "evidence": ["Detectra modeli çalıştırılamadı. ONNX dosyasını ve kurulumu kontrol edin."],
            "limitations": LIMITATIONS_NOTE,
        }


def _safe_trained_pair(
    data: bytes, base_dir: Path, allow_unvalidated_input: bool = False
) -> dict[str, Any]:
    """Eğitilmiş ikili (comparison) sonucu; hata olsa bile istisna sızdırmaz."""
    try:
        return _analyze_trained_pair(
            data, base_dir, allow_unvalidated_input=allow_unvalidated_input
        )
    except Exception as exc:  # noqa: BLE001
        return {
            "status": "error",
            "method": _pair_method_desc(),
            "result": None,
            "evidence": [f"Model çıkarımı sırasında hata oluştu: {exc}"],
            "limitations": LIMITATIONS_NOTE,
        }


def _future_result(future: Future, method: str) -> dict[str, Any]:
    """Beklenmedik durumlarda bile sözleşmeye uygun sonuç döner."""
    try:
        return future.result()
    except Exception as exc:  # noqa: BLE001
        return {
            "status": "error",
            "method": method,
            "result": None,
            "evidence": [f"Sahtecilik analizi sırasında hata oluştu: {exc}"],
            "limitations": LIMITATIONS_NOTE,
        }


def _run_detectra_with_comparison(
    data: bytes,
    detectra_path: Path,
    base_dir: Path,
) -> dict[str, Any]:
    """Detectra (ana) + eğitilmiş ikili (comparison) aynı istekte paralel çalışır."""
    with ThreadPoolExecutor(
        max_workers=2,
        thread_name_prefix="ai-forensics",
    ) as pool:
        primary_future = pool.submit(_safe_detectra, data, detectra_path)
        # Detectra varken ikili, doğrulanmamış girdide de gerçekten çalışır;
        # sonuç validated_input=False + inconclusive olarak işaretlenir.
        comparison_future = pool.submit(
            _safe_trained_pair, data, base_dir, True
        )
        primary = _future_result(primary_future, "Detectra v3")
        comparison = _future_result(comparison_future, _pair_method_desc())

    primary["comparison"] = comparison
    return primary


def analyze_ai_forgery(
    data: bytes,
    model_dir: str | Path = DEFAULT_MODEL_DIR,
) -> dict[str, Any]:
    """Görsel baytlarını AI sahtecilik tespit algoritmalarıyla inceler.

    Ortak birleştirme sözleşmesine uygun olarak her zaman:
    `status`, `method`, `result`, `evidence`, `limitations` alanlarını döner.

    Detectra modeli varsa ana sonuç Detectra'dır ve eğitilmiş ikili
    (`_analyze_trained_pair`) `comparison` alanında ayrıca raporlanır.
    Detectra yoksa eski ana akış (ikili) birebir korunur.
    """
    method_desc = _pair_method_desc()

    if not data:
        return {
            "status": "error",
            "method": method_desc,
            "result": None,
            "evidence": ["Boş görsel verisi gönderildi."],
            "limitations": LIMITATIONS_NOTE,
        }

    base_dir = Path(model_dir)
    detectra_path = base_dir / DETECTRA_MODEL_FILENAME
    if detectra_path.is_file():
        return _run_detectra_with_comparison(data, detectra_path, base_dir)

    return _analyze_trained_pair(data, base_dir)

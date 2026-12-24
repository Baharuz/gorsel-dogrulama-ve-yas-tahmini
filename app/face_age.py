

"""Yüz tespiti ve yaş tahmini modülü."""

import logging
import os
import shutil
from functools import lru_cache
from pathlib import Path
from threading import Lock

import cv2
import numpy as np

_LOG = logging.getLogger(__name__)

BASE_DIR = Path(__file__).resolve().parent.parent

FACE_MODEL_PATH = (
    BASE_DIR / "models" / "face_detection_yunet_2023mar.onnx"
)

AGE_MODEL_PATH = BASE_DIR / "models" / "fairface.onnx"

AGE_LABELS = [
    "0-2",
    "3-9",
    "10-19",
    "20-29",
    "30-39",
    "40-49",
    "50-59",
    "60-69",
    "70+"
]

_LOCK = Lock()


@lru_cache(maxsize=1)
def get_face_detector():
    """YuNet yüz tespit modelini bir kez yükler."""

    if not FACE_MODEL_PATH.exists():
        raise FileNotFoundError(
            f"Yüz modeli bulunamadı: {FACE_MODEL_PATH}"
        )

    public_dir = os.environ.get("PUBLIC")

    if public_dir:
        load_path = Path(public_dir) / "yunet_face_detection.onnx"

        if (
            not load_path.exists()
            or load_path.stat().st_size != FACE_MODEL_PATH.stat().st_size
        ):
            shutil.copy2(FACE_MODEL_PATH, load_path)
    else:
        load_path = FACE_MODEL_PATH

    return cv2.FaceDetectorYN_create(
        str(load_path),
        "",
        (320, 320),
        0.6,
        0.3,
        5000
    )


@lru_cache(maxsize=1)
def get_age_model():
    """FairFace yaş tahmini modelini bir kez yükler."""

    if not AGE_MODEL_PATH.exists():
        raise FileNotFoundError(
            f"Yaş tahmini modeli bulunamadı: {AGE_MODEL_PATH}"
        )

    import onnxruntime as ort

    session = ort.InferenceSession(
        str(AGE_MODEL_PATH),
        providers=["CPUExecutionProvider"]
    )

    return session


def _validate_face_box(bbox, width, height):
    """Sonlu, pozitif ve görüntüyle kesişen kutu sınırlarını döner."""

    if bbox is None:
        raise ValueError("Yüz bölgesi koordinatları yok.")

    try:
        values = [float(value) for value in bbox]
    except (TypeError, ValueError):
        raise ValueError("Yüz bölgesi koordinatları sayısal değil.") from None

    if len(values) != 4:
        raise ValueError("Yüz bölgesi dört koordinat içermeli.")
    if not all(np.isfinite(values)):
        raise ValueError("Yüz bölgesi koordinatları sonlu değil.")

    x, y, w, h = (int(value) for value in values)

    if w <= 0 or h <= 0:
        raise ValueError("Yüz bölgesi genişliği ve yüksekliği pozitif olmalı.")

    # Ham kutu görüntüyle kesişmeli; padding dışarıdaki kutuyu içeri çekmemeli.
    if x >= width or y >= height or x + w <= 0 or y + h <= 0:
        raise ValueError("Yüz bölgesi görüntüyle kesişmiyor.")

    padding = int(max(w, h) * 0.2)

    x1 = max(0, x - padding)
    y1 = max(0, y - padding)
    x2 = min(width, x + w + padding)
    y2 = min(height, y + h + padding)

    if x2 <= x1 or y2 <= y1:
        raise ValueError("Yüz bölgesi görüntüyle kesişmiyor.")

    return x1, y1, x2, y2


def estimate_age(rgb_image, bbox):
    """Belirtilen yüz bölgesi için yaş aralığı tahmin eder."""

    if not isinstance(rgb_image, np.ndarray) or rgb_image.ndim < 2:
        raise ValueError("Yaş tahmini için sayısal görüntü gerekli.")
    if not np.issubdtype(rgb_image.dtype, np.number):
        raise ValueError("Görüntü piksel değerleri sayısal değil.")

    height, width = rgb_image.shape[:2]
    x1, y1, x2, y2 = _validate_face_box(bbox, width, height)

    face_crop = rgb_image[y1:y2, x1:x2]

    if face_crop.size == 0:
        raise ValueError("Yüz bölgesi boş.")
    if not np.all(np.isfinite(face_crop)):
        raise ValueError("Yüz bölgesi piksel değerleri sonlu değil.")

    face_crop = cv2.resize(
        face_crop,
        (224, 224),
        interpolation=cv2.INTER_LINEAR
    )

    image = face_crop.astype(np.float32) / 255.0

    mean = np.array(
        [0.485, 0.456, 0.406],
        dtype=np.float32
    )

    std = np.array(
        [0.229, 0.224, 0.225],
        dtype=np.float32
    )

    image = (image - mean) / std

    image = np.transpose(image, (2, 0, 1))
    image = np.expand_dims(image, axis=0).astype(np.float32)

    session = get_age_model()
    input_name = session.get_inputs()[0].name

    outputs = session.run(
        ["age_output"],
        {input_name: image}
    )

    logits = np.asarray(outputs[0][0], dtype=np.float64)

    if not np.all(np.isfinite(logits)):
        raise ValueError("FairFace logitleri sonlu değil.")

    probabilities = np.exp(logits - np.max(logits))
    probabilities /= probabilities.sum()

    predicted_index = int(np.argmax(probabilities))

    return {
        "age": AGE_LABELS[predicted_index],
        "age_confidence": round(
            float(probabilities[predicted_index]),
            4
        )
    }


def _describe_face(face, rgb_array, face_id):
    try:
        coordinates = [float(value) for value in face[:4]]
        confidence = float(face[-1])
    except (TypeError, ValueError, IndexError):
        return None
    if len(coordinates) != 4 or not all(np.isfinite(coordinates)):
        return None
    if not np.isfinite(confidence):
        return None

    x, y, w, h = (int(value) for value in coordinates)
    if w <= 0 or h <= 0:
        return None
    if not 0.0 <= confidence <= 1.0:
        return None

    height, width = rgb_array.shape[:2]
    if x >= width or y >= height or x + w <= 0 or y + h <= 0:
        return None

    face_info = {
        "id": face_id,
        "bbox": [x, y, w, h],
        "confidence": round(confidence, 4),
        "age": None,
        "age_confidence": None,
        "age_status": "pending"
    }
    try:
        face_info.update(estimate_age(rgb_array, (x, y, w, h)))
        face_info["age_status"] = "estimated"
    except Exception:
        _LOG.exception("Yüz %s için yaş tahmini yapılamadı.", face_id)
        face_info["age_status"] = "unavailable"
    return face_info


def analyze_faces(rgb_image):
    """PIL RGB görselinde yüzleri tespit eder ve yaş aralıklarını tahmin eder."""

    try:
        rgb_array = np.asarray(
            rgb_image.convert("RGB")
        )

        image = cv2.cvtColor(
            rgb_array,
            cv2.COLOR_RGB2BGR
        )

        height, width = image.shape[:2]

        with _LOCK:
            detector = get_face_detector()
            detector.setInputSize((width, height))
            _, detections = detector.detect(image)

        faces = []

        if detections is not None:
            detections = sorted(
                detections,
                key=lambda face: (
                    face[0] if np.isfinite(face[0]) else float("inf"),
                    face[1] if np.isfinite(face[1]) else float("inf")
                )
            )

            for face in detections:
                face_info = _describe_face(face, rgb_array, len(faces) + 1)
                if face_info is not None:
                    faces.append(face_info)

        return {
            "status": "ok",
            "count": len(faces),
            "faces": faces,
            "width": width,
            "height": height,
            "message": ""
        }

    except Exception:
        _LOG.exception(
            "Yüz tespiti veya analizi çalıştırılamadı."
        )

        return {
            "status": "unavailable",
            "count": None,
            "faces": [],
            "width": getattr(rgb_image, "width", 0),
            "height": getattr(rgb_image, "height", 0),
            "message": "Yüz analizi şu anda kullanılamıyor."
        }

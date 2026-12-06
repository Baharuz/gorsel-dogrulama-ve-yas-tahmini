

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
        0.8,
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


def estimate_age(rgb_image, bbox):
    """Belirtilen yüz bölgesi için yaş aralığı tahmin eder."""

    x, y, w, h = bbox
    height, width = rgb_image.shape[:2]

    padding = int(max(w, h) * 0.2)

    x1 = max(0, x - padding)
    y1 = max(0, y - padding)
    x2 = min(width, x + w + padding)
    y2 = min(height, y + h + padding)

    face_crop = rgb_image[y1:y2, x1:x2]

    if face_crop.size == 0:
        raise ValueError("Yüz bölgesi boş.")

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

    logits = outputs[0][0]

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

            for index, face in enumerate(detections, start=1):

                # Geçersiz koordinatları kontrol et.
                if not np.all(np.isfinite(face[:4])):
                    continue

                x, y, w, h = map(int, face[:4])

                # Geçersiz yüz boyutlarını atla.
                if w <= 0 or h <= 0:
                    continue

                face_info = {
                    "id": len(faces) + 1,
                    "bbox": [x, y, w, h],
                    "confidence": round(float(face[-1]), 4),
                    "age": None,
                    "age_confidence": None,
                    "age_status": "pending"
                }

                try:
                    age_result = estimate_age(
                        rgb_array,
                        (x, y, w, h)
                    )

                    face_info.update(age_result)
                    face_info["age_status"] = "estimated"

                except Exception:
                    _LOG.exception(
                        "Yüz %s için yaş tahmini yapılamadı.",
                        face_info["id"]
                    )

                    face_info["age_status"] = "unavailable"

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

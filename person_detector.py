"""
person_detector.py
Kişi tespiti, kişi sayısı hesaplama ve sonuçların görselleştirilmesi (User Story-5).

Kurulum:
    pip install ultralytics pillow opencv-python numpy

Kullanım (ekip arayüzü için):
    from person_detector import PersonDetector
    detector = PersonDetector()
    result = detector.analyze("foto.jpg")
    print(result.count)               # kişi sayısı
    result.annotated_image            # çizilmiş görsel (BGR numpy dizisi)
    result.boxes                      # [(x1, y1, x2, y2, güven), ...]

Komut satırı:
    python person_detector.py foto.jpg
"""
from __future__ import annotations

import sys
from dataclasses import dataclass, field
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageOps

SUPPORTED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".gif", ".bmp", ".webp", ".tif", ".tiff"}
PERSON_CLASS_ID = 0  # COCO veri setinde "person" sınıfı


class ImageLoadError(Exception):
    """Görsel okunamadığında veya format desteklenmediğinde fırlatılır."""


@dataclass
class DetectionResult:
    count: int = 0
    boxes: list = field(default_factory=list)  # (x1, y1, x2, y2, conf)
    annotated_image: np.ndarray | None = None


def load_image(path: str | Path) -> np.ndarray:
    """Görseli BGR numpy dizisi olarak yükler. GIF ise ilk kareyi alır."""
    path = Path(path)
    if not path.exists():
        raise ImageLoadError(f"Dosya bulunamadı: {path}")
    if path.suffix.lower() not in SUPPORTED_EXTENSIONS:
        raise ImageLoadError(f"Desteklenmeyen format: {path.suffix}")
    try:
        with Image.open(path) as img:
            img.seek(0)  # animasyonlu GIF için ilk kare
            rgb = np.array(ImageOps.exif_transpose(img).convert("RGB"))
    except Exception as exc:  # bozuk dosya vb.
        raise ImageLoadError(f"Görsel okunamadı: {exc}") from exc
    return cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR)


class PersonDetector:
    def __init__(self, model_name: str = "yolov8n.pt", conf_threshold: float = 0.3):
        # Model ilk çalıştırmada otomatik indirilir.
        from ultralytics import YOLO

        self.model = YOLO(model_name)
        self.conf_threshold = conf_threshold

    def detect(self, image: np.ndarray) -> list[tuple[int, int, int, int, float]]:
        """Görseldeki kişilerin kutularını döndürür.

        Kutular görsel sınırlarına çekilir ve sıfır/negatif alanlı (yarım
        piksel) tespitler atılır: böyle bir kutu kişi sayısını şişirir,
        yüz-kişi eşleştirmesinde de hayalet bir kişi gibi davranır.
        """
        results = self.model.predict(
            image, classes=[PERSON_CLASS_ID], conf=self.conf_threshold, verbose=False
        )
        height, width = image.shape[:2]
        boxes = []
        for box in results[0].boxes:
            x1, y1, x2, y2 = map(int, box.xyxy[0].tolist())
            x1, x2 = min(max(x1, 0), width), min(max(x2, 0), width)
            y1, y2 = min(max(y1, 0), height), min(max(y2, 0), height)
            if x2 - x1 < 1 or y2 - y1 < 1:
                continue
            boxes.append((x1, y1, x2, y2, float(box.conf[0])))
        return sorted(boxes, key=lambda box: (box[0] + box[2], box[1], box[0], box[2]))

    @staticmethod
    def count(boxes: list) -> int:
        """Kişi sayısı = tespit edilen kutu sayısı."""
        return len(boxes)

    @staticmethod
    def draw(image: np.ndarray, boxes: list) -> np.ndarray:
        """Kutuları numaralandırarak çizer, üste toplam sayıyı yazar."""
        out = image.copy()
        for i, (x1, y1, x2, y2, conf) in enumerate(boxes, start=1):
            cv2.rectangle(out, (x1, y1), (x2, y2), (0, 200, 0), 2)
            label = f"#{i} %{conf * 100:.0f}"
            (tw, th), _ = cv2.getTextSize(label, cv2.FONT_HERSHEY_SIMPLEX, 0.6, 2)
            top = max(y1, th + 8)
            cv2.rectangle(out, (x1, top - th - 8), (x1 + tw + 6, top), (0, 200, 0), -1)
            cv2.putText(out, label, (x1 + 3, top - 5),
                        cv2.FONT_HERSHEY_SIMPLEX, 0.6, (0, 0, 0), 2)

        banner = f"Kisi sayisi: {len(boxes)}"
        cv2.rectangle(out, (0, 0), (260, 38), (0, 0, 0), -1)
        cv2.putText(out, banner, (8, 27), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (255, 255, 255), 2)
        return out

    def analyze(self, path: str | Path | np.ndarray) -> DetectionResult:
        """Dosya yolu veya BGR dizisinden tespit, sayım ve çizim yapar."""
        image = path if isinstance(path, np.ndarray) else load_image(path)
        boxes = self.detect(image)
        return DetectionResult(
            count=self.count(boxes),
            boxes=boxes,
            annotated_image=self.draw(image, boxes),
        )


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Kullanim: python person_detector.py <gorsel_yolu>")
        sys.exit(1)
    try:
        res = PersonDetector().analyze(sys.argv[1])
    except ImageLoadError as err:
        print(f"Hata: {err}")
        sys.exit(1)
    print(f"Tespit edilen kisi sayisi: {res.count}")
    out_path = Path(sys.argv[1]).with_name(Path(sys.argv[1]).stem + "_sonuc.png")
    cv2.imwrite(str(out_path), res.annotated_image)
    print(f"Sonuc kaydedildi: {out_path}")

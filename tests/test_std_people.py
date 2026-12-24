"""STD TC11 — gerçek yerel YOLOv8n ile çoklu/tek kişi ve JPEG çıktısı.

Model ağırlığı (`yolov8n.pt`) ve Ultralytics örnek görselleri yerelde yoksa
testler gerekçeli olarak atlanır; bu dosya hiçbir indirme yapmaz.
"""
from __future__ import annotations

import base64
import importlib.util
import io
import os
import unittest
from pathlib import Path

from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[1]
MODEL_PATH = ROOT / 'yolov8n.pt'
# Tek kişi doğrulaması için zidane.jpg içindeki sağdaki oyuncunun kırpımı.
SINGLE_PERSON_CROP = (700, 0, 1280, 720)


def _assets_dir():
    spec = importlib.util.find_spec('ultralytics')
    if spec is None or not spec.origin:
        return None
    return Path(spec.origin).resolve().parent / 'assets'


def _skip_reason():
    if not MODEL_PATH.is_file():
        return f'Yerel model ağırlığı bulunamadı: {MODEL_PATH} (test indirme yapmaz).'
    assets = _assets_dir()
    if assets is None:
        return 'ultralytics paketi kurulu değil; örnek görseller ve model çalıştırılamaz.'
    missing = [name for name in ('bus.jpg', 'zidane.jpg') if not (assets / name).is_file()]
    if missing:
        return f'ultralytics örnek görselleri eksik: {", ".join(missing)} (test indirme yapmaz).'
    return None


SKIP_REASON = _skip_reason()


def _open_rgb(path):
    with Image.open(path) as image:
        return ImageOps.exif_transpose(image).convert('RGB')


class StdPeopleTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        if SKIP_REASON:
            raise unittest.SkipTest(SKIP_REASON)
        assets = _assets_dir()
        cls.bus_path = assets / 'bus.jpg'
        cls.zidane_path = assets / 'zidane.jpg'
        # PersonDetector model adını çalışma dizinine göre çözer; modeli bir kez
        # proje kökünde yükle, sonra çalışma dizinini geri al.
        from app.people import get_detector

        previous = Path.cwd()
        try:
            os.chdir(ROOT)
            get_detector()
        finally:
            os.chdir(previous)

    def _assert_people_result(self, result, image, minimum=None, exact=None):
        self.assertEqual(result['status'], 'ok', result.get('message'))
        self.assertIsInstance(result['count'], int)
        self.assertEqual(result['count'], len(result['boxes']))
        if minimum is not None:
            self.assertGreaterEqual(result['count'], minimum)
        if exact is not None:
            self.assertEqual(result['count'], exact)
        self.assertEqual((result['width'], result['height']), image.size)

        for box in result['boxes']:
            self.assertEqual(len(box), 5)
            x1, y1, x2, y2, confidence = box
            for value in (x1, y1, x2, y2):
                self.assertIsInstance(value, int)
            self.assertGreaterEqual(x1, 0)
            self.assertGreaterEqual(y1, 0)
            self.assertLessEqual(x2, image.width)
            self.assertLessEqual(y2, image.height)
            self.assertLess(x1, x2)
            self.assertLess(y1, y2)
            self.assertGreater(confidence, 0.0)
            self.assertLessEqual(confidence, 1.0)

        self.assertTrue(result['visualization'].startswith('data:image/jpeg;base64,'))
        jpeg = base64.b64decode(result['visualization'].split(',', 1)[1])
        self.assertTrue(jpeg.startswith(b'\xff\xd8'))
        with Image.open(io.BytesIO(jpeg)) as decoded:
            self.assertEqual(decoded.format, 'JPEG')
            self.assertEqual(decoded.size, image.size)

    def test_multiple_people_bus(self):
        from app.people import analyze_people

        image = _open_rgb(self.bus_path)
        result = analyze_people(image)
        # bus.jpg'de ayakta duran ve kısmen görünen yolcular vardır; en az iki
        # kişi beklenir, üst sınır modele bırakılır.
        self._assert_people_result(result, image, minimum=2)

    def test_single_person_zidane_crop(self):
        from app.people import analyze_people

        crop = _open_rgb(self.zidane_path).crop(SINGLE_PERSON_CROP)
        result = analyze_people(crop)
        self._assert_people_result(result, crop, exact=1)


if __name__ == '__main__':
    unittest.main()

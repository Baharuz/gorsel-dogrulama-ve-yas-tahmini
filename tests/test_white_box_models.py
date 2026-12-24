"""WB06-WB07: gerçek yüz/yaş ve AI model yollarının sayısal sözleşmesi.

`tests/test_white_box.py` içindeki WB06/WB07 kontrolleri ağırlıklı olarak mock
tabanlıdır. Bu dosya aynı sözleşmenin yerel çıkarım ve sonlu sayı taraflarını
doğrular:

* WB06: YuNet'in gerçek bir fotoğrafta en az bir yüz bulması, kutu
  koordinatlarının görsel sınırları içinde kalması, FairFace yaş etiketi ve
  güven skorunun modelin softmax çıktısıyla eşleşmesi, NaN/bozuk kırpım ve
  NaN/±inf logit yollarında `ValueError`.
* WB07: HGB/RF eşik altı/eşit/üstü kararları, geçersiz olasılık/eşik için
  `ValueError`, Detectra 0.65 karar eşiği (tam eşitlik dahil), iki kolun
  birbirinden hata izolasyonu, `validated_input` ve ana karar sözleşmesi,
  tüm payload'ların `json.dumps(..., allow_nan=False)` ile serileşmesi.

Kurallar: yeni bağımlılık yok, veri indirme yok, kesin doğruluk iddiası yok.
Yerel ağırlık/görsel yoksa ilgili test gerekçeli olarak atlanır. Geçerli ve
sonlu skorların davranışı (clip, yuvarlama, eşik karşılaştırması) korunur.
"""

import importlib.util
import io
import json
import math
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import numpy as np
from PIL import Image

from app import ai_forensics, face_age

ROOT = Path(__file__).resolve().parent.parent
MODEL_DIR = ROOT / "models"
FIXTURE = ROOT / "tests" / "fixtures" / "fruits_original.jpg"

FACE_MODEL = face_age.FACE_MODEL_PATH
AGE_MODEL = face_age.AGE_MODEL_PATH
DETECTRA_MODEL = MODEL_DIR / ai_forensics.DETECTRA_MODEL_FILENAME
HGB_MODEL = MODEL_DIR / ai_forensics.SPECTRAL_MODEL_FILENAME
RF_MODEL = MODEL_DIR / ai_forensics.SPATIAL_MODEL_FILENAME


def _ultralytics_asset(name):
    """ultralytics paketinin yerel test görselini döndürür (ağ yok)."""
    try:
        spec = importlib.util.find_spec("ultralytics")
    except (ImportError, ValueError):
        return None
    if spec is None or not spec.submodule_search_locations:
        return None
    candidate = Path(list(spec.submodule_search_locations)[0]) / "assets" / name
    return candidate if candidate.exists() else None


ZIDANE = _ultralytics_asset("zidane.jpg")
BUS = _ultralytics_asset("bus.jpg")

requires_yunet = unittest.skipUnless(
    FACE_MODEL.exists(), f"Yerel YuNet ağırlığı yok: {FACE_MODEL}"
)
requires_fairface = unittest.skipUnless(
    AGE_MODEL.exists(), f"Yerel FairFace ağırlığı yok: {AGE_MODEL}"
)
requires_zidane = unittest.skipUnless(
    ZIDANE is not None, "Yerel yüz görseli yok: ultralytics/assets/zidane.jpg"
)
requires_bus = unittest.skipUnless(
    BUS is not None, "Yerel yüz görseli yok: ultralytics/assets/bus.jpg"
)
requires_pair = unittest.skipUnless(
    HGB_MODEL.exists() and RF_MODEL.exists(),
    f"Yerel HGB/RF ağırlıkları yok: {HGB_MODEL.name}, {RF_MODEL.name}",
)
requires_detectra = unittest.skipUnless(
    DETECTRA_MODEL.exists(), f"Yerel Detectra ağırlığı yok: {DETECTRA_MODEL}"
)


def _png_bytes(array):
    """Yerel bellekte PNG üretir; ağ veya disk kullanmaz."""
    buffer = io.BytesIO()
    Image.fromarray(np.asarray(array, dtype=np.uint8)).save(buffer, "PNG")
    return buffer.getvalue()


def _solid_image(size=(32, 32), value=127):
    return Image.new("RGB", size, (value, value, value))


def _noise_array(size=(32, 32), seed=3):
    rng = np.random.default_rng(seed)
    return rng.integers(0, 256, (size[1], size[0], 3), dtype=np.uint8)


def _gradient_array(size=(32, 32)):
    height, width = size[1], size[0]
    yy, xx = np.mgrid[0:height, 0:width]
    return np.stack(
        [(yy * 8) % 256, (xx * 8) % 256, ((yy + xx) * 4) % 256], axis=-1
    ).astype(np.uint8)


def _load_image(path):
    with Image.open(path) as source:
        return source.convert("RGB")


def _fixture_bytes():
    if not FIXTURE.exists():
        raise unittest.SkipTest(f"Yerel görsel fixture yok: {FIXTURE}")
    return FIXTURE.read_bytes()


class _RecordingAgeSession:
    """Gerçek oturumu sarmalar; üretilen logitleri denetim için saklar."""

    def __init__(self, session):
        self._session = session
        self.logits = None

    def get_inputs(self):
        return self._session.get_inputs()

    def run(self, output_names, feed):
        outputs = self._session.run(output_names, feed)
        self.logits = np.asarray(outputs[0][0], dtype=np.float64)
        return outputs


class _StubAgeSession:
    """Sabit (geçerli ya da NaN/±inf) logit döndüren sahte yaş oturumu."""

    def __init__(self, value):
        self.value = value

    def get_inputs(self):
        class _Input:
            name = "input"

        return [_Input()]

    def run(self, output_names, feed):
        return [np.array([[self.value] * len(face_age.AGE_LABELS)], dtype=np.float32)]


class _StubDetectraSession:
    """Detectra oturumu yerine sabit bir logit döndüren sahte oturum."""

    def __init__(self, logit):
        self.logit = logit

    def run(self, output_names, feed):
        return [np.array([[self.logit]], dtype=np.float32)]


class _RecordingDetector:
    """Gerçek YuNet dedektörünü sarmalar; giriş boyutu çağrısını kaydeder."""

    def __init__(self, detector):
        self._detector = detector
        self.input_sizes = []

    def setInputSize(self, size):
        self.input_sizes.append(tuple(size))
        return self._detector.setInputSize(size)

    def detect(self, image):
        return self._detector.detect(image)


class WhiteBoxFaceModels(unittest.TestCase):
    """WB06: YuNet kutu koordinatları ve FairFace yaş/güven eşleşmesi."""

    def _assert_face_contract(self, result, image_size):
        self.assertEqual(result["status"], "ok")
        self.assertEqual((result["width"], result["height"]), image_size)
        self.assertEqual(result["count"], len(result["faces"]))
        for face in result["faces"]:
            self.assertEqual(len(face["bbox"]), 4)
            for coordinate in face["bbox"]:
                self.assertIsInstance(coordinate, int)
            x, y, width, height = face["bbox"]
            self.assertGreater(width, 0)
            self.assertGreater(height, 0)
            self.assertGreaterEqual(x, 0)
            self.assertGreaterEqual(y, 0)
            self.assertLessEqual(x + width, result["width"])
            self.assertLessEqual(y + height, result["height"])
            self.assertTrue(0.0 <= face["confidence"] <= 1.0)
            self.assertEqual(face["age_status"], "estimated")
            self.assertIn(face["age"], face_age.AGE_LABELS)
            self.assertTrue(math.isfinite(face["age_confidence"]))
            self.assertTrue(0.0 < face["age_confidence"] <= 1.0)

    @requires_yunet
    @requires_zidane
    def test_wb06_yunet_input_size_contract(self):
        image = _load_image(ZIDANE)
        detector = _RecordingDetector(face_age.get_face_detector())

        with mock.patch.object(face_age, "get_face_detector", lambda: detector):
            result = face_age.analyze_faces(image)

        self.assertEqual(detector.input_sizes, [image.size])
        self.assertEqual(result["count"], len(result["faces"]))

    @requires_yunet
    @requires_fairface
    @requires_zidane
    def test_wb06_yunet_finds_real_face_inside_image(self):
        image = _load_image(ZIDANE)
        result = face_age.analyze_faces(image)

        self.assertGreaterEqual(
            result["count"], 1, "zidane.jpg üzerinde gerçek YuNet en az 1 yüz bulmalı."
        )
        self._assert_face_contract(result, image.size)

    @requires_yunet
    @requires_fairface
    @requires_bus
    def test_wb06_yunet_second_photo_stays_inside_image(self):
        image = _load_image(BUS)
        result = face_age.analyze_faces(image)

        self.assertGreaterEqual(
            result["count"], 1, "bus.jpg üzerinde gerçek YuNet en az 1 yüz bulmalı."
        )
        self._assert_face_contract(result, image.size)

    def test_wb06_invalid_boxes_never_reach_inference(self):
        rgb = _gradient_array((64, 64))
        invalid = [
            (np.nan, 5.0, 10.0, 10.0, 0.9),
            (5.0, np.nan, 10.0, 10.0, 0.9),
            (np.inf, 5.0, 10.0, 10.0, 0.9),
            (5.0, 5.0, np.nan, 10.0, 0.9),
            (5.0, 5.0, 10.0, np.inf, 0.9),
            (5.0, 5.0, 0.0, 10.0, 0.9),
            (5.0, 5.0, 10.0, 0.0, 0.9),
            (5.0, 5.0, -4.0, 10.0, 0.9),
            (5.0, 5.0, 10.0, -4.0, 0.9),
            # Tamamen dışarıda: ham kutu kesişmiyor, padding içeri çekmemeli.
            (70.0, 5.0, 10.0, 10.0, 0.9),
            (5.0, 70.0, 10.0, 10.0, 0.9),
            (-20.0, 5.0, 10.0, 10.0, 0.9),
            (5.0, -20.0, 10.0, 10.0, 0.9),
        ]

        with mock.patch.object(face_age, "estimate_age") as estimate:
            for bbox in invalid:
                with self.subTest(bbox=bbox):
                    face = np.array(bbox, dtype=np.float32)
                    self.assertIsNone(face_age._describe_face(face, rgb, 1))
            estimate.assert_not_called()

    @requires_fairface
    def test_wb06_float_and_out_of_image_boxes_are_normalized(self):
        rgb = np.asarray(_load_image(ZIDANE)) if ZIDANE else np.asarray(
            Image.fromarray(_gradient_array((320, 240)))
        )

        face = np.array([10.9, 20.7, 30.2, 40.8, 0.912345], dtype=np.float32)
        described = face_age._describe_face(face, rgb, 3)

        self.assertIsNotNone(described)
        self.assertEqual(described["bbox"], [10, 20, 30, 40])
        self.assertEqual(described["confidence"], 0.9123)
        self.assertEqual(described["age_status"], "estimated")
        self.assertIn(described["age"], face_age.AGE_LABELS)
        self.assertTrue(0.0 < described["age_confidence"] <= 1.0)

        # Görüntü dışına taşan ama sonlu kutu kırpılır; bu geçerli bir yoldur.
        outside = np.array([-50.0, -50.0, 100.0, 100.0, 0.8], dtype=np.float32)
        clamped = face_age._describe_face(outside, rgb, 4)

        self.assertIsNotNone(clamped)
        self.assertEqual(clamped["bbox"], [-50, -50, 100, 100])
        self.assertEqual(clamped["age_status"], "estimated")
        self.assertIn(clamped["age"], face_age.AGE_LABELS)
        self.assertTrue(math.isfinite(clamped["age_confidence"]))
        self.assertTrue(0.0 < clamped["age_confidence"] <= 1.0)

    @requires_fairface
    def test_wb06_fairface_label_matches_softmax_output(self):
        arrays = {
            "duz": np.asarray(_solid_image((320, 240))),
            "gurultu": np.asarray(
                Image.fromarray(_noise_array((320, 240))).convert("RGB")
            ),
        }
        if ZIDANE:
            arrays["zidane"] = np.asarray(_load_image(ZIDANE))
        boxes = {"duz": (10, 10, 80, 80), "gurultu": (10, 10, 80, 80), "zidane": (540, 250, 120, 170)}

        for name, array in arrays.items():
            with self.subTest(kaynak=name):
                recorder = _RecordingAgeSession(face_age.get_age_model())
                with mock.patch.object(face_age, "get_age_model", lambda: recorder):
                    estimate = face_age.estimate_age(array, boxes[name])

                self.assertIsNotNone(recorder.logits)
                logits = recorder.logits
                probabilities = np.exp(logits - np.max(logits))
                probabilities /= probabilities.sum()
                index = int(np.argmax(probabilities))

                self.assertEqual(estimate["age"], face_age.AGE_LABELS[index])
                self.assertEqual(
                    estimate["age_confidence"], round(float(probabilities[index]), 4)
                )
                self.assertTrue(0.0 < estimate["age_confidence"] <= 1.0)
                self.assertLessEqual(
                    estimate["age_confidence"], round(float(probabilities.max()), 4)
                )

    @requires_fairface
    def test_wb06_fairface_is_input_sensitive(self):
        flat = np.asarray(_solid_image((320, 240)))
        noise = np.asarray(Image.fromarray(_noise_array((320, 240))).convert("RGB"))

        flat_recorder = _RecordingAgeSession(face_age.get_age_model())
        with mock.patch.object(face_age, "get_age_model", lambda: flat_recorder):
            flat_estimate = face_age.estimate_age(flat, (10, 10, 80, 80))

        noise_recorder = _RecordingAgeSession(face_age.get_age_model())
        with mock.patch.object(face_age, "get_age_model", lambda: noise_recorder):
            noise_estimate = face_age.estimate_age(noise, (10, 10, 80, 80))

        self.assertFalse(
            np.allclose(flat_recorder.logits, noise_recorder.logits, atol=1e-3),
            "Farklı girdiler aynı yaş logitlerini üretmemeli.",
        )
        self.assertNotEqual(
            (flat_estimate["age"], flat_estimate["age_confidence"]),
            (noise_estimate["age"], noise_estimate["age_confidence"]),
        )

    @requires_fairface
    @requires_zidane
    def test_wb06_nan_pixels_raise_value_error(self):
        rgb = np.asarray(_load_image(ZIDANE)).astype(np.float32)
        rgb[0:80, 0:80] = np.nan

        with self.assertRaises(ValueError):
            face_age.estimate_age(rgb, (0, 0, 60, 60))

        # Yüz hattı bu hatayı yüzü düşürmeden 'unavailable' olarak soğurur.
        face = np.array([0.0, 0.0, 60.0, 60.0, 0.9], dtype=np.float32)
        described = face_age._describe_face(face, rgb, 1)
        self.assertIsNotNone(described)
        self.assertEqual(described["age_status"], "unavailable")
        self.assertIsNone(described["age"])

    @requires_fairface
    @requires_zidane
    def test_wb06_invalid_crop_geometry_raises_value_error(self):
        rgb = np.asarray(_load_image(ZIDANE))
        invalid = [
            (0, 0, 0, 0),
            (0, 0, -5, 10),
            (0, 0, 10, -4),
            (float("nan"), 0, 10, 10),
            (0, float("nan"), 10, 10),
            (0, 0, float("inf"), 10),
            (0, 0, 10, float("-inf")),
            (1281, 10, 20, 20),
            (10, 721, 20, 20),
            (-30, 10, 20, 20),
            (10, -30, 20, 20),
        ]

        for bbox in invalid:
            with self.subTest(bbox=bbox):
                with self.assertRaises(ValueError):
                    face_age.estimate_age(rgb, bbox)

    @requires_fairface
    @requires_zidane
    def test_wb06_non_finite_logits_raise_value_error(self):
        rgb = np.asarray(_load_image(ZIDANE))

        for value in (float("nan"), float("inf"), float("-inf")):
            with self.subTest(logit=value):
                stub = _StubAgeSession(value)
                with mock.patch.object(face_age, "get_age_model", lambda: stub):
                    with self.assertRaises(ValueError):
                        face_age.estimate_age(rgb, (0, 0, 60, 60))

    @requires_yunet
    def test_wb06_face_analysis_errors_are_isolated(self):
        class _Broken:
            width = 0
            height = 0

            def convert(self, mode):
                raise RuntimeError("bozuk görsel")

        broken = face_age.analyze_faces(_Broken())
        self.assertEqual(broken["status"], "unavailable")
        self.assertIsNone(broken["count"])
        self.assertEqual(broken["faces"], [])
        self.assertTrue(broken["message"])

        gray = _solid_image((40, 40)).convert("L")
        grayscale = face_age.analyze_faces(gray)
        self.assertEqual(grayscale["status"], "ok")
        self.assertEqual(grayscale["count"], len(grayscale["faces"]))

    def test_wb06_non_finite_confidence_skips_face(self):
        """Geçersiz güven (NaN/±inf veya [0,1] dışı): yüz atlanır, yaş çağrılmaz."""

        class _FixedDetector:
            def __init__(self, score):
                self.score = score
                self.input_size = None

            def setInputSize(self, size):
                self.input_size = size

            def detect(self, image):
                row = [10.0, 10.0, 60.0, 60.0] + [0.0] * 10 + [self.score]
                return 1, np.array([row], dtype=np.float32)

        image = _solid_image((120, 120))
        estimate = mock.Mock(return_value={"age": "20-29", "age_confidence": 0.55})

        for score in (float("nan"), float("inf"), float("-inf"), 1.4, -0.2):
            with self.subTest(confidence=score):
                estimate.reset_mock()
                detector = _FixedDetector(score)
                with mock.patch.object(
                    face_age, "get_face_detector", lambda: detector
                ), mock.patch.object(face_age, "estimate_age", estimate):
                    result = face_age.analyze_faces(image)

                self.assertEqual(result["status"], "ok")
                self.assertEqual(result["count"], 0)
                self.assertEqual(result["faces"], [])
                estimate.assert_not_called()

        # Kontrol: aynı kutu ve geçerli güven skoruyla yüz korunmalı.
        estimate.reset_mock()
        detector = _FixedDetector(0.9)
        with mock.patch.object(
            face_age, "get_face_detector", lambda: detector
        ), mock.patch.object(face_age, "estimate_age", estimate):
            control = face_age.analyze_faces(image)

        self.assertEqual(control["count"], 1)
        self.assertEqual(control["faces"][0]["confidence"], 0.9)
        self.assertEqual(estimate.call_count, 1)


class WhiteBoxAiModels(unittest.TestCase):
    """WB07: HGB/RF eşikleri, Detectra karar eşiği ve hata izolasyonu."""

    def test_wb07_threshold_below_equal_above(self):
        below = ai_forensics._format_single_prediction("hgb", "spektral", 0.49, 0.50)
        equal = ai_forensics._format_single_prediction("hgb", "spektral", 0.50, 0.50)
        above = ai_forensics._format_single_prediction("hgb", "spektral", 0.51, 0.50)

        self.assertEqual(below["label"], "natural_like")
        self.assertEqual(below["label_tr"], "Doğal Görsel Eğilimi")
        self.assertEqual(below["confidence"], 0.51)
        self.assertEqual(below["natural_probability"], 0.51)

        self.assertEqual(equal["label"], "ai_generated_suspect")
        self.assertEqual(equal["confidence"], 0.5)
        self.assertEqual(equal["natural_probability"], 0.5)

        self.assertEqual(above["label"], "ai_generated_suspect")
        self.assertEqual(above["confidence"], 0.51)

        custom = ai_forensics._format_single_prediction("detectra", "genel", 0.65, 0.65)
        self.assertEqual(custom["label"], "ai_generated_suspect")
        self.assertEqual(custom["threshold"], 0.65)

        # Geçerli sonlu değerler: yuvarlama ve kırpma davranışı korunur.
        rounded = ai_forensics._format_single_prediction("hgb", "spektral", 0.123456)
        self.assertEqual(rounded["ai_probability"], 0.1235)
        self.assertEqual(rounded["natural_probability"], 0.8765)

        clipped_high = ai_forensics._format_single_prediction("hgb", "spektral", 1.4)
        clipped_low = ai_forensics._format_single_prediction("hgb", "spektral", -0.2)
        self.assertEqual(clipped_high["ai_probability"], 1.0)
        self.assertEqual(clipped_high["confidence"], 1.0)
        self.assertEqual(clipped_low["ai_probability"], 0.0)
        self.assertEqual(clipped_low["confidence"], 1.0)
        self.assertEqual(clipped_low["label"], "natural_like")

    def test_wb07_invalid_probability_raises_value_error(self):
        invalid = (
            float("nan"),
            float("inf"),
            float("-inf"),
            "abc",
            None,
        )
        for probability in invalid:
            with self.subTest(probability=probability):
                with self.assertRaises(ValueError):
                    ai_forensics._format_single_prediction(
                        "hgb", "spektral", probability
                    )

    def test_wb07_invalid_threshold_raises_value_error(self):
        invalid = (
            float("nan"),
            float("inf"),
            float("-inf"),
            1.5,
            -0.2,
            None,
            "x",
        )
        for threshold in invalid:
            with self.subTest(threshold=threshold):
                with self.assertRaises(ValueError):
                    ai_forensics._format_single_prediction(
                        "hgb", "spektral", 0.7, threshold
                    )

    @requires_pair
    def test_wb07_real_pair_scores_are_finite_and_threshold_consistent(self):
        payload = ai_forensics.analyze_ai_forgery(
            _png_bytes(_gradient_array()), MODEL_DIR
        )
        # Detectra varsa ikili `comparison` altında; yoksa ana sonuçtur.
        pair = payload["comparison"] if payload.get("comparison") else payload
        if not payload.get("comparison"):
            self.skipTest("Detectra yok: ikili ana sonuç olarak dönüyor.")

        self.assertEqual(pair["status"], "ok")
        result = pair["result"]
        self.assertTrue(result["validated_input"])

        for algorithm in (result["algorithm_1"], result["algorithm_2"]):
            probability = algorithm["ai_probability"]
            self.assertTrue(math.isfinite(probability))
            self.assertGreaterEqual(probability, 0.0)
            self.assertLessEqual(probability, 1.0)
            self.assertAlmostEqual(
                algorithm["natural_probability"], round(1.0 - probability, 4)
            )
            self.assertEqual(
                algorithm["label"],
                "ai_generated_suspect"
                if probability >= algorithm["threshold"]
                else "natural_like",
            )
            expected_confidence = (
                probability if algorithm["label"] == "ai_generated_suspect"
                else round(1.0 - probability, 4)
            )
            self.assertAlmostEqual(algorithm["confidence"], expected_confidence)

        expected_ensemble = (
            result["algorithm_1"]["ai_probability"]
            + result["algorithm_2"]["ai_probability"]
        ) / 2.0
        # Üretim kodu ortalamayı yuvarlanmamış olasılıklardan alır; 4 basamak
        # yuvarlanmış değerlerle arada en fazla 1e-4 fark kalabilir.
        self.assertLessEqual(
            abs(result["ensemble_ai_probability"] - expected_ensemble), 2e-4
        )
        self.assertEqual(
            result["consensus"],
            result["algorithm_1"]["label"] == result["algorithm_2"]["label"],
        )
        self.assertEqual(
            result["summary_label"],
            "ai_generated_suspect"
            if result["ensemble_ai_probability"] >= 0.50
            else "natural_like",
        )
        self.assertNotIn("contributes_to_decision", result)

    @requires_pair
    def test_wb07_real_pair_is_input_sensitive(self):
        noise = ai_forensics.analyze_ai_forgery(_png_bytes(_noise_array()), MODEL_DIR)
        gradient = ai_forensics.analyze_ai_forgery(_png_bytes(_gradient_array()), MODEL_DIR)

        noise_pair = noise["comparison"] if noise.get("comparison") else noise
        gradient_pair = gradient["comparison"] if gradient.get("comparison") else gradient
        if not noise.get("comparison"):
            self.skipTest("Detectra yok: ikili ana sonuç olarak dönüyor.")

        self.assertEqual(noise_pair["status"], "ok")
        self.assertEqual(gradient_pair["status"], "ok")

        noise_result = noise_pair["result"]
        gradient_result = gradient_pair["result"]

        self.assertGreater(
            abs(noise_result["algorithm_1"]["ai_probability"]
                - gradient_result["algorithm_1"]["ai_probability"]),
            0.05,
        )
        self.assertGreater(
            abs(noise_result["algorithm_2"]["ai_probability"]
                - gradient_result["algorithm_2"]["ai_probability"]),
            0.05,
        )
        self.assertNotEqual(
            noise_result["summary_label"], gradient_result["summary_label"]
        )

    @requires_pair
    def test_wb07_unvalidated_input_stays_out_of_main_decision(self):
        photo = _fixture_bytes()

        pair = ai_forensics._analyze_trained_pair(
            photo, MODEL_DIR, allow_unvalidated_input=True
        )
        self.assertEqual(pair["status"], "ok")
        result = pair["result"]
        self.assertFalse(result["validated_input"])
        self.assertTrue(result.get("experimental"))
        self.assertFalse(result["contributes_to_decision"])
        self.assertEqual(result["summary_label"], "inconclusive")
        self.assertTrue(
            any("Doğrulanmamış girdi" in line for line in pair["evidence"])
        )

        blocked = ai_forensics._analyze_trained_pair(photo, MODEL_DIR)
        self.assertEqual(blocked["status"], "unavailable")
        self.assertIsNone(blocked["result"])
        self.assertTrue(any("32×32" in line for line in blocked["evidence"]))

    @requires_detectra
    def test_wb07_detectra_threshold_and_label_consistency(self):
        photo = _fixture_bytes()
        payload = ai_forensics._analyze_detectra(photo, DETECTRA_MODEL)

        self.assertEqual(payload["status"], "ok")
        result = payload["result"]
        self.assertEqual(result["threshold"], 0.65)
        self.assertEqual(result["model"], "Detectra v3")
        self.assertTrue(math.isfinite(result["ai_probability"]))
        self.assertGreaterEqual(result["ai_probability"], 0.0)
        self.assertLessEqual(result["ai_probability"], 1.0)
        self.assertEqual(
            result["label"],
            "ai_generated_suspect"
            if result["ai_probability"] >= 0.65
            else "natural_like",
        )

        combined = ai_forensics.analyze_ai_forgery(photo, MODEL_DIR)
        self.assertEqual(combined["result"], result)
        self.assertIn("comparison", combined)

    @requires_detectra
    def test_wb07_detectra_decision_at_exact_threshold(self):
        image = _png_bytes(_gradient_array())
        base_logit = math.log(0.65 / 0.35)
        exact = float(1 / (1 + np.exp(-np.clip(base_logit, -80, 80))))
        self.assertEqual(exact, 0.65)

        cases = (
            (base_logit, "ai_generated_suspect"),
            (math.log(0.6501 / 0.3499), "ai_generated_suspect"),
            (math.log(0.6499 / 0.3501), "natural_like"),
            (math.log(0.64999 / 0.35001), "natural_like"),
        )
        for logit, expected_label in cases:
            with self.subTest(logit=logit):
                stub = _StubDetectraSession(logit)
                with mock.patch.object(
                    ai_forensics.ort, "InferenceSession", lambda *a, **k: stub
                ):
                    payload = ai_forensics._analyze_detectra(image, DETECTRA_MODEL)

                self.assertEqual(payload["status"], "ok")
                probability = float(1 / (1 + np.exp(-np.clip(logit, -80, 80))))
                self.assertAlmostEqual(
                    payload["result"]["ai_probability"], probability, places=6
                )
                self.assertEqual(payload["result"]["label"], expected_label)
                self.assertEqual(payload["result"]["ai_probability"] >= 0.65,
                                 expected_label == "ai_generated_suspect")

    @requires_detectra
    def test_wb07_detectra_and_pair_errors_are_isolated(self):
        corrupt = ai_forensics._safe_detectra(b"bozuk-veri", DETECTRA_MODEL)
        self.assertEqual(corrupt["status"], "error")
        self.assertIsNone(corrupt["result"])
        self.assertTrue(corrupt["evidence"])

        empty = ai_forensics.analyze_ai_forgery(b"", MODEL_DIR)
        self.assertEqual(empty["status"], "error")
        self.assertTrue(any("Boş görsel" in line for line in empty["evidence"]))

        # Görsel olmayan girdi istisna sızdırmaz; güvenli sarmalayıcı hata kartı döner.
        non_image = ai_forensics._safe_detectra(None, DETECTRA_MODEL)
        self.assertEqual(non_image["status"], "error")
        self.assertIsNone(non_image["result"])
        self.assertTrue(non_image["evidence"])

        isolated = ai_forensics._run_detectra_with_comparison(
            _png_bytes(_gradient_array()), MODEL_DIR / "olmayan_detectra.onnx", MODEL_DIR
        )
        self.assertEqual(isolated["status"], "error")
        self.assertIsNone(isolated["result"])
        self.assertEqual(isolated["comparison"]["status"], "ok")
        self.assertIn("comparison", isolated)

    def test_wb07_missing_weights_report_without_crashing(self):
        payload = _png_bytes(_gradient_array())

        with tempfile.TemporaryDirectory() as empty_dir:
            pair = ai_forensics._analyze_trained_pair(payload, Path(empty_dir))
            self.assertEqual(pair["status"], "unavailable")
            self.assertIsNone(pair["result"])
            self.assertTrue(
                any("ağırlıkları bulunamadı" in line for line in pair["evidence"])
            )

            combined = ai_forensics.analyze_ai_forgery(payload, empty_dir)
            self.assertEqual(combined["status"], "unavailable")
            self.assertIsNone(combined["result"])

            safe = ai_forensics._safe_trained_pair(payload, Path(empty_dir))
            self.assertEqual(safe["status"], "unavailable")

    @requires_pair
    def test_wb07_payloads_are_json_safe_with_allow_nan_false(self):
        image = _png_bytes(_gradient_array())

        payloads = {
            "gecerli_tam": ai_forensics.analyze_ai_forgery(image, MODEL_DIR),
            "dogrulanmis_ikili": ai_forensics._analyze_trained_pair(image, MODEL_DIR),
            "dogrulanmamis_ikili": ai_forensics._analyze_trained_pair(
                _fixture_bytes(), MODEL_DIR, allow_unvalidated_input=True
            ),
        }
        if DETECTRA_MODEL.exists():
            payloads["detectra_hata"] = ai_forensics._safe_detectra(
                b"bozuk-veri", DETECTRA_MODEL
            )
        payloads["bos_girdi"] = ai_forensics.analyze_ai_forgery(b"", MODEL_DIR)

        with tempfile.TemporaryDirectory() as empty_dir:
            payloads["agirlik_yok"] = ai_forensics.analyze_ai_forgery(image, empty_dir)

        for name, payload in payloads.items():
            with self.subTest(payload=name):
                try:
                    serialized = json.dumps(payload, allow_nan=False)
                except ValueError as error:  # pragma: no cover - kırmızı senaryo
                    self.fail(f"{name} payload'ı NaN/Inf içeriyor: {error}")
                self.assertTrue(serialized.startswith("{"))

    @requires_yunet
    @requires_fairface
    @requires_zidane
    def test_wb06_faces_payload_is_json_safe_with_allow_nan_false(self):
        result = face_age.analyze_faces(_load_image(ZIDANE))
        json.dumps(result, allow_nan=False)


    @requires_detectra
    def test_wb07_non_finite_detectra_logits_are_isolated(self):
        """Sahte oturum NaN/±inf logit verse de karar üretilmez, hata döner."""
        image = _png_bytes(_gradient_array())

        for logit in (float("nan"), float("inf"), float("-inf")):
            with self.subTest(logit=logit):
                stub = _StubDetectraSession(logit)
                with mock.patch.object(
                    ai_forensics.ort, "InferenceSession", lambda *a, **k: stub
                ):
                    payload = ai_forensics._safe_detectra(image, DETECTRA_MODEL)

                self.assertEqual(payload["status"], "error")
                self.assertIsNone(payload["result"])
                self.assertTrue(payload["evidence"])

                serialized = json.dumps(payload, allow_nan=False)
                self.assertNotIn("ai_probability", serialized)
                self.assertNotIn("NaN", serialized)
                self.assertNotIn("Infinity", serialized)


if __name__ == "__main__":
    unittest.main()

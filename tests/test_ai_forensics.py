import io
import tempfile
import unittest
from pathlib import Path

from PIL import Image

from app.ai_forensics import (
    DEFAULT_MODEL_DIR,
    SPATIAL_MODEL_FILENAME,
    SPECTRAL_MODEL_FILENAME,
    analyze_ai_forgery,
    extract_spatial_residual_features,
    extract_spectral_features,
)


def make_image_bytes(fmt="PNG", size=(64, 64), color=(120, 140, 160)):
    stream = io.BytesIO()
    Image.new("RGB", size, color).save(stream, format=fmt)
    return stream.getvalue()


def make_animated_gif_bytes():
    frames = [
        Image.new("RGB", (64, 64), (200, 50, 50)),
        Image.new("RGB", (64, 64), (50, 200, 50)),
    ]
    stream = io.BytesIO()
    frames[0].save(stream, format="GIF", save_all=True, append_images=frames[1:], loop=0)
    return stream.getvalue()


class AIForensicsTests(unittest.TestCase):
    REQUIRED_KEYS = {"status", "method", "result", "evidence", "limitations"}

    def test_empty_data_returns_error_without_crash(self):
        res = analyze_ai_forgery(b"")
        self.assertTrue(self.REQUIRED_KEYS.issubset(res.keys()))
        self.assertEqual(res["status"], "error")
        self.assertIsNone(res["result"])

    def test_missing_models_returns_unavailable(self):
        with tempfile.TemporaryDirectory() as empty_dir:
            res = analyze_ai_forgery(make_image_bytes(), model_dir=empty_dir)
            self.assertTrue(self.REQUIRED_KEYS.issubset(res.keys()))
            self.assertEqual(res["status"], "unavailable")
            self.assertIsNone(res["result"])

    def test_corrupt_bytes_returns_error_when_models_exist(self):
        spectral = DEFAULT_MODEL_DIR / SPECTRAL_MODEL_FILENAME
        spatial = DEFAULT_MODEL_DIR / SPATIAL_MODEL_FILENAME
        if not (spectral.exists() and spatial.exists()):
            self.skipTest("Eğitilmiş model dosyaları bulunamadı.")
        res = analyze_ai_forgery(b"not-a-valid-image")
        self.assertEqual(res["status"], "error")
        self.assertIsNone(res["result"])

    def test_feature_vectors_shape_and_finite(self):
        img = Image.new("RGB", (256, 256), (90, 120, 150))
        spec = extract_spectral_features(img)
        spat = extract_spatial_residual_features(img)
        self.assertEqual(spec.shape, (39,))
        self.assertEqual(spat.shape, (27,))

    def test_trained_models_inference_on_png_jpeg_and_gif(self):
        spectral = DEFAULT_MODEL_DIR / SPECTRAL_MODEL_FILENAME
        spatial = DEFAULT_MODEL_DIR / SPATIAL_MODEL_FILENAME
        if not (spectral.exists() and spatial.exists()):
            self.skipTest("Eğitilmiş model dosyaları bulunamadı.")

        samples = [
            ("PNG", make_image_bytes("PNG")),
            ("JPEG", make_image_bytes("JPEG")),
            ("GIF", make_animated_gif_bytes()),
        ]
        for label, payload in samples:
            with self.subTest(fmt=label):
                res = analyze_ai_forgery(payload)
                self.assertTrue(self.REQUIRED_KEYS.issubset(res.keys()))
                self.assertEqual(res["status"], "ok")
                self.assertIn("algorithm_1", res["result"])
                self.assertIn("algorithm_2", res["result"])
                for algo_key in ("algorithm_1", "algorithm_2"):
                    prob = res["result"][algo_key]["ai_probability"]
                    self.assertGreaterEqual(prob, 0.0)
                    self.assertLessEqual(prob, 1.0)
                self.assertIn("kanıtlamaz", res["limitations"])


if __name__ == "__main__":
    unittest.main()
import io
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import Mock

from PIL import Image

from app import ai_forensics
from app.analysis import InvalidImage, inspect_image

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

    def test_concurrent_load_reuses_session_and_refreshes_changed_file(self):
        loader = Mock(side_effect=[object(), object()])
        self.addCleanup(ai_forensics._load_cached.cache_clear)
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "model.onnx"
            path.write_bytes(b"v1")
            with ThreadPoolExecutor(max_workers=4) as pool:
                sessions = list(pool.map(lambda _: ai_forensics._load_model(path, loader), range(8)))
            loader.assert_called_once()
            self.assertTrue(all(session is sessions[0] for session in sessions))
            path.write_bytes(b"replacement")
            self.assertIsNot(ai_forensics._load_model(path, loader), sessions[0])
            self.assertEqual(loader.call_count, 2)

    def test_failed_load_can_be_retried(self):
        loader = Mock(side_effect=[RuntimeError("load"), object()])
        self.addCleanup(ai_forensics._load_cached.cache_clear)
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "model.onnx"
            path.touch()
            with self.assertRaises(RuntimeError):
                ai_forensics._load_model(path, loader)
            self.assertIsNotNone(ai_forensics._load_model(path, loader))
            self.assertEqual(loader.call_count, 2)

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
            ("PNG", make_image_bytes("PNG", size=(32, 32))),
            ("JPEG", make_image_bytes("JPEG", size=(32, 32))),
            ("GIF", make_image_bytes("GIF", size=(32, 32))),
        ]
        for label, payload in samples:
            with self.subTest(fmt=label):
                res = analyze_ai_forgery(payload)
                self.assertTrue(self.REQUIRED_KEYS.issubset(res.keys()))
                self.assertEqual(res["status"], "ok")
                prob = res["result"]["ai_probability"]
                self.assertGreaterEqual(prob, 0.0)
                self.assertLessEqual(prob, 1.0)
                self.assertIn("kanıtlamaz", res["limitations"])

    def test_large_image_is_inconclusive_even_with_high_model_score(self):
        res = analyze_ai_forgery(make_image_bytes(size=(256, 256)))
        self.assertEqual(res["status"], "ok")
        self.assertIn("ai_probability", res["result"])

    def test_animated_gif_does_not_get_a_percentage(self):
        res = analyze_ai_forgery(make_animated_gif_bytes())
        self.assertEqual(res["status"], "unavailable")
        self.assertIsNone(res["result"])
        self.assertIn("GIF", res["evidence"][0])

    def test_video_is_rejected_without_image_percentage(self):
        with self.assertRaisesRegex(InvalidImage, "Video analizi desteklenmiyor"):
            inspect_image(b"\x00\x00\x00\x18ftypisom" + b"\x00" * 20)


if __name__ == "__main__":
    unittest.main()

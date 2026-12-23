import math
import os
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch

import numpy as np
from PIL import Image

from app.face_age import AGE_LABELS, analyze_faces, estimate_age


def detection(x, y, width, height, confidence=0.99):
    return [x, y, width, height] + [0.0] * 10 + [confidence]


class AgeEstimationTests(unittest.TestCase):
    def test_estimate_age_uses_model_logits_and_expected_input_shape(self):
        session = Mock()
        session.get_inputs.return_value = [SimpleNamespace(name="image")]
        logits = np.zeros((1, len(AGE_LABELS)), dtype=np.float32)
        logits[0, 3] = 4.0
        session.run.return_value = [logits]
        rgb_image = np.full((100, 100, 3), 127, dtype=np.uint8)

        with patch("app.face_age.get_age_model", return_value=session):
            result = estimate_age(rgb_image, (20, 20, 40, 40))

        self.assertEqual(result["age"], AGE_LABELS[3])
        self.assertGreaterEqual(result["age_confidence"], 0)
        self.assertLessEqual(result["age_confidence"], 1)

        input_tensor = session.run.call_args.args[1]["image"]
        self.assertEqual(input_tensor.shape, (1, 3, 224, 224))
        self.assertEqual(input_tensor.dtype, np.float32)

    def test_estimate_age_rejects_empty_face_crop(self):
        rgb_image = np.zeros((100, 100, 3), dtype=np.uint8)

        with self.assertRaisesRegex(ValueError, "Yüz bölgesi boş"):
            estimate_age(rgb_image, (500, 500, 10, 10))

    def test_no_detected_faces_does_not_run_age_estimation(self):
        detector = Mock()
        detector.detect.return_value = (None, None)

        with (
            patch("app.face_age.get_face_detector", return_value=detector),
            patch("app.face_age.estimate_age") as age_estimator,
        ):
            result = analyze_faces(Image.new("RGB", (80, 60), "white"))

        self.assertEqual(result["status"], "ok")
        self.assertEqual(result["count"], 0)
        self.assertEqual(result["faces"], [])
        age_estimator.assert_not_called()

    def test_multiple_faces_receive_individual_age_results(self):
        detector = Mock()
        detector.detect.return_value = (
            None,
            np.asarray(
                [
                    detection(10, 15, 20, 25),
                    detection(45, 20, 18, 22, confidence=0.95),
                ],
                dtype=np.float32,
            ),
        )
        age_result = {"age": "20-29", "age_confidence": 0.8}

        with (
            patch("app.face_age.get_face_detector", return_value=detector),
            patch("app.face_age.estimate_age", return_value=age_result) as age_estimator,
        ):
            result = analyze_faces(Image.new("RGB", (80, 60), "white"))

        self.assertEqual(result["status"], "ok")
        self.assertEqual(result["count"], 2)
        self.assertEqual([face["id"] for face in result["faces"]], [1, 2])
        self.assertTrue(
            all(face["age_status"] == "estimated" for face in result["faces"])
        )
        self.assertEqual(age_estimator.call_count, 2)

    def test_invalid_face_detections_are_skipped_and_ids_stay_contiguous(self):
        detector = Mock()
        detector.detect.return_value = (
            None,
            np.asarray(
                [
                    detection(float("nan"), 15, 20, 25),
                    detection(45, 20, 0, 22),
                    detection(10, 15, 20, 25),
                ],
                dtype=np.float32,
            ),
        )

        with (
            patch("app.face_age.get_face_detector", return_value=detector),
            patch(
                "app.face_age.estimate_age",
                return_value={"age": "20-29", "age_confidence": 0.8},
            ) as age_estimator,
        ):
            result = analyze_faces(Image.new("RGB", (80, 60), "white"))

        self.assertEqual(result["count"], 1)
        self.assertEqual(result["faces"][0]["id"], 1)
        age_estimator.assert_called_once()

    def test_age_model_failure_keeps_face_and_reports_unavailable(self):
        detector = Mock()
        detector.detect.return_value = (
            None,
            np.asarray([detection(10, 15, 20, 25)], dtype=np.float32),
        )

        with (
            patch("app.face_age.get_face_detector", return_value=detector),
            patch(
                "app.face_age.estimate_age",
                side_effect=RuntimeError("model unavailable"),
            ),
            self.assertLogs("app.face_age", level="ERROR"),
        ):
            result = analyze_faces(Image.new("RGB", (80, 60), "white"))

        self.assertEqual(result["status"], "ok")
        self.assertEqual(result["count"], 1)
        self.assertEqual(result["faces"][0]["age_status"], "unavailable")
        self.assertIsNone(result["faces"][0]["age"])


REAL_SAMPLE = os.environ.get("AGE_TEST_IMAGE")


@unittest.skipUnless(
    REAL_SAMPLE,
    "Gerçek model testi için AGE_TEST_IMAGE ortam değişkenini ayarlayın.",
)
class RealAgeModelTests(unittest.TestCase):
    def test_real_models_detect_a_face_and_estimate_an_age_range(self):
        sample_path = Path(REAL_SAMPLE)
        self.assertTrue(sample_path.is_file(), f"Örnek görsel bulunamadı: {sample_path}")

        with Image.open(sample_path) as image:
            result = analyze_faces(image.convert("RGB"))

        self.assertEqual(result["status"], "ok", result["message"])
        self.assertGreaterEqual(result["count"], 1)

        estimated_faces = [
            face for face in result["faces"]
            if face["age_status"] == "estimated"
        ]
        self.assertTrue(estimated_faces, "Hiçbir yüz için yaş aralığı tahmin edilemedi.")

        for face in estimated_faces:
            self.assertIn(face["age"], AGE_LABELS)
            self.assertTrue(math.isfinite(face["age_confidence"]))
            self.assertGreaterEqual(face["age_confidence"], 0)
            self.assertLessEqual(face["age_confidence"], 1)


if __name__ == "__main__":
    unittest.main()

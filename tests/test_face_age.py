
import unittest
from unittest.mock import Mock, patch

import numpy as np
from PIL import Image

from app.face_age import analyze_faces


class FaceAgeTests(unittest.TestCase):

    def setUp(self):
        self.image = Image.new("RGB", (320, 240), "white")

    @patch("app.face_age.estimate_age")
    @patch("app.face_age.get_face_detector")
    def test_face_detected_and_age_estimated(self, detector_mock, age_mock):
        detector = Mock()
        detector.detect.return_value = (
            1,
            np.array([[50, 40, 80, 80, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.99]],
                     dtype=np.float32)
        )
        detector_mock.return_value = detector
        age_mock.return_value = {
            "age": "20-29",
            "age_confidence": 0.85
        }

        result = analyze_faces(self.image)

        self.assertEqual(result["status"], "ok")
        self.assertEqual(result["count"], 1)
        self.assertEqual(result["faces"][0]["age"], "20-29")
        self.assertEqual(result["faces"][0]["age_status"], "estimated")

    @patch("app.face_age.get_face_detector")
    def test_no_face_detected(self, detector_mock):
        detector = Mock()
        detector.detect.return_value = (1, None)
        detector_mock.return_value = detector

        result = analyze_faces(self.image)

        self.assertEqual(result["status"], "ok")
        self.assertEqual(result["count"], 0)
        self.assertEqual(result["faces"], [])

    @patch("app.face_age.estimate_age", side_effect=RuntimeError("model error"))
    @patch("app.face_age.get_face_detector")
    def test_age_model_failure_preserves_detected_face(
        self, detector_mock, age_mock
    ):
        detector = Mock()
        detector.detect.return_value = (
            1,
            np.array([[50, 40, 80, 80, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.99]],
                     dtype=np.float32)
        )
        detector_mock.return_value = detector

        with self.assertLogs("app.face_age", level="ERROR"):
            result = analyze_faces(self.image)

        self.assertEqual(result["status"], "ok")
        self.assertEqual(result["count"], 1)
        self.assertEqual(result["faces"][0]["age_status"], "unavailable")
        self.assertIsNone(result["faces"][0]["age"])

    @patch("app.face_age.get_face_detector", side_effect=RuntimeError("detector error"))
    def test_detector_failure_returns_unavailable(self, detector_mock):
        with self.assertLogs("app.face_age", level="ERROR"):
            result = analyze_faces(self.image)

        self.assertEqual(result["status"], "unavailable")
        self.assertEqual(result["faces"], [])

    @patch("app.face_age.estimate_age")
    @patch("app.face_age.get_face_detector")
    def test_invalid_face_coordinates_are_skipped(
        self, detector_mock, age_mock
    ):
        detector = Mock()
        detector.detect.return_value = (
            1,
            np.array([
                [50, 40, 80, 80, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.99],
                [10, 10, 0, 20, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.90],
                [np.nan, 10, 20, 20, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.90]
            ], dtype=np.float32)
        )
        detector_mock.return_value = detector
        age_mock.return_value = {
            "age": "30-39",
            "age_confidence": 0.75
        }

        result = analyze_faces(self.image)

        self.assertEqual(result["count"], 1)
        self.assertEqual(len(result["faces"]), 1)
        age_mock.assert_called_once()


if __name__ == "__main__":
    unittest.main()

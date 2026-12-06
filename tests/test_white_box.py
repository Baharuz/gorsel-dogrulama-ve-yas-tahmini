"""White-box tests: explicit branch paths, independent of model weights."""
import unittest
import io
import tempfile
from pathlib import Path
from unittest.mock import Mock, patch
from PIL import Image, PngImagePlugin
import numpy as np
from app.metadata import text_value, inspect_metadata
from app.forgery import analyze_copy_move
from app.analysis import match_faces_to_people
from app.face_age import analyze_faces
from app.ai_forensics import analyze_ai_forgery, SPECTRAL_MODEL_FILENAME, SPATIAL_MODEL_FILENAME


class WhiteBoxTests(unittest.TestCase):
    def test_wb01_metadata_encoding_branches(self):
        cases = [
            (b'ASCII\x00\x00\x00ComfyUI', 'ComfyUI'),
            (b'UNICODE\x00' + 'Midjourney'.encode('utf-16'), 'Midjourney'),
            (b'ordinary\x00', 'ordinary'),
            (42, '42'),
        ]
        for value, expected in cases:
            with self.subTest(value=value):
                self.assertEqual(text_value(value), expected)

    def test_wb02_metadata_match_and_no_match(self):
        image = Image.new('RGB', (32, 32))
        image.info.update({'Software': 'COMFYUI', 'description': 'notcomfyui',
                           'icc_profile': b'Midjourney'})
        fields, result = inspect_metadata(image)
        self.assertEqual(result['status'], 'indicator_found')
        self.assertEqual(result['matches'], ['comfyui'])
        self.assertEqual(len(result['evidence']), 1)
        self.assertNotIn('icc_profile', fields)
        image.info.clear()
        _, result = inspect_metadata(image)
        self.assertEqual(result['status'], 'no_indicator_found')
        self.assertEqual(result['evidence'], [])

    def test_wb03_orb_no_descriptors_early_return(self):
        result = analyze_copy_move(Image.new('RGB', (400, 300), 'white'))
        self.assertEqual(result['status'], 'insufficient_features')
        self.assertEqual(result['candidate_matches'], 0)
        self.assertEqual(result['regions'], [])
        self.assertIsNone(result['visualization'])

    def test_wb04_orb_accepted_and_rejected_groups(self):
        pixels = np.random.default_rng(42).integers(0, 256, (500, 700, 3), dtype=np.uint8)
        original = analyze_copy_move(Image.fromarray(pixels))
        self.assertEqual(original['status'], 'no_copy_evidence')
        pixels[280:440, 450:610] = pixels[60:220, 70:230]
        copied = analyze_copy_move(Image.fromarray(pixels))
        self.assertEqual(copied['status'], 'suspicious')
        self.assertGreaterEqual(copied['consistent_matches'], 8)
        self.assertTrue(copied['visualization'].startswith('data:image/jpeg;base64,'))

    def test_wb05_face_matching_all_three_branches(self):
        people = {'boxes': [[0, 0, 100, 100], [50, 0, 150, 100]]}
        faces = {'faces': [{'bbox': [10, 10, 10, 10]},
                           {'bbox': [60, 10, 10, 10]},
                           {'bbox': [200, 10, 10, 10]}]}
        result = match_faces_to_people(people, faces)['faces']
        self.assertEqual([f['person_match_status'] for f in result],
                         ['matched', 'ambiguous', 'unmatched'])
        self.assertEqual([f['person_id'] for f in result], [1, None, None])

    def test_wb06_face_detection_and_age_failure_branches(self):
        detector = Mock()
        image = Image.new('RGB', (80, 60), 'white')
        with patch('app.face_age.get_face_detector', return_value=detector):
            detector.detect.return_value = (None, None)
            self.assertEqual(analyze_faces(image)['count'], 0)

            detector.detect.return_value = (None, np.array([
                [np.nan, 1, 10, 10, 0.9],
                [1, 1, 0, 10, 0.9],
                [10, 10, 20, 20, 0.9],
            ]))
            with patch('app.face_age.estimate_age', side_effect=RuntimeError('model unavailable')):
                with self.assertLogs('app.face_age', level='ERROR'):
                    result = analyze_faces(image)
            self.assertEqual(result['count'], 1)
            self.assertEqual(result['faces'][0]['age_status'], 'unavailable')

            with patch('app.face_age.estimate_age', return_value={'age': '20-29', 'age_confidence': 0.8}):
                result = analyze_faces(image)
            self.assertEqual(result['faces'][0]['age_status'], 'estimated')
            self.assertEqual(result['faces'][0]['age'], '20-29')

    def test_wb07_ai_model_agreement_disagreement_and_load_error(self):
        pixels = np.random.default_rng(7).integers(0, 256, (64, 64, 3), dtype=np.uint8)
        stream = io.BytesIO()
        Image.fromarray(pixels).save(stream, 'PNG')
        with tempfile.TemporaryDirectory() as directory:
            for name in (SPECTRAL_MODEL_FILENAME, SPATIAL_MODEL_FILENAME):
                (Path(directory) / name).touch()
            def bundle(probability):
                model = Mock()
                model.predict_proba.return_value = np.array([[1 - probability, probability]])
                return {'model': model, 'threshold': 0.5}
            with patch('app.ai_forensics.joblib.load', side_effect=[bundle(0.8), bundle(0.7)]):
                agreed = analyze_ai_forgery(stream.getvalue(), model_dir=directory)
            self.assertEqual(agreed['status'], 'ok')
            self.assertTrue(agreed['result']['consensus'])
            with patch('app.ai_forensics.joblib.load', side_effect=[bundle(0.8), bundle(0.2)]):
                differed = analyze_ai_forgery(stream.getvalue(), model_dir=directory)
            self.assertEqual(differed['status'], 'ok')
            self.assertFalse(differed['result']['consensus'])
            with patch('app.ai_forensics.joblib.load', side_effect=RuntimeError('corrupt model')):
                failed = analyze_ai_forgery(stream.getvalue(), model_dir=directory)
            self.assertEqual(failed['status'], 'error')

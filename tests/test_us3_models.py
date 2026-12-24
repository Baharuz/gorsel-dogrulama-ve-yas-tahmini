"""US3 integration with the locally trained classifiers and Detectra."""

import io
import math
import tempfile
from pathlib import Path
import unittest
from unittest.mock import patch

from app import create_app
from app.ai_forensics import (
    DEFAULT_MODEL_DIR,
    DETECTRA_MODEL_FILENAME,
    SPATIAL_MODEL_FILENAME,
    SPECTRAL_MODEL_FILENAME,
)


class MultiModelApiTests(unittest.TestCase):
    def assert_probability(self, prediction):
        score = prediction['ai_probability']
        self.assertIn(type(score), (int, float))
        self.assertTrue(math.isfinite(score))
        self.assertGreaterEqual(score, 0)
        self.assertLessEqual(score, 1)

    def test_detectra_and_both_trained_classifiers_on_original_photo(self):
        required = (DETECTRA_MODEL_FILENAME, SPECTRAL_MODEL_FILENAME, SPATIAL_MODEL_FILENAME)
        missing = [name for name in required if not (DEFAULT_MODEL_DIR / name).is_file()]
        if missing:
            self.skipTest('Eksik yerel US3 modelleri: ' + ', '.join(missing))

        # Keep person and age model dependencies out of this forensics test.
        self.enterContext(patch('app.analysis.analyze_people',
                                return_value={'status': 'unavailable', 'boxes': []}))
        self.enterContext(patch('app.analysis.analyze_faces',
                                return_value={'status': 'unavailable', 'faces': []}))
        client = create_app({'TESTING': True}).test_client()
        photo = Path(__file__).parent / 'fixtures' / 'fruits_original.jpg'
        with photo.open('rb') as stream:
            response = client.post('/api/analyze', data={'image': (stream, photo.name)})

        self.assertEqual(response.status_code, 200)
        payload = response.get_json()
        primary = payload['ai_forensics']
        self.assertEqual(payload['ai_forgery'], primary)
        self.assertEqual(primary['status'], 'ok')
        self.assertIn('Detectra', primary['result']['model'])
        self.assert_probability(primary['result'])

        comparison = primary.get('comparison')
        self.assertIsInstance(comparison, dict, 'Missing ai_forensics.comparison')
        self.assertEqual(comparison['status'], 'ok')
        for key, model in (('algorithm_1', 'HistGradientBoosting'),
                           ('algorithm_2', 'Random Forest')):
            with self.subTest(algorithm=key):
                prediction = comparison['result'][key]
                self.assertIn(model, prediction['algorithm'])
                self.assert_probability(prediction)

    def test_model_directory_is_per_app_and_matches_health(self):
        photo = Path(__file__).parent / 'fixtures' / 'fruits_original.jpg'
        self.enterContext(patch('app.analysis.analyze_people', return_value={'status': 'unavailable'}))
        self.enterContext(patch('app.analysis.analyze_faces', return_value={'status': 'unavailable'}))
        with tempfile.TemporaryDirectory() as temp:
            client = create_app({'TESTING': True, 'MODEL_DIR': temp}).test_client()
            self.assertEqual(client.get('/api/health').json['models']['detectra'], 'missing')
            response = client.post('/api/analyze', data={'image': (io.BytesIO(photo.read_bytes()), photo.name)})
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json['ai_forensics']['status'], 'unavailable')
            self.assertIsNone(response.json['ai_forensics']['result'])
            (Path(temp) / DETECTRA_MODEL_FILENAME).write_bytes(b'invalid model')
            self.assertEqual(client.get('/api/health').json['models']['detectra'], 'ready')
            failed = client.post('/api/analyze', data={'image': (io.BytesIO(photo.read_bytes()), photo.name)})
            self.assertEqual(failed.json['ai_forensics']['status'], 'error')
            self.assertIsNone(failed.json['ai_forensics']['result'])
            self.assertNotIn(temp, failed.get_data(as_text=True))

    def test_missing_runtime_preserves_comparison_without_primary_score(self):
        from app import ai_forensics
        photo = Path(__file__).parent / 'fixtures' / 'fruits_original.jpg'
        with patch.object(ai_forensics, 'ort', None):
            health = create_app({'TESTING': True}).test_client().get('/api/health').json
            self.assertEqual(health['models']['onnxruntime'], 'unavailable')
            report = ai_forensics.analyze_ai_forgery(photo.read_bytes())
        self.assertEqual(report['status'], 'unavailable')
        self.assertIsNone(report['result'])
        self.assertEqual(report['comparison']['status'], 'ok')

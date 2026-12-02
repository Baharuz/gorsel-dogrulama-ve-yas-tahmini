from unittest.mock import patch
import io
import unittest

import numpy as np
from PIL import Image

from app import create_app
from app.forgery import analyze_copy_move


class OrbTests(unittest.TestCase):
    def setUp(self):
        people = patch('app.analysis.analyze_people', return_value={'status': 'unavailable'})
        people.start()
        self.addCleanup(people.stop)

    def fixture(self, copied=False):
        pixels = np.random.default_rng(42).integers(0, 256, (500, 700, 3), dtype=np.uint8)
        if copied:
            pixels[280:440, 450:610] = pixels[60:220, 70:230]
        return Image.fromarray(pixels)

    def test_textureless_is_inconclusive(self):
        result = analyze_copy_move(Image.new('RGB', (400, 300), 'white'))
        self.assertEqual(result['status'], 'insufficient_features')
        self.assertIsNone(result['visualization'])

    def test_independent_texture_has_no_evidence(self):
        result = analyze_copy_move(self.fixture())
        self.assertEqual(result['status'], 'no_copy_evidence')
        self.assertEqual(result['regions'], [])

    def test_copy_move_without_metadata_through_api(self):
        stream = io.BytesIO()
        self.fixture(True).save(stream, format='PNG')
        stream.seek(0)
        response = create_app({'TESTING': True}).test_client().post(
            '/api/analyze', data={'image': (stream, 'copy.png')})
        self.assertEqual(response.status_code, 200)
        result = response.json
        self.assertEqual(result['ai_metadata']['status'], 'no_indicator_found')
        self.assertEqual(result['forgery']['status'], 'suspicious')
        region = result['forgery']['regions'][0]
        self.assertGreaterEqual(region['matches'], 8)
        for source, target in zip(region['source_box'], region['target_box']):
            self.assertGreater(target, source)
        self.assertTrue(result['forgery']['visualization'].startswith('data:image/jpeg;base64,'))

    def test_processing_size_is_bounded(self):
        result = analyze_copy_move(Image.new('RGB', (2400, 1800), 'white'))
        self.assertEqual(result['analysis_size'], [1200, 900])

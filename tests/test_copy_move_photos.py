"""Photo based regression checks for the copy and move screen."""

import unittest
import io
from pathlib import Path
from unittest.mock import patch
from PIL import Image
from app.copy_move import inspect_copy_move
from app.analysis import inspect_image


FIXTURES = Path(__file__).parent / 'fixtures'


class CopyMovePhotoTests(unittest.TestCase):
    def test_original_photo(self):
        for method in ('ORB', 'AKAZE'):
            with self.subTest(method=method):
                self.assertEqual(inspect_copy_move(Image.open(FIXTURES / 'fruits_original.jpg'), method)['status'], 'no_evidence')

    def test_copied_region(self):
        for method in ('ORB', 'AKAZE'):
            with self.subTest(method=method):
                result = inspect_copy_move(Image.open(FIXTURES / 'fruits_copied.jpg'), method)
                self.assertEqual(result['status'], 'suspected')
                self.assertEqual(len(result['regions']), 2)

    def test_natural_repetition(self):
        for method in ('ORB', 'AKAZE'):
            with self.subTest(method=method):
                self.assertEqual(inspect_copy_move(Image.open(FIXTURES / 'chessboard_natural.jpg'), method)['status'], 'no_evidence')

    def test_api_returns_both_detectors_and_analysis_dimensions(self):
        image = Image.open(FIXTURES / 'fruits_copied.jpg').resize((1536, 1440))
        buffer = io.BytesIO()
        image.save(buffer, format='JPEG')
        with patch('app.analysis.analyze_people', return_value={'status': 'unavailable'}), \
             patch('app.analysis.analyze_faces', return_value={'status': 'unavailable', 'faces': []}), \
             patch('app.analysis.analyze_ai_forgery', return_value={'status': 'unavailable'}):
            result = inspect_image(buffer.getvalue())
        self.assertEqual(result['analysis_size'], {'width': 1200, 'height': 1125})
        self.assertEqual(result['copy_move']['status'], 'suspected')
        self.assertEqual(result['akaze']['status'], 'suspected')

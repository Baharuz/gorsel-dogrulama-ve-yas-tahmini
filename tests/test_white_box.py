"""White-box tests: explicit branch paths, independent of model weights."""
import unittest
from unittest.mock import patch
from PIL import Image, PngImagePlugin
import numpy as np
from app.metadata import text_value, inspect_metadata
from app.forgery import analyze_copy_move
from app.analysis import match_faces_to_people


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

"""HTTP regression tests with local images and no model dependencies."""

import base64
import io
from pathlib import Path
import unittest
from unittest.mock import patch

from PIL import Image

from app import create_app


def jpeg():
    stream = io.BytesIO()
    exif = Image.Exif()
    exif[274] = 6  # Rotate 90 degrees clockwise before analysis.
    exif[305] = 'ComfyUI'
    Image.new('RGB', (1600, 800), 'white').save(stream, 'JPEG', exif=exif)
    return stream.getvalue()


class ApiContractTests(unittest.TestCase):
    def setUp(self):
        self.ai = self.enterContext(patch('app.analysis.analyze_ai_forgery'))
        self.ai.return_value = {'status': 'unavailable', 'result': None,
                                'evidence': [], 'limitations': ''}
        self.people = self.enterContext(patch('app.analysis.analyze_people'))
        self.people.return_value = {'status': 'ok', 'boxes': [], 'count': 0}
        self.faces = self.enterContext(patch('app.analysis.analyze_faces'))
        self.faces.return_value = {'status': 'ok', 'faces': []}
        self.app = create_app({'TESTING': True})
        self.client = self.app.test_client()

    def upload(self, data, **kwargs):
        return self.client.post('/api/analyze', **kwargs, data={
            'image': (io.BytesIO(data), 'sample.jpg', 'image/jpeg')})

    def assert_error(self, response, status):
        self.assertEqual(response.status_code, status)
        self.assertTrue(response.is_json)
        self.assertEqual(set(response.json), {'error'})
        self.assertIsInstance(response.json['error'], str)
        self.assertTrue(response.json['error'].strip())

    def test_health_without_inference(self):
        response = self.client.get('/api/health')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json['status'], 'ok')
        self.assertIn(response.json['ai_engine'], ('legacy', 'detectra-v3'))
        self.ai.assert_not_called()

    def test_api_errors_are_json_and_skip_inference(self):
        self.assert_error(self.client.get('/api/unknown'), 404)
        self.assert_error(self.client.get('/api/analyze'), 405)
        self.assert_error(self.client.post('/api/analyze', json={'image': 'x'}), 400)
        self.assert_error(self.upload(b'not a JPEG'), 400)
        self.assert_error(self.upload(b'\x00\x00\x00\x18ftypmp42'), 400)
        self.app.config['MAX_CONTENT_LENGTH'] = 512
        self.assert_error(self.upload(jpeg()), 413)
        for model in (self.ai, self.people, self.faces):
            model.assert_not_called()

    def test_unexpected_api_error_hides_internal_details(self):
        @self.app.get('/api/test-failure')
        def fail():
            raise RuntimeError('internal-detail')

        with self.assertLogs(level='ERROR'):
            response = self.client.get('/api/test-failure')
        self.assert_error(response, 500)
        self.assertNotIn(b'internal-detail', response.data)

    def test_origin_checks_precede_multipart_parsing(self):
        self.app.config['MAX_CONTENT_LENGTH'] = 512
        for headers in ({'Origin': 'http://localhost.example'},
                        {'Origin': 'https://localhost'},
                        {'Origin': 'http://localhost:5000'},
                        {'Origin': 'http://localhost', 'Sec-Fetch-Site': 'cross-site'}):
            with self.subTest(headers=headers):
                self.assert_error(self.upload(jpeg(), headers=headers), 403)

    def test_original_metadata_and_oriented_preview_coordinates(self):
        self.people.return_value = {'status': 'ok', 'count': 2,
                                    'boxes': [[0, 0, 350, 900], [300, 0, 590, 900]]}
        self.faces.return_value = {'status': 'ok', 'faces': [
            {'bbox': [350, 100, 80, 100]}, {'bbox': [290, 100, 60, 80]},
            {'bbox': [200, 880, 80, 80]}]}
        data = jpeg()
        response = self.upload(data, headers={'Origin': 'http://localhost'})
        self.assertEqual(response.status_code, 200)
        result = response.json
        self.assertEqual(result['image'], {'format': 'JPEG', 'width': 1600,
                         'height': 800, 'frames': 1, 'bytes': len(data)})
        self.assertEqual(result['metadata']['EXIF Software'], 'ComfyUI')
        self.assertIn('comfyui', result['ai_metadata']['matches'])
        self.ai.assert_called_once_with(data)
        prefix, encoded = result['preview'].split(',', 1)
        self.assertEqual(prefix, 'data:image/jpeg;base64')
        with Image.open(io.BytesIO(base64.b64decode(encoded, validate=True))) as preview:
            self.assertEqual(preview.size, (600, 1200))
            self.assertEqual(preview.format, 'JPEG')
            self.assertNotIn(274, preview.getexif())
        for detector in (self.people, self.faces):
            self.assertEqual(detector.call_args.args[0].size, (600, 1200))
        self.assertEqual(result['analysis_size'], {'width': 600, 'height': 1200})
        self.assertEqual(result['forgery']['analysis_size'], [600, 1200])
        self.assertEqual(result['people']['boxes'], self.people.return_value['boxes'])
        matches = [(face['person_id'], face['person_match_status'])
                   for face in result['faces']['faces']]
        self.assertEqual(matches, [(2, 'matched'), (None, 'ambiguous'), (None, 'unmatched')])

    def test_real_copy_regions_use_bounded_corner_coordinates(self):
        data = (Path(__file__).parent / 'fixtures' / 'fruits_copied.jpg').read_bytes()
        response = self.upload(data)
        self.assertEqual(response.status_code, 200)
        result = response.json
        size = result['analysis_size']
        for key in ('copy_move', 'akaze'):
            with self.subTest(key=key):
                self.assertEqual(result[key]['status'], 'suspected')
                self.assertEqual(len(result[key]['regions']), 2)
                for x1, y1, x2, y2 in result[key]['regions']:
                    self.assertTrue(0 <= x1 < x2 <= size['width'])
                    self.assertTrue(0 <= y1 < y2 <= size['height'])

    def test_dev_alias_preserves_full_model_output(self):
        self.ai.return_value = {'status': 'ok', 'result': {'consensus': False},
                                'evidence': ['test'], 'limitations': 'test'}
        result = self.upload(jpeg()).json
        self.assertEqual(result['ai_forensics'], self.ai.return_value)
        self.assertEqual(result.get('ai_forgery'), result['ai_forensics'])
        self.ai.assert_called_once()

    def test_model_exception_is_isolated_and_private(self):
        self.ai.side_effect = RuntimeError('private-model-path')
        response = self.upload(jpeg())
        self.assertNotIn(b'private-model-path', response.data)
        self.assertEqual(response.status_code, 200)
        result = response.json
        self.assertIn(result['ai_forensics']['status'], ('error', 'unavailable'))
        self.assertEqual(result['ai_forgery'], result['ai_forensics'])
        self.assertEqual(result['people']['status'], 'ok')
        self.assertEqual(result['faces']['status'], 'ok')
        self.assertIn('comfyui', result['ai_metadata']['matches'])
        self.assertEqual(result['forgery']['status'], 'insufficient_features')

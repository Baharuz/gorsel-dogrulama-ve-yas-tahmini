from unittest.mock import patch
import io
import unittest
from PIL import Image, PngImagePlugin
from app import create_app


def picture(fmt='PNG', marker=None):
    stream = io.BytesIO()
    kwargs = {}
    if marker:
        info = PngImagePlugin.PngInfo()
        info.add_text('Software', marker)
        kwargs['pnginfo'] = info
    Image.new('RGB', (32, 24), 'white').save(stream, format=fmt, **kwargs)
    stream.seek(0)
    return stream


class UploadTests(unittest.TestCase):
    def setUp(self):
        people = patch('app.analysis.analyze_people', return_value={'status': 'unavailable'})
        people.start()
        self.addCleanup(people.stop)
        self.client = create_app({'TESTING': True}).test_client()

    def upload(self, stream, name='image.png'):
        return self.client.post('/api/analyze', data={'image': (stream, name)})

    def test_home_and_health(self):
        self.assertEqual(self.client.get('/').status_code, 200)
        self.assertEqual(self.client.get('/api/health').json['status'], 'ok')

    def test_supported_formats_and_real_dimensions(self):
        for fmt in ['JPEG', 'PNG', 'GIF']:
            with self.subTest(fmt=fmt):
                response = self.upload(picture(fmt))
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.json['image']['format'], fmt)
                self.assertEqual(response.json['image']['width'], 32)
                self.assertTrue(response.json['preview'].startswith('data:image/jpeg;base64,'))
                self.assertEqual(response.json['modules'][0]['status'], 'ready')
                self.assertEqual(response.json['forgery']['status'], 'insufficient_features')

    def test_metadata_indicator_is_not_authenticity_verdict(self):
        response = self.upload(picture(marker='ComfyUI'))
        self.assertEqual(response.json['ai_metadata']['matches'], ['comfyui'])
        self.assertNotIn('authentic', response.json)

    def test_missing_marker_is_not_real_verdict(self):
        result = self.upload(picture()).json
        self.assertEqual(result['ai_metadata']['status'], 'no_indicator_found')
        self.assertIn('kanıtlamaz', result['ai_metadata']['note'])

    @patch('app.analysis.analyze_ai_forgery')
    def test_ai_forensics_api_contract(self, analyze):
        model = {'label_tr': 'AI Üretimi Şüphesi', 'ai_probability': 0.8, 'threshold': 0.5}
        analyze.return_value = {'status': 'ok', 'result': {
            'algorithm_1': model, 'algorithm_2': model,
            'consensus': True, 'ensemble_ai_probability': 0.8},
            'evidence': [], 'limitations': 'Kesin kanıt değildir.'}
        response = self.upload(picture())
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json['ai_forensics'], analyze.return_value)
        self.assertEqual(response.json['modules'][1]['status'], 'ready')
        analyze.assert_called_once()
        self.assertIn(b'forensics-models', self.client.get('/').data)

    @patch('app.analysis.analyze_ai_forgery')
    def test_ai_failure_preserves_other_results(self, analyze):
        for status in ('error', 'unavailable'):
            with self.subTest(status=status):
                analyze.return_value = {'status': status, 'result': None,
                    'evidence': [], 'limitations': ''}
                response = self.upload(picture())
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.json['ai_forensics']['status'], status)
                self.assertEqual(response.json['modules'][1]['status'], 'unavailable')
                self.assertIn('forgery', response.json)
                self.assertIn('ai_metadata', response.json)

    def test_fake_extension_rejected(self):
        self.assertEqual(self.upload(io.BytesIO(b'not an image')).status_code, 400)

    def test_missing_and_empty_file(self):
        self.assertEqual(self.client.post('/api/analyze').status_code, 400)
        self.assertEqual(self.upload(io.BytesIO(b'')).status_code, 400)

    def test_cross_site_requests_are_rejected_before_analysis(self):
        for headers in ({'Origin': 'https://unrelated.example'},
                        {'Sec-Fetch-Site': 'cross-site'}, {'Origin': 'null'}):
            with self.subTest(headers=headers):
                response = self.client.post('/api/analyze', headers=headers,
                                            data={'image': (picture(), 'image.png')})
                self.assertEqual(response.status_code, 403)
        response = self.client.post('/api/analyze', headers={'Origin': 'http://localhost'},
                                    data={'image': (picture(), 'image.png')})
        self.assertEqual(response.status_code, 200)

    def test_unsupported_image(self):
        self.assertEqual(self.upload(picture('BMP')).status_code, 400)

    def test_file_limit(self):
        response = self.upload(io.BytesIO(b'x' * (10 * 1024 * 1024 + 1)))
        self.assertEqual(response.status_code, 400)
        self.assertIn('10 MB', response.json['error'])

    def test_request_limit(self):
        self.assertEqual(self.upload(io.BytesIO(b'x' * (12 * 1024 * 1024))).status_code, 413)

    def test_pixel_limit(self):
        stream = io.BytesIO()
        Image.new('1', (5000, 4001)).save(stream, format='PNG')
        stream.seek(0)
        response = self.upload(stream)
        self.assertEqual(response.status_code, 400)
        self.assertIn('20 milyon', response.json['error'])


if __name__ == '__main__':
    unittest.main()

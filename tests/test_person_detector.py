from contextlib import nullcontext
import base64
import io
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch

import numpy as np
from PIL import Image
from app import create_app
from app.people import analyze_people
from person_detector import PersonDetector, ImageLoadError, load_image


class PersonTests(unittest.TestCase):
    def test_file_formats_and_first_gif_frame(self):
        with tempfile.TemporaryDirectory() as directory:
            for fmt, ext in [('JPEG', 'jpg'), ('PNG', 'png'), ('GIF', 'gif')]:
                with self.subTest(fmt=fmt):
                    path = Path(directory) / ('sample.' + ext)
                    image = Image.new('RGB', (80, 60), 'red')
                    if fmt == 'GIF':
                        image.save(path, save_all=True, append_images=[Image.new('RGB', (80, 60), 'blue')])
                    else:
                        image.save(path, format=fmt)
                    bgr = load_image(path)
                    self.assertEqual(bgr.shape, (60, 80, 3))
                    self.assertGreater(int(bgr[30, 30, 2]), 240)

    def test_exif_orientation(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'phone.jpg'
            exif = Image.Exif(); exif[274] = 6
            Image.new('RGB', (80, 40), 'red').save(path, exif=exif)
            self.assertEqual(load_image(path).shape, (80, 40, 3))

    def test_missing_corrupt_and_unsupported_files(self):
        with tempfile.TemporaryDirectory() as directory:
            for name in ['missing.png', 'broken.png', 'unsupported.txt']:
                path = Path(directory) / name
                if name != 'missing.png':
                    path.write_bytes(b'broken')
                with self.subTest(name=name), self.assertRaises(ImageLoadError):
                    load_image(path)

    def test_model_receives_person_filter_and_threshold(self):
        detector = PersonDetector.__new__(PersonDetector)
        detector.conf_threshold = .4
        box = SimpleNamespace(xyxy=[np.array([1., 2., 30., 40.])], conf=[.9])
        detector.model = Mock()
        right = SimpleNamespace(xyxy=[np.array([35., 3., 77., 44.])], conf=[.95])
        detector.model.predict.return_value = [SimpleNamespace(boxes=[right, box])]
        image = np.zeros((60, 80, 3), dtype=np.uint8)
        self.assertEqual(detector.detect(image), [(1, 2, 30, 40, .9), (35, 3, 77, 44, .95)])
        detector.model.predict.assert_called_once_with(image, classes=[0], conf=.4, verbose=False)

    def test_counts_drawing_and_jpeg_for_zero_one_many(self):
        for count in [0, 1, 4]:
            with self.subTest(count=count):
                detector = PersonDetector.__new__(PersonDetector)
                detector.detect = Mock(return_value=[(10, 10, 40, 50, .9)] * count)
                with patch('app.people.get_detector', return_value=detector):
                    result = analyze_people(Image.new('RGB', (100, 100), 'red'))
                self.assertEqual(result['status'], 'ok')
                self.assertEqual(result['count'], count)
                jpeg = base64.b64decode(result['visualization'].split(',')[1])
                with Image.open(io.BytesIO(jpeg)) as decoded:
                    self.assertEqual(decoded.format, 'JPEG')
                    self.assertEqual(decoded.size, (100, 100))

    def test_api_integration_and_model_failure_keeps_other_results(self):
        client = create_app({'TESTING': True}).test_client()
        for fail in [False, True]:
            stream = io.BytesIO(); Image.new('RGB', (64, 64)).save(stream, 'PNG'); stream.seek(0)
            detector = PersonDetector.__new__(PersonDetector)
            detector.detect = Mock(return_value=[])
            with self.subTest(fail=fail), patch('app.people.get_detector', side_effect=RuntimeError('offline') if fail else None, return_value=detector):
                with self.assertLogs('app.people', level='ERROR') if fail else nullcontext():
                    response = client.post('/api/analyze', data={'image': (stream, 'test.png')})
                self.assertEqual(response.status_code, 200)
                self.assertIn('forgery', response.json)
                self.assertIn('ai_metadata', response.json)
                self.assertEqual(response.json['people']['status'], 'unavailable' if fail else 'ok')
                self.assertEqual(response.json['people']['count'], None if fail else 0)

    def test_web_bounds_size_and_corrects_orientation_before_detection(self):
        stream = io.BytesIO(); exif = Image.Exif(); exif[274] = 6
        Image.new('RGB', (2400, 1200)).save(stream, 'JPEG', exif=exif); stream.seek(0)
        with patch('app.analysis.analyze_people', return_value={'status': 'ok'}) as analyze:
            response = create_app({'TESTING': True}).test_client().post('/api/analyze', data={'image': (stream, 'phone.jpg')})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(analyze.call_args.args[0].size, (600, 1200))

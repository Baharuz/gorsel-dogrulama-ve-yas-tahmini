import runpy
import unittest
from types import SimpleNamespace
from unittest.mock import Mock, patch

import numpy as np
from PIL import Image

from app import face_age


class FaceInferenceTests(unittest.TestCase):
    def test_age_preprocessing_and_class_selection(self):
        session = Mock()
        session.get_inputs.return_value = [SimpleNamespace(name='input')]
        session.run.return_value = [np.array([[0, 0, 0, 5, 0, 0, 0, 0, 0]], dtype=np.float32)]
        image = np.full((30, 40, 3), 128, dtype=np.uint8)
        with patch.object(face_age, 'get_age_model', return_value=session):
            result = face_age.estimate_age(image, (0, 0, 12, 12))
        self.assertEqual(result['age'], '20-29')
        self.assertGreater(result['age_confidence'], 0.9)
        outputs, inputs = session.run.call_args.args
        self.assertEqual(outputs, ['age_output'])
        self.assertEqual(inputs['input'].shape, (1, 3, 224, 224))
        self.assertEqual(inputs['input'].dtype, np.float32)
        self.assertTrue(np.isfinite(inputs['input']).all())

    def test_empty_crop_and_detector_failure(self):
        with self.assertRaises(ValueError):
            face_age.estimate_age(np.zeros((20, 20, 3), dtype=np.uint8), (50, 50, 2, 2))
        with patch.object(face_age, 'get_face_detector', side_effect=RuntimeError('detector failure')):
            with self.assertLogs('app.face_age', level='ERROR'):
                result = face_age.analyze_faces(Image.new('RGB', (24, 16)))
        self.assertEqual(result['status'], 'unavailable')
        self.assertEqual(result['faces'], [])
        self.assertEqual((result['width'], result['height']), (24, 16))

    def test_local_launcher_config(self):
        with patch('app.create_app') as factory:
            runpy.run_module('run', run_name='__main__')
        factory.return_value.run.assert_called_once_with(host='127.0.0.1', port=5000)

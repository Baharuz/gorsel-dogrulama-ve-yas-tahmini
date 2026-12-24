import tempfile
import unittest
from pathlib import Path

from PIL import Image

from scripts.evaluate_ai_models import metrics, samples


class EvaluationTests(unittest.TestCase):
    def test_positive_class_and_matrix_order(self):
        result = metrics([0, 0, 1, 1, 1], [0, 1, 1, 0, 0])
        self.assertEqual(result['matrix'], [[1, 1], [2, 1]])
        self.assertEqual(result['precision'], 0.5)
        self.assertAlmostEqual(result['recall'], 1 / 3)
        self.assertAlmostEqual(result['f1'], 0.4)
        self.assertEqual(result['accuracy'], 0.4)

    def test_duplicate_pixels_and_changed_manifest_are_rejected(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            for label in ('real', 'ai'):
                (root / label).mkdir()
                Image.new('RGB', (32, 32), 'red').save(root / label / '1.png')
            with self.assertRaisesRegex(ValueError, 'distinct'):
                list(samples(root, 1, None))
            Image.new('RGB', (32, 32), 'blue').save(root / 'ai' / '1.png')
            manifest = {key: digest for key, digest, _ in samples(root, 1, None)}
            self.assertEqual(len(manifest), 2)
            manifest['ai/1.png'] = 'wrong'
            with self.assertRaisesRegex(ValueError, 'File changed'):
                list(samples(root, 1, manifest))

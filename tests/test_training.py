import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import numpy as np
from PIL import Image

from scripts import train_ai_forensics as training


class TrainingTests(unittest.TestCase):
    def test_training_pipeline_saves_models_and_split_metrics(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            data = root / 'data'
            output = root / 'models'
            rng = np.random.default_rng(42)
            for category in ('REAL', 'FAKE'):
                (data / category).mkdir(parents=True)
                for index in range(20):
                    pixels = rng.integers(0, 256, (32, 32, 3), dtype=np.uint8)
                    if category == 'FAKE':
                        pixels = pixels // 2 + 64
                    Image.fromarray(pixels).save(data / category / f'{index}.png')
            (data / 'REAL' / 'ignored.txt').write_text('not an image')
            with patch('sys.argv', ['train_ai_forensics.py', '--data-dir', str(data),
                                    '--output-dir', str(output), '--max-per-class', '20']):
                training.main()
            summary = json.loads((output / 'evaluation_summary.json').read_text())
            self.assertEqual(summary['split_counts'], {'total': 40, 'train': 28, 'validation': 6, 'test': 6})
            for key, filename in (
                ('algorithm_1_spectral_2dfft_hgb', training.SPECTRAL_MODEL_FILENAME),
                ('algorithm_2_spatial_residual_rf', training.SPATIAL_MODEL_FILENAME),
            ):
                self.assertTrue((output / filename).is_file())
                scores = summary[key]
                self.assertEqual(sum(scores['confusion_matrix'].values()), 6)
                self.assertGreaterEqual(scores['accuracy'], 0)
                self.assertLessEqual(scores['accuracy'], 1)

    def test_missing_classes_and_corrupt_files(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            with self.assertRaises(FileNotFoundError):
                training.collect_image_paths(root, 5, 42)
            corrupt = root / 'bad.png'
            corrupt.write_bytes(b'not a PNG')
            valid = root / 'good.png'
            Image.new('RGB', (32, 32), 'white').save(valid)
            spectral, spatial, indices = training.build_feature_matrices([corrupt, valid])
            self.assertEqual(indices, [1])
            self.assertEqual(spectral.shape, (1, 39))
            self.assertEqual(spatial.shape, (1, 27))
            self.assertTrue(np.isfinite(spatial).all())

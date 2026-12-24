import io
import unittest
from unittest.mock import patch

from PIL import Image

from scripts import evaluate_detectra_external as evaluation


class ExternalEvaluationTests(unittest.TestCase):
    def test_shared_pixels_skipped_and_false_positive_reported(self):
        def encoded(color, fmt):
            stream = io.BytesIO()
            Image.new('RGB', (20, 20), color).save(stream, fmt)
            return stream.getvalue()

        seen = {evaluation.pixel_key(encoded('red', 'PNG'))}
        examples = [(0, 1, encoded('red', 'BMP')), (1, 0, encoded('blue', 'PNG')),
                    (2, 1, encoded('yellow', 'PNG'))]
        with patch.object(evaluation, 'classify', return_value=dict.fromkeys(evaluation.MODELS, 1)) as predict:
            report = evaluation.evaluate(examples, seen)
        self.assertEqual(predict.call_count, 2)
        self.assertEqual(report['duplicates'], [0])
        self.assertEqual(report['detectra_errors'], [1])
        self.assertEqual(report['metrics']['Detectra']['matrix'], [[0, 1], [0, 1]])

    def test_missing_class_rejected(self):
        with self.assertRaisesRegex(ValueError, 'Both classes'):
            evaluation.summarize([{'truth': 0}])

"""Deterministic ORB boundaries independent of OpenCV keypoint selection."""

import unittest
from unittest.mock import patch

import cv2
import numpy as np
from PIL import Image

from app.forgery import _find_consistent_regions, _find_remote_pairs, analyze_copy_move


class OrbBoundaryTests(unittest.TestCase):
    def test_wb03_nonempty_descriptors_at_keypoint_cutoff(self):
        image = Image.new('RGB', (100, 80))
        for count in (15, 16):
            with self.subTest(count=count), patch('app.forgery.cv2.ORB_create') as orb, \
                    patch('app.forgery._find_remote_pairs', return_value={}) as match:
                points = [cv2.KeyPoint(i, 10, 1) for i in range(count)]
                descriptors = np.zeros((count, 32), dtype=np.uint8)
                orb.return_value.detectAndCompute.return_value = points, descriptors
                result = analyze_copy_move(image)
                self.assertEqual(result['keypoints'], count)
                self.assertEqual(result['candidate_matches'], 0)
                self.assertIsNone(result['visualization'])
                if count == 15:
                    match.assert_not_called()
                    self.assertEqual(result['status'], 'insufficient_features')
                else:
                    match.assert_called_once_with(points, descriptors, 24)
                    self.assertEqual(result['status'], 'no_copy_evidence')

    def test_wb04_distance_hamming_and_ratio_cutoffs(self):
        # Nested bit masks give known Hamming distances to descriptor zero.
        for x, best, second, expected in (
            (24, 55, 74, {(0, 1): 55}),
            (23, 55, 74, {}),
            (24, 56, 80, {}),
            (24, 54, 72, {}),  # equality at the 0.75 ratio is rejected
            (24, 53, 72, {(0, 1): 53}),
        ):
            with self.subTest(x=x, best=best, second=second):
                # The two neighbors are too close to match one another.
                points = [cv2.KeyPoint(px, 0, 1) for px in (0, x, 40)]
                bits = np.arange(256) < np.array([0, best, second])[:, None]
                descriptors = np.packbits(bits, axis=1)
                pairs = _find_remote_pairs(points, descriptors, minimum_distance=24)
                self.assertEqual(pairs, expected)

    def test_wb04_group_size_extent_and_displacement_cutoffs(self):
        # All pairs initially share one 12 px displacement bin. Only the
        # final pair moves away from the median translation (96, 0).
        for count, height, offset, accepted in (
            (7, 15, (0, 0), False),
            (8, 14, (0, 0), False),
            (8, 15, (5, 5), False),  # sqrt(50) > 6 leaves only seven
            (8, 15, (6, 0), True),
        ):
            with self.subTest(count=count, height=height, offset=offset):
                points, pairs = [], []
                for i in range(count):
                    x, y = (i % 4) * 5, (i // 4) * height
                    dx, dy = offset if i == count - 1 else (0, 0)
                    points.extend([cv2.KeyPoint(x, y, 1), cv2.KeyPoint(x + 96 + dx, y + dy, 1)])
                    pairs.append((2 * i, 2 * i + 1))
                regions, matches = _find_consistent_regions(points, pairs)
                if accepted:
                    self.assertEqual(matches, pairs)
                    self.assertEqual(regions, [{'source_box': [0, 0, 15, 15],
                                                'target_box': [96, 0, 117, 15], 'matches': 8}])
                else:
                    self.assertEqual((regions, matches), ([], []))

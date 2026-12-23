"""ORB and AKAZE based, within-image copy and move screening."""

import cv2
import numpy as np


def _find_candidates(matches, points, minimum_distance, maximum_match_distance):
    candidates = []
    for group in matches:
        for match in group:
            a = np.array(points[match.queryIdx].pt)
            b = np.array(points[match.trainIdx].pt)
            if np.linalg.norm(a - b) > minimum_distance and match.distance <= maximum_match_distance:
                candidates.append((a, b, match.distance))
                break
    return candidates


def _group_by_offset(candidates):
    bins = {}
    for a, b, distance in candidates:
        offset = b - a
        if offset[0] < 0 or (offset[0] == 0 and offset[1] < 0):
            a, b, offset = b, a, -offset
        key = tuple(np.round(offset / 12).astype(int))
        bins.setdefault(key, []).append((a, b, distance))
    return bins


def inspect_copy_move(image, method='ORB'):
    if method not in {'ORB', 'AKAZE'}:
        raise ValueError('Unsupported feature detector')
    rgb = np.asarray(image.convert('RGB'))
    gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
    detector = (cv2.ORB_create(nfeatures=5000, fastThreshold=8) if method == 'ORB'
                else cv2.AKAZE_create(threshold=0.0005))
    points, descriptors = detector.detectAndCompute(gray, None)
    result = {'status': 'inconclusive', 'match_count': 0, 'inlier_count': 0,
              'regions': [], 'note': 'Özellik eşleşmesi tek başına sahtecilik kanıtı değildir.'}
    if descriptors is None or len(points) < 12:
        return result
    matches = cv2.BFMatcher(cv2.NORM_HAMMING).knnMatch(descriptors, descriptors, k=8)
    minimum_distance = max(35, np.hypot(*gray.shape) * .08)
    maximum_match_distance = 34 if method == 'ORB' else 60
    candidates = _find_candidates(matches, points, minimum_distance, maximum_match_distance)
    result['match_count'] = len(candidates)
    if len(candidates) < 8:
        result['status'] = 'no_evidence'
        return result
    # A copied patch produces many matches with approximately the same offset.
    bins = _group_by_offset(candidates)
    best = max(bins.values(), key=len)
    if len(best) < 8:
        result['status'] = 'no_evidence'
        return result
    a = np.array([m[0] for m in best])
    b = np.array([m[1] for m in best])
    result['dominance'] = round(len(best) / len(candidates), 3)
    if (len(best) < 10 or result['dominance'] < .35 or
            min(np.ptp(a, axis=0)) < 25 or min(np.ptp(b, axis=0)) < 25):
        result['status'] = 'no_evidence'
        return result
    result['status'] = 'suspected'
    result['inlier_count'] = len(best)
    for region in (a, b):
        lo = np.maximum(np.min(region, axis=0) - 12, 0).astype(int)
        hi = np.minimum(np.max(region, axis=0) + 12, [gray.shape[1], gray.shape[0]]).astype(int)
        result['regions'].append([int(lo[0]), int(lo[1]), int(hi[0]), int(hi[1])])
    return result

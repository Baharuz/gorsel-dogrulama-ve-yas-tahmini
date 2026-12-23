"""Bounded ORB copy-move screening; results are clues, not authenticity verdicts."""
import base64
from collections import defaultdict

import cv2
import numpy as np
from PIL import ImageOps

MAX_SIDE = 1200
MIN_GROUP = 8
NOTE = ('ORB aynı görselde benzer bölgeleri arar. Tekrarlayan doğal desenler de '
        'eşleşebilir; bulgu olmaması gerçekliği kanıtlamaz. Bu sürüm ağırlıklı '
        'olarak döndürülmeden ve ölçeklenmeden kopyalanan bölgeleri tarar.')


def _find_remote_pairs(points, descriptors, minimum_distance):
    # k includes self and local pyramid duplicates. Ignore both before ratio test.
    neighbors = cv2.BFMatcher(cv2.NORM_HAMMING).knnMatch(descriptors, descriptors, k=min(12, len(points)))
    pairs = {}
    for row in neighbors:
        remote = [m for m in row if m.queryIdx != m.trainIdx and
                  np.linalg.norm(np.subtract(points[m.queryIdx].pt, points[m.trainIdx].pt)) >= minimum_distance]
        if len(remote) < 2:
            continue
        best, second = remote[:2]
        if best.distance <= 55 and best.distance < .75 * second.distance:
            a, b = sorted((best.queryIdx, best.trainIdx), key=lambda i: points[i].pt)
            pairs[(a, b)] = best.distance
    return pairs


def _find_consistent_regions(points, pairs):
    # A copied patch produces multiple pairs with a common displacement.
    groups = defaultdict(list)
    for a, b in pairs:
        delta = np.subtract(points[b].pt, points[a].pt)
        groups[(round(float(delta[0]) / 12), round(float(delta[1]) / 12))].append((a, b))
    accepted = []
    regions = []
    for group in sorted(groups.values(), key=len, reverse=True):
        if len(group) < MIN_GROUP:
            continue
        source = np.float32([points[a].pt for a, _ in group])
        target = np.float32([points[b].pt for _, b in group])
        delta = target - source
        mask = np.linalg.norm(delta - np.median(delta, axis=0), axis=1) <= 6
        group = [pair for pair, keep in zip(group, mask) if keep]
        source, target = source[mask], target[mask]
        if len(group) < MIN_GROUP or any(np.ptp(p, axis=0).min() < 15 for p in (source, target)):
            continue
        boxes = []
        for coords in (source, target):
            low, high = np.floor(coords.min(axis=0)).astype(int), np.ceil(coords.max(axis=0)).astype(int)
            boxes.append([int(low[0]), int(low[1]), int(high[0]), int(high[1])])
        regions.append({'source_box': boxes[0], 'target_box': boxes[1], 'matches': len(group)})
        accepted.extend(group)
        if len(regions) == 5:
            break
    return regions, accepted


def _draw_matches(rgb, points, accepted, regions):
    overlay = cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR)
    for a, b in accepted[:150]:
        start = tuple(round(v) for v in points[a].pt)
        end = tuple(round(v) for v in points[b].pt)
        cv2.line(overlay, start, end, (0, 200, 255), 1)
    for region in regions:
        for name in ('source_box', 'target_box'):
            x1, y1, x2, y2 = region[name]
            cv2.rectangle(overlay, (x1, y1), (x2, y2), (40, 220, 40), 2)
    ok, encoded = cv2.imencode('.jpg', overlay)
    if ok:
        return 'data:image/jpeg;base64,' + base64.b64encode(encoded).decode()
    return None


def analyze_copy_move(image):
    image = ImageOps.exif_transpose(image).convert('RGB')
    image.thumbnail((MAX_SIDE, MAX_SIDE))
    rgb = np.array(image)
    gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
    points, descriptors = cv2.ORB_create(nfeatures=2500, edgeThreshold=15).detectAndCompute(gray, None)
    result = {'method': 'ORB', 'status': 'insufficient_features',
              'keypoints': len(points), 'candidate_matches': 0,
              'consistent_matches': 0, 'regions': [], 'visualization': None,
              'analysis_size': list(image.size), 'note': NOTE}
    if descriptors is None or len(points) < MIN_GROUP * 2:
        return result

    minimum_distance = max(24, min(image.size) * .05)
    pairs = _find_remote_pairs(points, descriptors, minimum_distance)
    regions, accepted = _find_consistent_regions(points, pairs)
    result['candidate_matches'] = len(pairs)
    result['regions'] = regions
    result['status'] = 'suspicious' if accepted else 'no_copy_evidence'
    result['consistent_matches'] = len(accepted)
    if accepted:
        result['visualization'] = _draw_matches(rgb, points, accepted, regions)
    return result

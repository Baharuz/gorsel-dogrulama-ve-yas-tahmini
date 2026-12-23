"""Compare the original and application viewport captures without resizing."""

import json
from pathlib import Path

import numpy as np
from PIL import Image


ROOT = Path(__file__).resolve().parents[1] / 'docs/evidence/gorsel-iz'


def pixels(path):
    with Image.open(path) as image:
        return np.asarray(image.convert('RGB'), dtype=np.int16)


def compare(name):
    original = pixels(ROOT / 'reference' / name)
    current = pixels(ROOT / 'application' / name)
    if original.shape != current.shape:
        raise ValueError(f'Viewport mismatch for {name}')
    delta = np.abs(original - current)
    peak = delta.max(axis=2)
    return {
        'pixels': peak.size,
        'changed_pixels': int(np.count_nonzero(peak)),
        'changed_percent': round(float(np.mean(peak > 0)) * 100, 3),
        'max_channel_delta_above_16_percent': round(float(np.mean(peak > 16)) * 100, 3),
        'mean_absolute_channel_delta_0_255': round(float(delta.mean()), 3),
    }


if __name__ == '__main__':
    results = {}
    for device in ('desktop', 'mobile'):
        for theme in ('light', 'dark'):
            filename = f'{device}-{theme}.png'
            results[filename] = compare(filename)
    report = json.dumps(results, indent=2)
    (ROOT / 'application/pixel-diff.json').write_text(report + '\n', encoding='utf-8')
    print(report)

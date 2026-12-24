"""Run with python -m scripts.evaluate_ai_models DATA_ROOT [--manifest PATH].

DATA_ROOT contains ai/ and real/. A manifest pins relative paths and SHA-256
digests. Without one, take the first N unique decoded images per class.
"""
import argparse
import hashlib
import json
from pathlib import Path

from PIL import Image, ImageOps
from sklearn.metrics import accuracy_score, confusion_matrix, precision_recall_fscore_support

from app.ai_forensics import analyze_ai_forgery


def predict(data):
    report = analyze_ai_forgery(data)
    pair = report.get('comparison', {})
    if report['status'] != 'ok' or pair.get('status') != 'ok':
        raise RuntimeError(f"Model failure: {report['evidence']} {pair.get('evidence')}")
    results = (report['result'], pair['result']['algorithm_1'], pair['result']['algorithm_2'])
    return {name: int(item['label'] == 'ai_generated_suspect')
            for name, item in zip(('Detectra', 'HGB', 'RF'), results, strict=True)}


def metrics(truth, labels):
    precision, recall, f1, _ = precision_recall_fscore_support(
        truth, labels, average='binary', zero_division=0)
    return dict(accuracy=accuracy_score(truth, labels), precision=precision,
                recall=recall, f1=f1, matrix=confusion_matrix(truth, labels, labels=[0, 1]).tolist())


def samples(root, count, manifest):
    seen = set()
    for folder in ('real', 'ai'):
        paths = sorted((root / folder).iterdir())
        selected = 0
        for path in paths:
            key = path.relative_to(root).as_posix()
            if not path.is_file() or (manifest is not None and key not in manifest):
                continue
            data = path.read_bytes()
            digest = hashlib.sha256(data).hexdigest()
            if manifest is not None and manifest[key] != digest:
                raise ValueError(f'File changed: {key}')
            with Image.open(path) as image:
                rgb = ImageOps.exif_transpose(image).convert('RGB')
                identity = (rgb.size, hashlib.sha256(rgb.tobytes()).digest())
            if identity in seen:
                continue
            seen.add(identity)
            yield key, digest, data
            selected += 1
            if selected == count:
                break
        if selected != count:
            raise ValueError(f'{folder}: expected {count} distinct images, found {selected}')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('root', type=Path)
    parser.add_argument('--count', type=int, default=100)
    parser.add_argument('--manifest', type=Path)
    args = parser.parse_args()
    if args.count < 1:
        parser.error('count must be positive')
    manifest = json.loads(args.manifest.read_text())['files'] if args.manifest else None
    files, truth, predictions = {}, [], []
    for key, digest, data in samples(args.root, args.count, manifest):
        files[key] = digest
        truth.append(int(key.startswith('ai/')))
        predictions.append(predict(data))
    if manifest is not None and files != manifest:
        raise ValueError('Manifest mismatch')
    scores = {name: metrics(truth, [row[name] for row in predictions]) for name in predictions[0]}
    print(json.dumps(dict(metrics=scores, files=files), indent=2))


if __name__ == '__main__':
    main()

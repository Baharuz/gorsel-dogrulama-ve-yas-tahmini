"""Evaluate the pinned US3 holdout and a second labelled art dataset.

python -m scripts.evaluate_detectra_external DATA_ROOT TEST.parquet > report.json
Requires pyarrow for the external dataset only. No images are uploaded.
"""
import argparse
import hashlib
import io
import json
import sys
from pathlib import Path

from PIL import Image, ImageOps

from app.ai_forensics import analyze_ai_forgery
from scripts.evaluate_ai_models import metrics, samples

PARQUET_SHA256 = 'afafbcd1460ac6922ca8b11cb8e87370589e4ab44f0f376533dcf1fafdbf95fe'
MANIFEST = Path(__file__).resolve().parents[1] / 'docs' / 'US3_EVALUATION.json'
MODELS = ('Detectra', 'HGB', 'RF')


def pixel_key(data):
    with Image.open(io.BytesIO(data)) as source:
        rgb = ImageOps.exif_transpose(source).convert('RGB')
        return rgb.size, hashlib.sha256(rgb.tobytes()).digest()


def external_rows(path):
    import pyarrow.parquet as pq

    with path.open('rb') as stream:
        if hashlib.file_digest(stream, 'sha256').hexdigest() != PARQUET_SHA256:
            raise ValueError('Unexpected test file digest')
    table = pq.read_table(path)
    features = json.loads(table.schema.metadata[b'huggingface'])['info']['features']
    if features['label']['names'] != ['AiArtData', 'RealArt']:
        raise ValueError('Unexpected class order')
    for index, row in enumerate(table.to_pylist()):
        yield index, int(row['label'] == 0), row['image']['bytes']


def classify(data):
    report = analyze_ai_forgery(data)
    pair = report.get('comparison', {})
    if report['status'] != 'ok' or pair.get('status') != 'ok':
        raise RuntimeError('Incomplete prediction')
    outputs = [report['result'], pair['result']['algorithm_1'], pair['result']['algorithm_2']]
    return {name: int(item['label'] == 'ai_generated_suspect')
            for name, item in zip(MODELS, outputs, strict=True)}


def summarize(rows):
    truth = [row['truth'] for row in rows]
    if set(truth) != {0, 1}:
        raise ValueError('Both classes are required')
    scores = {name: metrics(truth, [row[name] for row in rows]) for name in MODELS}
    errors = [row['key'] for row in rows if row['truth'] != row['Detectra']]
    return {'real': truth.count(0), 'ai': truth.count(1), 'metrics': scores,
            'detectra_errors': errors}


def evaluate(inputs, seen):
    rows, skipped = [], []
    for key, truth, data in inputs:
        identity = pixel_key(data)
        if identity in seen:
            skipped.append(key)
            continue
        seen.add(identity)
        rows.append({'key': key, 'truth': truth, **classify(data)})
        if len(rows) % 20 == 0:
            print(f'{len(rows)} images evaluated', file=sys.stderr)
    return {**summarize(rows), 'duplicates': skipped}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('root', type=Path)
    parser.add_argument('parquet', type=Path)
    args = parser.parse_args()
    files = json.loads(MANIFEST.read_text(encoding='utf-8'))['files']
    seen = set()
    reference = ((key, int(key.startswith('ai/')), data)
                 for key, _, data in samples(args.root, 100, files))
    result = {'repeat': evaluate(reference, seen),
              'art': evaluate(external_rows(args.parquet), seen)}
    print(json.dumps(result, indent=2))


if __name__ == '__main__':
    main()

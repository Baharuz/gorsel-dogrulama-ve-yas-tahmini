"""Verify API predictions against direct inference on the pinned US3 sample."""
import argparse
import hashlib
import io
import json
from pathlib import Path

from app import create_app
from app.ai_forensics import analyze_ai_forgery


def verify(client, key, data):
    direct = analyze_ai_forgery(data)
    response = client.post('/api/analyze', data={'image': (io.BytesIO(data), Path(key).name)})
    if response.status_code != 200:
        raise RuntimeError(f'{key}: HTTP {response.status_code}')
    payload = response.get_json()
    primary = payload['ai_forensics']
    if primary != payload['ai_forgery'] or primary != direct:
        raise ValueError(f'{key}: API and direct model reports disagree')
    if primary['status'] != 'ok' or primary['comparison']['status'] != 'ok':
        raise ValueError(f'{key}: missing model output')
    result = primary['result']
    expected = 'ai_generated_suspect' if result['ai_probability'] >= result['threshold'] else 'natural_like'
    if result['model'] != 'Detectra v3' or result['label'] != expected:
        raise ValueError(f'{key}: inconsistent decision')
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('root', type=Path)
    parser.add_argument('--per-class', type=int, default=5)
    args = parser.parse_args()
    manifest = Path(__file__).resolve().parents[1] / 'docs' / 'US3_EVALUATION.json'
    files = json.loads(manifest.read_text(encoding='utf-8'))['files']
    client = create_app().test_client()
    results = {}
    for group in ('real/', 'ai/'):
        keys = sorted(key for key in files if key.startswith(group))
        if not 1 <= args.per_class <= len(keys):
            parser.error('per-class must be between 1 and the class size')
        for key in keys[:args.per_class]:
            data = (args.root / key).read_bytes()
            if hashlib.sha256(data).hexdigest() != files[key]:
                raise ValueError(f'{key}: image digest mismatch')
            results[key] = verify(client, key, data)
            print(key, results[key]['label'], flush=True)
    print(f'{len(results)} direct/API pairs matched.')


if __name__ == '__main__':
    main()

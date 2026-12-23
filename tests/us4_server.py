"""Loopback-only helper for check_us4.cjs. Fixtures travel through stdout."""

import base64
import io
import json
from pathlib import Path
import sys
from unittest.mock import patch

from PIL import Image, PngImagePlugin
from werkzeug.serving import make_server

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app import create_app
from test_us4_metadata import source_xmp


def sample(fmt='JPEG', **options):
    with io.BytesIO() as stream:
        Image.new('RGB', (96, 64), 'white').save(stream, fmt, **options)
        return base64.b64encode(stream.getvalue()).decode('ascii')


def fixtures():
    camera = Image.Exif()
    camera[271] = 'Example Camera'
    camera[272] = 'Studio 42'
    broken = Image.Exif()
    broken[305] = 'ComfyUI'
    broken[34665] = {37510: b'UNICODE\0\xff\xfe\x00'}
    xmp = PngImagePlugin.PngInfo()
    xmp.add_itxt('XML:com.adobe.xmp', source_xmp('trainedAlgorithmicMedia'))
    plain = PngImagePlugin.PngInfo()
    plain.add_text('Description', 'A glossary entry for trainedAlgorithmicMedia.')
    return {
        'jfif.jpg': sample(),
        'camera.jpg': sample(exif=camera),
        'partial.jpg': sample(exif=broken),
        'source.png': sample('PNG', pnginfo=xmp),
        'description.png': sample('PNG', pnginfo=plain),
    }


if __name__ == '__main__':
    with (
        patch('app.analysis.analyze_people', return_value={'status': 'unavailable', 'boxes': []}),
        patch('app.analysis.analyze_faces', return_value={'status': 'unavailable', 'faces': []}),
        patch('app.analysis.analyze_ai_forgery', return_value={
            'status': 'unavailable', 'result': None, 'evidence': [], 'limitations': '',
        }),
        make_server('127.0.0.1', 0, create_app({'TESTING': True}), threaded=True) as server,
    ):
        print(json.dumps({'port': server.server_port, 'samples': fixtures()}), flush=True)
        server.serve_forever()

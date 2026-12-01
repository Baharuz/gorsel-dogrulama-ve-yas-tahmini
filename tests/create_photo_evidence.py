"""Build reproducible marked evidence from the application's API results."""

import io
import sys
from pathlib import Path
from PIL import Image, ImageDraw
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app import create_app


ROOT = Path(__file__).resolve().parent
OUT = ROOT.parent / 'docs' / 'evidence'
OUT.mkdir(parents=True, exist_ok=True)
CASES = ['fruits_original.jpg', 'fruits_copied.jpg', 'chessboard_natural.jpg',
         'fruits_rotated_copy.jpg', 'fruits_small_blurred_copy.jpg']
client = create_app({'TESTING': True}).test_client()

for name in CASES:
    data = (ROOT / 'fixtures' / name).read_bytes()
    response = client.post('/api/analyze', data={'image': (io.BytesIO(data), name)})
    assert response.status_code == 200, (name, response.status_code)
    result = response.json['copy_move']
    akaze = response.json['akaze']
    image = Image.open(io.BytesIO(data)).convert('RGB')
    draw = ImageDraw.Draw(image)
    for method, details, color in [('ORB', result, '#e63946'), ('AKAZE', akaze, '#2266ee')]:
        for index, box in enumerate(details['regions'], 1):
            draw.rectangle(box, outline=color, width=4)
            draw.text((box[0] + 4, box[1] + 4), f'{method} {index}', fill='white', stroke_width=2, stroke_fill='black')
    image.save(OUT / name.replace('.jpg', '_marked.png'))
    print(name, 'ORB', result['status'], result['match_count'], result.get('dominance'),
          'AKAZE', akaze['status'], akaze['match_count'], akaze.get('dominance'))

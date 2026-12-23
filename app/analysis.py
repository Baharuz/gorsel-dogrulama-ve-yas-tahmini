
"""Dosya inceleme ve görsel analiz katmanı."""

import base64
import io
import warnings

from PIL import Image, ImageOps, UnidentifiedImageError

from app.ai_forensics import analyze_ai_forgery
from app.metadata import inspect_metadata
from app.forgery import analyze_copy_move
from app.copy_move import inspect_copy_move
from app.people import analyze_people
from app.face_age import analyze_faces

MAX_BYTES = 10 * 1024 * 1024
MAX_PIXELS = 20_000_000
SUPPORTED_FORMATS = {'JPEG', 'PNG', 'GIF'}


class InvalidImage(ValueError):
    pass


def match_faces_to_people(people, faces):
    """Yüzleri kişi tespit kutularıyla eşleştirir."""

    person_boxes = people.get('boxes', [])

    for face in faces.get('faces', []):
        x, y, w, h = face['bbox']

        # Yüz kutusunun merkezi
        center_x = x + w / 2
        center_y = y + h / 2

        matched_people = []

        for person_id, box in enumerate(person_boxes, start=1):
            x1, y1, x2, y2 = box[:4]

            if x1 <= center_x <= x2 and y1 <= center_y <= y2:
                matched_people.append(person_id)

        if len(matched_people) == 1:
            face['person_id'] = matched_people[0]
            face['person_match_status'] = 'matched'

        elif len(matched_people) > 1:
            face['person_id'] = None
            face['person_match_status'] = 'ambiguous'

        else:
            face['person_id'] = None
            face['person_match_status'] = 'unmatched'

    return faces


def inspect_image(data):
    if not data:
        raise InvalidImage('Dosya boş.')

    if (data[4:12] in (b'ftypisom', b'ftypmp42', b'ftypmp41')
            or data.startswith(b'\x1a\x45\xdf\xa3')):
        raise InvalidImage('Video analizi desteklenmiyor. JPEG, PNG veya GIF görsel yükleyin.')

    if len(data) > MAX_BYTES:
        raise InvalidImage('Dosya boyutu en fazla 10 MB olabilir.')

    try:
        with warnings.catch_warnings():
            warnings.simplefilter('error', Image.DecompressionBombWarning)

            with Image.open(io.BytesIO(data)) as image:
                fmt = image.format

                if fmt not in SUPPORTED_FORMATS:
                    raise InvalidImage(
                        'Yalnızca JPEG, PNG ve GIF destekleniyor.'
                    )

                width, height = image.size

                if width * height > MAX_PIXELS:
                    raise InvalidImage(
                        'Görsel en fazla 20 milyon piksel olabilir.'
                    )

                frames = getattr(image, 'n_frames', 1)

                metadata, ai_metadata = inspect_metadata(image)

                image.seek(0)
                image.load()

                forgery = analyze_copy_move(image)
                copy_preview = ImageOps.exif_transpose(image).convert('RGB')
                copy_preview.thumbnail((1200, 1200))
                akaze = inspect_copy_move(copy_preview, 'AKAZE')
                orb_photo = inspect_copy_move(copy_preview, 'ORB')
                ai_forensics = analyze_ai_forgery(data)

                preview = ImageOps.exif_transpose(image).convert('RGB')
                preview.thumbnail((1200, 1200))

                people = analyze_people(preview)
                faces = analyze_faces(preview)

                # Yüzleri tespit edilen kişilerle eşleştir.
                faces = match_faces_to_people(people, faces)

                output = io.BytesIO()
                preview.save(output, format='JPEG', quality=85)

        modules = [
            {
                'name': 'Özellik tabanlı sahtecilik analizi',
                'status': 'ready'
            },
            {
                'name': 'Yapay zekâ ile sahtecilik analizi (iki algoritma)',
                'status': 'ready' if ai_forensics['status'] == 'ok' else 'unavailable'
            },
            {
                'name': 'Kişi sayımı',
                'status': (
                    'ready'
                    if people['status'] == 'ok'
                    else 'unavailable'
                )
            },
            {
                'name': 'Yaş tahmini',
                'status': (
                    'ready'
                    if faces['status'] == 'ok'
                    else 'unavailable'
                )
            }
        ]

        return {
            'image': {
                'format': fmt,
                'width': width,
                'height': height,
                'bytes': len(data),
                'frames': frames
            },
            'preview': (
                'data:image/jpeg;base64,'
                + base64.b64encode(output.getvalue()).decode()
            ),
            'forgery': forgery,
            'copy_move': orb_photo,
            'akaze': akaze,
            'analysis_size': {'width': copy_preview.width, 'height': copy_preview.height},
            'ai_forensics': ai_forensics,
            'people': people,
            'faces': faces,
            'metadata': metadata,
            'ai_metadata': ai_metadata,
            'modules': modules,
            'note': (
                'GIF önizlemesinde, kişi sayımında ve yüz analizinde '
                'yalnızca ilk kare kullanılır.'
                if fmt == 'GIF' else ''
            )
        }

    except InvalidImage:
        raise

    except (
        UnidentifiedImageError,
        OSError,
        ValueError,
        SyntaxError,
        Image.DecompressionBombError,
        Image.DecompressionBombWarning
    ) as exc:
        raise InvalidImage(
            'Görsel okunamadı veya güvenli boyut sınırını aşıyor.'
        ) from exc

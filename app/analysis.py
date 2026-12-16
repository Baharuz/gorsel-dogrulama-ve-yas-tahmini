"""Dosya inceleme ve görsel analiz katmanı."""

import base64
import io
import logging
import warnings

from PIL import Image, ImageOps, UnidentifiedImageError

from app.ai_forensics import analyze_ai_forgery
from app.metadata import inspect_metadata
from app.forgery import analyze_copy_move
from app.people import analyze_people
from app.face_age import analyze_faces

_LOG = logging.getLogger(__name__)

MAX_BYTES = 10 * 1024 * 1024
MAX_PIXELS = 20_000_000
SUPPORTED_FORMATS = {'JPEG', 'PNG', 'GIF'}


class InvalidImage(ValueError):
    pass


def run_module(name, func, fallback):
    """Bir analiz modülünü çalıştırır; hata olursa diğer modüller etkilenmez."""
    try:
        return func()
    except Exception:  # noqa: BLE001
        _LOG.exception('%s modülü çalıştırılamadı', name)
        return fallback(f'{name} çalıştırılırken beklenmeyen bir hata oluştu.')


def _forgery_failed(message):
    return {
        'method': 'ORB',
        'status': 'error',
        'keypoints': 0,
        'candidate_matches': 0,
        'consistent_matches': 0,
        'regions': [],
        'visualization': None,
        'analysis_size': None,
        'message': message,
        'note': ''
    }


def _ai_metadata_failed(message):
    return {
        'status': 'error',
        'matches': [],
        'evidence': [],
        'inspected_fields': 0,
        'message': message,
        'note': ''
    }


def _ai_forgery_failed(message):
    return {
        'status': 'error',
        'method': 'AI sahtecilik analizi',
        'result': None,
        'evidence': [message],
        'limitations': ''
    }


def _people_failed(message):
    return {
        'status': 'unavailable',
        'count': None,
        'boxes': [],
        'visualization': None,
        'message': message,
        'note': ''
    }


def _faces_failed(message):
    return {
        'status': 'unavailable',
        'count': None,
        'faces': [],
        'message': message
    }



def build_modules(forgery, ai_forgery, people, faces, ai_metadata):
    """Her modülün gerçek durumunu raporlar."""

    def ready(ok):
        return 'ready' if ok else 'unavailable'

    ai_status = ai_forgery.get('status')

    return [
        {
            'id': 'orb',
            'name': 'Özellik tabanlı sahtecilik analizi (ORB)',
            'status': ready(forgery.get('status') != 'error'),
            'message': forgery.get('message', '')
        },
        {
            'id': 'ai_forgery',
            'name': 'Yapay zekâ ile sahtecilik analizi (iki algoritma)',
            'status': ready(ai_status == 'ok'),
            'message': '' if ai_status == 'ok'
            else ' '.join(ai_forgery.get('evidence') or [])
        },
        {
            'id': 'akaze',
            'name': 'Özellik tabanlı sahtecilik analizi (AKAZE)',
            'status': 'planned',
            'message': 'Henüz uygulanmadı.'
        },
        {
            'id': 'metadata',
            'name': 'Metadata incelemesi',
            'status': ready(ai_metadata.get('status') != 'error'),
            'message': ai_metadata.get('message', '')
        },
        {
            'id': 'people',
            'name': 'Kişi sayımı',
            'status': ready(people.get('status') == 'ok'),
            'message': people.get('message', '')
        },
        {
            'id': 'faces',
            'name': 'Yüz tespiti ve yaş tahmini',
            'status': ready(faces.get('status') == 'ok'),
            'message': faces.get('message', '')
        }
    ]



def match_faces_to_people(people, faces):
    """Yüzleri kişi tespit kutularıyla eşleştirir."""

    person_boxes = people.get('boxes', [])

    for face in faces.get('faces', []):
        x, y, w, h = face['bbox']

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

                metadata, ai_metadata = run_module(
                    'Metadata incelemesi',
                    lambda: inspect_metadata(image),
                    lambda msg: ({}, _ai_metadata_failed(msg))
                )

                image.seek(0)
                image.load()

                forgery = run_module(
                    'ORB analizi',
                    lambda: analyze_copy_move(image),
                    _forgery_failed
                )

                preview = ImageOps.exif_transpose(image).convert('RGB')
                preview.thumbnail((1200, 1200))

                people = run_module(
                    'Kişi tespiti',
                    lambda: analyze_people(preview),
                    _people_failed
                )

                faces = run_module(
                    'Yüz analizi',
                    lambda: analyze_faces(preview),
                    _faces_failed
                )

                ai_forgery = run_module(
                    'AI sahtecilik analizi',
                    lambda: analyze_ai_forgery(data),
                    _ai_forgery_failed
                )

                faces = run_module(
                    'Yüz-kişi eşleştirme',
                    lambda: match_faces_to_people(people, faces),
                    lambda _msg: faces
                )

                output = io.BytesIO()
                preview.save(output, format='JPEG', quality=85)

        modules = build_modules(
            forgery,
            ai_forgery,
            people,
            faces,
            ai_metadata
        )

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
            'ai_forensics': ai_forgery,
            'people': people,
            'faces': faces,
            'ai_forgery': ai_forgery,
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

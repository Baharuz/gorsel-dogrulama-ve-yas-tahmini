"""Dosya inceleme katmanı. Model sonuçları bu katmana daha sonra eklenecek."""
import base64
import io
import warnings
from PIL import Image, ImageOps, UnidentifiedImageError
from app.metadata import inspect_metadata
from app.forgery import analyze_copy_move
from app.people import analyze_people

MAX_BYTES = 10 * 1024 * 1024
MAX_PIXELS = 20_000_000
SUPPORTED_FORMATS = {'JPEG', 'PNG', 'GIF'}


class InvalidImage(ValueError):
    pass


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
                    raise InvalidImage('Yalnızca JPEG, PNG ve GIF destekleniyor.')
                width, height = image.size
                if width * height > MAX_PIXELS:
                    raise InvalidImage('Görsel en fazla 20 milyon piksel olabilir.')
                frames = getattr(image, 'n_frames', 1)
                metadata, ai_metadata = inspect_metadata(image)
                # İlk kare tamamen çözülür; bozuk dosyalar kabul edilmez.
                image.seek(0)
                image.load()
                forgery = analyze_copy_move(image)
                preview = ImageOps.exif_transpose(image).convert('RGB')
                preview.thumbnail((1200, 1200))
                people = analyze_people(preview)
                output = io.BytesIO()
                preview.save(output, format='JPEG', quality=85)
        return {
            'image': {'format': fmt, 'width': width, 'height': height,
                      'bytes': len(data), 'frames': frames},
            'preview': 'data:image/jpeg;base64,' + base64.b64encode(output.getvalue()).decode(),
            'forgery': forgery,
            'people': people,
            'metadata': metadata,
            'ai_metadata': ai_metadata,
            'modules': [
                {'name': 'Özellik tabanlı sahtecilik analizi', 'status': 'ready'},
                {'name': 'Yapay zekâ ile sahtecilik analizi (iki algoritma)', 'status': 'planned'},
                {'name': 'Kişi sayımı', 'status': 'ready' if people['status'] == 'ok' else 'unavailable'},
                {'name': 'Yaş tahmini', 'status': 'planned'}],
            'note': 'GIF önizlemesinde ve kişi sayımında yalnızca ilk kare kullanılır.' if fmt == 'GIF' else ''
        }
    except InvalidImage:
        raise
    except (UnidentifiedImageError, OSError, ValueError, SyntaxError,
            Image.DecompressionBombError, Image.DecompressionBombWarning) as exc:
        raise InvalidImage('Görsel okunamadı veya güvenli boyut sınırını aşıyor.') from exc

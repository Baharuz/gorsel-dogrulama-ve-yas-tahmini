"""Dosya inceleme katmanı. Model sonuçları bu katmana daha sonra eklenecek."""
import base64
import io
import warnings
from PIL import Image, ImageOps, UnidentifiedImageError

MAX_BYTES = 10 * 1024 * 1024
MAX_PIXELS = 20_000_000
SUPPORTED_FORMATS = {'JPEG', 'PNG', 'GIF'}
AI_MARKERS = ('stable diffusion', 'midjourney', 'dall-e', 'dall·e', 'comfyui', 'automatic1111')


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
                metadata = {str(k): str(v)[:2000] for k, v in image.info.items()
                            if isinstance(v, (str, int, float))}
                metadata.update({f'EXIF {k}': str(v)[:2000]
                                 for k, v in image.getexif().items()})
                # İlk kare tamamen çözülür; bozuk dosyalar kabul edilmez.
                image.seek(0)
                image.load()
                preview = ImageOps.exif_transpose(image).convert('RGB')
                preview.thumbnail((1200, 1200))
                output = io.BytesIO()
                preview.save(output, format='JPEG', quality=85)
        text = ' '.join(metadata.values()).lower()
        matches = [marker for marker in AI_MARKERS if marker in text]
        return {
            'image': {'format': fmt, 'width': width, 'height': height,
                      'bytes': len(data), 'frames': frames},
            'preview': 'data:image/jpeg;base64,' + base64.b64encode(output.getvalue()).decode(),
            'metadata': metadata,
            'ai_metadata': {
                'status': 'indicator_found' if matches else 'no_indicator_found',
                'matches': matches,
                'note': 'Metadata değiştirilebilir. Etiket bulunmaması görselin gerçek olduğunu kanıtlamaz. Bu inceleme C2PA doğrulaması içermez.'},
            'modules': [
                {'name': 'Özellik tabanlı sahtecilik analizi', 'status': 'planned'},
                {'name': 'Yapay zekâ ile sahtecilik analizi (iki algoritma)', 'status': 'planned'},
                {'name': 'Kişi sayımı', 'status': 'planned'},
                {'name': 'Yaş tahmini', 'status': 'planned'}],
            'note': 'GIF dosyalarında önizleme yalnızca ilk kareyi gösterir.'
        }
    except InvalidImage:
        raise
    except (UnidentifiedImageError, OSError, ValueError, SyntaxError,
            Image.DecompressionBombError, Image.DecompressionBombWarning) as exc:
        raise InvalidImage('Görsel okunamadı veya güvenli boyut sınırını aşıyor.') from exc

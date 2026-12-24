"""Görsel kaynağı (Data katmanı).

Sorumluluklar: yüklenen baytları doğrulamak, Pillow ile açmak, üst verisini
çıkarmak ve analiz önizlemesini üretmek. Kurallar iş katmanında değil burada
uygulanır; böylece analiz servisi yalnızca akışı yönetir.
"""

from __future__ import annotations

import base64
import io
import warnings
from contextlib import contextmanager
from typing import Iterator

from PIL import Image, ImageOps, UnidentifiedImageError

from app.config import Settings
from app.core.contracts import DecodedImage, ImageInfo
from app.core.errors import InvalidImage

#: ISO-BMFF (mp4/mov), Matroska/WebM ve AVI imzaları görsel değildir.
_ISO_BMFF_OFFSET = 4
_ISO_BMFF_MARKER = b'ftyp'
_MATROSKA_MARKER = b'\x1a\x45\xdf\xa3'
_RIFF_MARKER = b'RIFF'
_AVI_MARKER = b'AVI '


def looks_like_video(data: bytes) -> bool:
    """Yaygın video konteyner imzalarını tanır."""
    if len(data) >= 12 and data[_ISO_BMFF_OFFSET:_ISO_BMFF_OFFSET + 4] == _ISO_BMFF_MARKER:
        return True
    if data.startswith(_MATROSKA_MARKER):
        return True
    if data.startswith(_RIFF_MARKER) and data[8:12] == _AVI_MARKER:
        return True
    return False


class PillowImageReader:
    """Bayt -> doğrulanmış `DecodedImage` (port: `ImageReader`)."""

    def __init__(self, settings: Settings) -> None:
        self._settings = settings

    @contextmanager
    def open(self, data: bytes) -> Iterator[DecodedImage]:
        self._validate_envelope(data)
        try:
            with warnings.catch_warnings():
                warnings.simplefilter('error', Image.DecompressionBombWarning)
                with Image.open(io.BytesIO(data)) as image:
                    info = self._describe(image, len(data))
                    yield DecodedImage(image=image, info=info)
        except InvalidImage:
            raise
        except (Image.DecompressionBombError, Image.DecompressionBombWarning) as exc:
            # Piksel bombası: bayt boyutu küçük ama çözünürlük sınırın üstünde.
            raise InvalidImage(self._settings.pixel_limit_message) from exc
        except (UnidentifiedImageError, OSError, ValueError, SyntaxError) as exc:
            raise InvalidImage(self._settings.unreadable_message) from exc

    def _validate_envelope(self, data: bytes) -> None:
        if not data:
            raise InvalidImage(self._settings.empty_message)
        if len(data) > self._settings.max_bytes:
            raise InvalidImage(self._settings.file_size_message)
        if looks_like_video(data):
            raise InvalidImage(self._settings.video_message)

    def _describe(self, image: Image.Image, size_bytes: int) -> ImageInfo:
        image_format = image.format or ''
        if image_format not in self._settings.supported_formats:
            raise InvalidImage(self._settings.format_message)
        width, height = image.size
        if width * height > self._settings.max_pixels:
            raise InvalidImage(self._settings.pixel_limit_message)
        return ImageInfo(
            format=image_format,
            width=width,
            height=height,
            size_bytes=size_bytes,
            frames=getattr(image, 'n_frames', 1),
        )


def build_analysis_preview(image: Image.Image, max_side: int) -> Image.Image:
    """EXIF yönünü düzelten tek RGB önizleme üretir.

    Önceden hem kopya-bölge hem kişi/yüz analizi için iki ayrı tam boy RGB kopya
    üretiliyordu; tek önizleme paylaşılarak bellek ve CPU tasarrufu sağlanır.
    """
    preview = ImageOps.exif_transpose(image).convert('RGB')
    preview.thumbnail((max_side, max_side))
    return preview


class JpegPreviewEncoder:
    """Analiz önizlemesini JPEG data-URI olarak kodlar (port: `PreviewEncoder`)."""

    def __init__(self, quality: int = 85) -> None:
        self._quality = quality

    def to_data_uri(self, image: Image.Image) -> str:
        buffer = io.BytesIO()
        image.save(buffer, format='JPEG', quality=self._quality)
        encoded = base64.b64encode(buffer.getvalue()).decode('ascii')
        buffer.close()
        return 'data:image/jpeg;base64,' + encoded

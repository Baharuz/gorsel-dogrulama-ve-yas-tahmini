"""Core katmanı sözleşmeleri: portlar ve katmanlar arası veri taşıyıcıları.

Business katmanı yalnızca bu protokollere bağımlıdır; gerçek uygulamalar Data
katmanında (görsel çözme, model keşfi) ya da mevcut analiz modüllerinde bulunur.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Callable, ContextManager, Protocol

from PIL import Image


@dataclass(frozen=True)
class ImageInfo:
    """Çözümlenmiş görselin değişmez üst verisi."""

    format: str
    width: int
    height: int
    size_bytes: int
    frames: int


@dataclass(frozen=True)
class DecodedImage:
    """Açık PIL görseli + üst verisi (çağıran `with` bloğu ile kapatır)."""

    image: Image.Image
    info: ImageInfo


class ImageReader(Protocol):
    """Yüklenen baytları doğrulanmış bir görsele çevirir (Data katmanı)."""

    def open(self, data: bytes) -> ContextManager[DecodedImage]:
        ...


class MetadataAnalyzer(Protocol):
    def __call__(self, image: Image.Image) -> tuple[dict, dict]:
        ...


class CopyMoveAnalyzer(Protocol):
    def __call__(self, image: Image.Image) -> dict:
        ...


class AiForensicsAnalyzer(Protocol):
    def __call__(self, data: bytes) -> dict:
        ...


class PersonAnalyzer(Protocol):
    def __call__(self, image: Image.Image) -> dict:
        ...


class FaceAnalyzer(Protocol):
    def __call__(self, image: Image.Image) -> dict:
        ...


@dataclass(frozen=True)
class Detectors:
    """Enjekte edilen analiz portları; sıra ve isimler sözleşmedir."""

    metadata: MetadataAnalyzer
    forgery: CopyMoveAnalyzer
    akaze: CopyMoveAnalyzer
    copy_move: CopyMoveAnalyzer
    ai_forensics: AiForensicsAnalyzer
    people: PersonAnalyzer
    faces: FaceAnalyzer


class FaceLinker(Protocol):
    """Yüzleri kişi kutularıyla eşleştiren iş kuralı."""

    def link(self, people: dict, faces: dict) -> dict:
        ...


class PreviewEncoder(Protocol):
    """Analiz önizlemesini data-URI olarak kodlar."""

    def to_data_uri(self, image: Image.Image) -> str:
        ...


#: Bir modül çöktüğünde döndürülecek nötr sonucu üreten çağrılabilir.
#: Tek argümanı kullanıcıya gösterilecek güvenli hatadır.
ModuleFallback = Callable[[str], Any]

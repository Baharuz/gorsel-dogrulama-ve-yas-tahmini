"""Uygulama yapılandırması.

Tek bir değişmez (immutable) ayar nesnesi tüm katmanlara enjekte edilir; böylece
sınırlar, biçimler ve önizleme parametreleri tek yerden yönetilir.
"""

from __future__ import annotations

from dataclasses import dataclass, field, replace
from pathlib import Path
from typing import Any, Mapping

DEFAULT_MAX_BYTES = 10 * 1024 * 1024
DEFAULT_MAX_PIXELS = 20_000_000
DEFAULT_MAX_CONTENT_LENGTH = 11 * 1024 * 1024
DEFAULT_SUPPORTED_FORMATS = frozenset({'JPEG', 'PNG', 'GIF'})


@dataclass(frozen=True)
class Settings:
    """Uygulama genelindeki sabitler (Core/Data/Business/Presentation ortak)."""

    max_bytes: int = DEFAULT_MAX_BYTES
    max_pixels: int = DEFAULT_MAX_PIXELS
    max_content_length: int = DEFAULT_MAX_CONTENT_LENGTH
    supported_formats: frozenset[str] = DEFAULT_SUPPORTED_FORMATS
    preview_max_side: int = 1200
    preview_quality: int = 85
    # None ise Data katmanı `app.ai_forensics.DEFAULT_MODEL_DIR` kullanır.
    model_dir: Path | None = None
    model_cache_seconds: float = 30.0
    # Aynı anda çalışabilecek ağır model çıkarımı sayısı (bellek tavanı).
    inference_slots: int = 2
    # Tarayıcı dışı istemciler için ek izinli kaynaklar (Origin başlığı).
    allowed_origins: frozenset[str] = field(default_factory=frozenset)

    # --- Kullanıcıya gösterilen metinler ---------------------------------
    @property
    def file_size_message(self) -> str:
        return f'Dosya boyutu en fazla {self.max_bytes // (1024 * 1024)} MB olabilir.'

    @property
    def pixel_limit_message(self) -> str:
        return (
            'Görsel en fazla '
            f'{self.max_pixels // 1_000_000} milyon piksel olabilir.'
        )

    @property
    def format_message(self) -> str:
        preferred = [name for name in ('JPEG', 'PNG', 'GIF')
                     if name in self.supported_formats]
        ordered = preferred or sorted(self.supported_formats)
        if not ordered:
            return 'Desteklenen görsel biçimi tanımlı değil.'
        if len(ordered) == 1:
            return f'Yalnızca {ordered[0]} destekleniyor.'
        return f"Yalnızca {', '.join(ordered[:-1])} ve {ordered[-1]} destekleniyor."

    @property
    def video_message(self) -> str:
        return 'Video analizi desteklenmiyor. JPEG, PNG veya GIF görsel yükleyin.'

    @property
    def empty_message(self) -> str:
        return 'Dosya boş.'

    @property
    def unreadable_message(self) -> str:
        return 'Görsel okunamadı veya güvenli boyut sınırını aşıyor.'

    @property
    def missing_upload_message(self) -> str:
        return 'Lütfen bir görsel seçin.'

    def with_overrides(self, **changes: Any) -> 'Settings':
        return replace(self, **changes)

    @classmethod
    def from_mapping(cls, mapping: Mapping[str, Any] | None = None) -> 'Settings':
        """Flask config ya da sözlükten ayar üretir (testlerde de kullanılır)."""
        mapping = mapping or {}
        defaults = cls()
        max_bytes = int(mapping.get('MAX_UPLOAD_BYTES', defaults.max_bytes))
        model_dir = mapping.get('MODEL_DIR', defaults.model_dir)
        if model_dir is not None:
            model_dir = Path(model_dir)
        origin_value = mapping.get('ALLOWED_ORIGINS')
        if origin_value is None:
            allowed_origins = defaults.allowed_origins
        elif isinstance(origin_value, str):
            allowed_origins = frozenset(
                item.strip() for item in origin_value.split(',') if item.strip()
            )
        else:
            allowed_origins = frozenset(origin_value)
        return cls(
            max_bytes=max_bytes,
            max_pixels=int(mapping.get('MAX_PIXELS', defaults.max_pixels)),
            max_content_length=int(
                mapping.get('MAX_CONTENT_LENGTH', defaults.max_content_length)
            ),
            preview_max_side=int(
                mapping.get('PREVIEW_MAX_SIDE', defaults.preview_max_side)
            ),
            preview_quality=int(
                mapping.get('PREVIEW_QUALITY', defaults.preview_quality)
            ),
            model_dir=model_dir,
            model_cache_seconds=float(
                mapping.get('MODEL_CACHE_SECONDS', defaults.model_cache_seconds)
            ),
            inference_slots=int(
                mapping.get('INFERENCE_SLOTS', defaults.inference_slots)
            ),
            allowed_origins=allowed_origins,
        )

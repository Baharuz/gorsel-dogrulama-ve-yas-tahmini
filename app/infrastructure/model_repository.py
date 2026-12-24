"""Model deposu (Data katmanı).

Model dosyalarının varlığını ve hangi motorun (legacy / detectra-v3) etkin
olduğunu belirler. Ağırlıklar burada YÜKLENMEZ: keşif sonucu kısa süreli
önbelleğe alınır, böylece her istekte disk taraması yapılmaz ve sağlık ucu
model belleği tüketmez.
"""

from __future__ import annotations

import threading
import time
from dataclasses import dataclass
from pathlib import Path

LEGACY_ENGINE = 'legacy'
DETECTRA_ENGINE = 'detectra-v3'


@dataclass(frozen=True)
class ModelCatalog:
    """Diskte bulunan model dosyalarının değişmez fotoğrafı."""

    model_dir: Path
    spectral: Path
    spatial: Path
    detectra: Path

    @property
    def legacy_ready(self) -> bool:
        return self.spectral.is_file() and self.spatial.is_file()

    @property
    def detectra_ready(self) -> bool:
        return self.detectra.is_file()

    @property
    def engine(self) -> str:
        return DETECTRA_ENGINE if self.detectra_ready else LEGACY_ENGINE

    def availability(self) -> dict:
        from app import ai_forensics

        return {
            'engine': self.engine,
            'onnxruntime': 'available' if ai_forensics.ort is not None else 'unavailable',
            'legacy': 'ready' if self.legacy_ready else 'missing',
            'detectra': 'ready' if self.detectra_ready else 'missing',
        }


class ModelRepository:
    """Model dosyası keşfi + TTL önbelleği (thread-safe)."""

    def __init__(
        self,
        model_dir: Path | None = None,
        cache_seconds: float = 30.0,
        clock=time.monotonic,
    ) -> None:
        self._model_dir = Path(model_dir) if model_dir is not None else None
        self._cache_seconds = max(0.0, float(cache_seconds))
        self._clock = clock
        self._lock = threading.Lock()
        self._catalog: ModelCatalog | None = None
        self._cached_at = 0.0

    def catalog(self) -> ModelCatalog:
        with self._lock:
            now = self._clock()
            if self._catalog is not None and (now - self._cached_at) < self._cache_seconds:
                return self._catalog
            catalog = self._discover()
            self._catalog = catalog
            self._cached_at = now
            return catalog

    def engine(self) -> str:
        return self.catalog().engine

    def availability(self) -> dict:
        return self.catalog().availability()

    def invalidate(self) -> None:
        with self._lock:
            self._catalog = None
            self._cached_at = 0.0

    def _discover(self) -> ModelCatalog:
        # Ağır modül yalnızca keşif anında içe aktarılır (import maliyeti düşük
        # tutulur ve model dir sabiti tek kaynaktan okunur).
        from app import ai_forensics

        model_dir = self._model_dir or Path(ai_forensics.DEFAULT_MODEL_DIR)
        return ModelCatalog(
            model_dir=model_dir,
            spectral=model_dir / ai_forensics.SPECTRAL_MODEL_FILENAME,
            spatial=model_dir / ai_forensics.SPATIAL_MODEL_FILENAME,
            detectra=model_dir / ai_forensics.DETECTRA_MODEL_FILENAME,
        )

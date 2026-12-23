"""Analiz akışı (Business katmanı).

Tek bir görselin tüm analiz hattını yönetir: Data katmanından çözümlenmiş
görseli alır, enjekte edilen portları (detectors) sırayla çalıştırır, her
modülü izole eder ve sunuma hazır sözlüğü üretir.

Bellek/CPU için alınan önlemler:
* EXIF yönü ve 1200 px önizleme yalnızca BİR kez üretilir; kopya-bölge, kişi,
  yüz ve önizleme kodlaması aynı nesneyi paylaşır (önceden iki tam boy RGB
  kopya üretiliyordu).
* Ağır çıkarım bloğu `InferenceGate` ile eşzamanlılık sınırına alınır.
* Açılmış görsel ve önizleme iş bitince kapatılır; ham bayt tutulmaz.
"""

from __future__ import annotations

import logging
from functools import partial
from typing import Any

from PIL import Image

from app.business.fallbacks import Fallbacks
from app.business.module_report import ModuleReportBuilder
from app.config import Settings
from app.core.contracts import (
    Detectors,
    FaceLinker,
    ImageInfo,
    ImageReader,
    PreviewEncoder,
)
from app.core.gate import InferenceGate
from app.core.isolation import ModuleIsolator
from app.infrastructure.image_source import build_analysis_preview

GIF_NOTE = (
    'GIF önizlemesinde, kişi sayımında ve yüz analizinde '
    'yalnızca ilk kare kullanılır.'
)


class AnalysisService:
    """Görsel analiz use-case'i (Presentation katmanı buradan çağırır)."""

    def __init__(
        self,
        *,
        settings: Settings,
        reader: ImageReader,
        detectors: Detectors,
        isolator: ModuleIsolator,
        linker: FaceLinker,
        preview_encoder: PreviewEncoder,
        reporter: ModuleReportBuilder,
        fallbacks: Fallbacks,
        gate: InferenceGate,
        logger: logging.Logger | None = None,
    ) -> None:
        self._settings = settings
        self._reader = reader
        self._detectors = detectors
        self._isolator = isolator
        self._linker = linker
        self._preview_encoder = preview_encoder
        self._reporter = reporter
        self._fallbacks = fallbacks
        self._gate = gate
        self._logger = logger or logging.getLogger(__name__)

    def analyze(self, data: bytes) -> dict:
        """Ham görsel baytlarını analiz raporuna çevirir.

        Bellek tavanı gereği kapı (gate) TÜM hattı kapsar: çözme, metadata,
        ORB, önizleme üretimi, model çıkarımı ve önizleme kodlaması. Böylece
        eşzamanlı istek sayısı hiçbir aşamada slot sınırını aşmaz.
        """
        with self._gate:
            return self._analyze_locked(data)

    def _analyze_locked(self, data: bytes) -> dict:
        """`analyze` gövdesi; yalnızca kapı tutulurken çağrılır."""
        with self._reader.open(data) as decoded:
            image = decoded.image
            info = decoded.info

            metadata, ai_metadata = self._isolator.run(
                'Metadata incelemesi',
                lambda: self._detectors.metadata(image),
                self._fallbacks.metadata,
            )

            image.seek(0)
            image.load()

            forgery = self._isolator.run(
                'Özellik tabanlı sahtecilik analizi',
                lambda: self._detectors.forgery(image),
                self._fallbacks.forgery,
            )

            result = self._analyze_preview(image, data)
            faces = self._isolator.run(
                'Yüz-kişi eşleştirme',
                lambda: self._linker.link(result['people'], result['faces']),
                lambda _message: result['faces'],
            )

            modules = self._reporter.build(
                forgery=forgery,
                copy_move=result['copy_move'],
                akaze=result['akaze'],
                ai_forensics=result['ai_forensics'],
                ai_metadata=ai_metadata,
                people=result['people'],
                faces=faces,
            )

            return self._build_payload(
                info=info,
                size_bytes=len(data),
                forgery=forgery,
                result=result,
                faces=faces,
                metadata=metadata,
                ai_metadata=ai_metadata,
                modules=modules,
            )

    def _analyze_preview(self, image: Image.Image, data: bytes) -> dict[str, Any]:
        """Önizleme bağımlı modülleri çalıştırır ve önizlemeyi kodlar.

        Not: kapı `analyze` içinde tutulur; burada tekrar girilmez (iç içe
        kilit yok). Modüller yine tek tek izole edilir.
        """
        preview = build_analysis_preview(image, self._settings.preview_max_side)
        width, height = preview.size
        try:
            result: dict[str, Any] = {
                'akaze': self._isolator.run(
                    'AKAZE kopya-bölge analizi',
                    lambda: self._detectors.akaze(preview),
                    self._fallbacks.akaze,
                ),
                'copy_move': self._isolator.run(
                    'ORB kopya-bölge analizi',
                    lambda: self._detectors.copy_move(preview),
                    self._fallbacks.copy_move,
                ),
                'ai_forensics': self._isolator.run(
                    'Yapay zekâ sahtecilik analizi',
                    lambda: self._detectors.ai_forensics(data),
                    self._fallbacks.ai_forensics,
                ),
                'people': self._isolator.run(
                    'Kişi sayımı',
                    lambda: self._detectors.people(preview),
                    partial(self._fallbacks.people, width, height),
                ),
                'faces': self._isolator.run(
                    'Yaş tahmini',
                    lambda: self._detectors.faces(preview),
                    partial(self._fallbacks.faces, width, height),
                ),
            }
            result['analysis_size'] = {'width': width, 'height': height}
            result['preview_uri'] = self._preview_encoder.to_data_uri(preview)
            return result
        finally:
            preview.close()

    def _build_payload(
        self,
        *,
        info: ImageInfo,
        size_bytes: int,
        forgery: dict,
        result: dict[str, Any],
        faces: dict,
        metadata: dict,
        ai_metadata: dict,
        modules: list[dict],
    ) -> dict:
        return {
            'image': {
                'format': info.format,
                'width': info.width,
                'height': info.height,
                'bytes': size_bytes,
                'frames': info.frames,
            },
            'preview': result['preview_uri'],
            'forgery': forgery,
            'copy_move': result['copy_move'],
            'akaze': result['akaze'],
            'analysis_size': result['analysis_size'],
            'ai_forensics': result['ai_forensics'],
            # `dev` dalındaki alias sözleşmesi: aynı nesne iki anahtarda.
            'ai_forgery': result['ai_forensics'],
            'people': result['people'],
            'faces': faces,
            'metadata': metadata,
            'ai_metadata': ai_metadata,
            'modules': modules,
            'note': GIF_NOTE if info.format == 'GIF' else '',
        }

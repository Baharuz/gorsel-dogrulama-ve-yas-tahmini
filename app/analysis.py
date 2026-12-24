"""Geriye dönük uyumlu analiz arayüzü (facade).

Tüm analiz algoritmaları kendi modüllerinde (metadata, forgery, copy_move,
people, face_age, ai_forensics) korunur. Bu modül:

* eski genel API'yi (`inspect_image`, `match_faces_to_people`, `run_module`,
  `build_modules`, `InvalidImage`, sabitler) aynen sunar,
* varsayılan analiz portlarını (Data/ML uygulamalarını) bağlar,
* testlerin `app.analysis.<algoritma>` üzerinden yamalayabilmesi için
  çağrıları modül global'leri üzerinden gecikmeli (late-binding) yapar.

Uygulama akışı artık Presentation -> Business -> Data/Core katmanlarındadır;
burası yalnızca köprü katmanıdır.
"""

from __future__ import annotations

import logging
from pathlib import Path
from typing import Any, Callable

from app.ai_forensics import analyze_ai_forgery
from app.business.analysis_service import AnalysisService
from app.business.face_linker import FacePersonLinker
from app.business.module_report import ModuleReportBuilder
from app.config import (
    DEFAULT_MAX_BYTES,
    DEFAULT_MAX_PIXELS,
    DEFAULT_SUPPORTED_FORMATS,
    Settings,
)
from app.container import build_container, get_default_container
from app.copy_move import inspect_copy_move
from app.core.contracts import Detectors
from app.core.errors import InvalidImage
from app.core.isolation import ModuleIsolator
from app.face_age import analyze_faces
from app.forgery import analyze_copy_move
from app.metadata import inspect_metadata
from app.people import analyze_people

# --- Eski genel sabitler (geriye dönük uyumluluk) -------------------------
MAX_BYTES = DEFAULT_MAX_BYTES
MAX_PIXELS = DEFAULT_MAX_PIXELS
SUPPORTED_FORMATS = frozenset(DEFAULT_SUPPORTED_FORMATS)
MAX_PREVIEW_SIDE = 1200
PREVIEW_QUALITY = 85

_ISOLATOR = ModuleIsolator(logging.getLogger(__name__))


def default_detectors(model_dir: Path | None = None) -> Detectors:
    """Varsayılan port demeti.

    Lambda'lar modül global'lerini çağrı anında çözer; bu yüzden
    `app.analysis.analyze_people` gibi isimlerin yamalanması (unittest.mock)
    akışı gerçekten etkiler.
    """
    def analyze_ai(data):
        if model_dir is None:
            return analyze_ai_forgery(data)
        return analyze_ai_forgery(data, model_dir=model_dir)

    return Detectors(
        metadata=lambda image: inspect_metadata(image),
        forgery=lambda image: analyze_copy_move(image),
        copy_move=lambda image: inspect_copy_move(image, 'ORB'),
        ai_forensics=analyze_ai,
        people=lambda image: analyze_people(image),
        faces=lambda image: analyze_faces(image),
    )


def build_service(settings: Settings | None = None) -> AnalysisService:
    """Yeni bir analiz servisi örneği üretir (izole grafik)."""
    settings = settings or Settings()
    container = build_container(settings, default_detectors(settings.model_dir))
    return container.resolve(AnalysisService)


def inspect_image(data: bytes) -> dict:
    """Ham görsel baytlarını analiz raporuna çevirir (eski giriş noktası)."""
    container = get_default_container(detectors_factory=default_detectors)
    service: AnalysisService = container.resolve(AnalysisService)
    return service.analyze(data)


def match_faces_to_people(people: dict, faces: dict) -> dict:
    """Yüzleri kişi kutularıyla eşleştirir (eski yardımcı)."""
    return FacePersonLinker().link(people, faces)


def run_module(name: str, operation: Callable[[], Any], fallback: Callable[[str], Any]) -> Any:
    """Tek bir modülü hata izolasyonu içinde çalıştırır (eski yardımcı)."""
    return _ISOLATOR.run(name, operation, fallback)


def build_modules(**results: Any) -> list[dict]:
    """Analiz sonuçlarından modül durum listesi üretir (eski yardımcı)."""
    return ModuleReportBuilder().build(**results)


__all__ = [
    'InvalidImage',
    'MAX_BYTES',
    'MAX_PIXELS',
    'MAX_PREVIEW_SIDE',
    'PREVIEW_QUALITY',
    'SUPPORTED_FORMATS',
    'analyze_ai_forgery',
    'analyze_copy_move',
    'analyze_faces',
    'analyze_people',
    'build_modules',
    'build_service',
    'default_detectors',
    'inspect_copy_move',
    'inspect_image',
    'inspect_metadata',
    'match_faces_to_people',
    'run_module',
]

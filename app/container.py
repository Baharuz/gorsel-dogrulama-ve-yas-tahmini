"""Bağımlılık enjeksiyonu (DI).

Katmanlar somut sınıflara değil portlara bağlıdır; bu modül portların gerçek
uygulamalarla eşleştirildiği tek yerdir (composition root). Ağır model veya
Flask bağımlılığı içermez.
"""

from __future__ import annotations

import threading
from typing import Any, Callable

from app.business.analysis_service import AnalysisService
from app.business.face_linker import FacePersonLinker
from app.business.fallbacks import Fallbacks
from app.business.module_report import ModuleReportBuilder
from app.config import Settings
from app.core.contracts import Detectors, ImageReader, PreviewEncoder
from app.core.gate import InferenceGate
from app.core.isolation import ModuleIsolator
from app.infrastructure.image_source import JpegPreviewEncoder, PillowImageReader
from app.infrastructure.model_repository import ModelRepository
from app.presentation.security import OriginPolicy, RequestGuard

Provider = Callable[['Container'], Any]


class Container:
    """Küçük, iş parçacığı güvenli servis kayıt defteri."""

    def __init__(self) -> None:
        self._providers: dict[Any, Provider] = {}
        self._singletons: set[Any] = set()
        self._instances: dict[Any, Any] = {}
        self._lock = threading.RLock()

    def instance(self, key: Any, value: Any) -> Any:
        """Hazır bir nesneyi kaydeder (her zaman aynı nesne döner)."""
        with self._lock:
            self._instances[key] = value
            self._singletons.add(key)
        return value

    def singleton(self, key: Any, provider: Provider) -> None:
        """İlk çözümlemede üretilip saklanacak sağlayıcı kaydeder."""
        with self._lock:
            self._providers[key] = provider
            self._singletons.add(key)
            self._instances.pop(key, None)

    def factory(self, key: Any, provider: Provider) -> None:
        """Her çözümlemede yeni nesne üreten sağlayıcı kaydeder."""
        with self._lock:
            self._providers[key] = provider
            self._singletons.discard(key)
            self._instances.pop(key, None)

    def resolve(self, key: Any) -> Any:
        with self._lock:
            if key in self._instances:
                return self._instances[key]
            provider = self._providers.get(key)
            if provider is None:
                raise KeyError(f'Kayıtlı servis yok: {key!r}')
            is_singleton = key in self._singletons
        value = provider(self)
        if is_singleton:
            with self._lock:
                self._instances.setdefault(key, value)
                return self._instances[key]
        return value

    def __contains__(self, key: Any) -> bool:
        with self._lock:
            return key in self._providers or key in self._instances


def build_container(settings: Settings, detectors: Detectors) -> Container:
    """Ayarlar ve analiz portlarından tam servis grafiğini kurar."""
    container = Container()
    container.instance(Settings, settings)
    container.instance(Detectors, detectors)

    reader: ImageReader = PillowImageReader(settings)
    container.instance(PillowImageReader, reader)
    container.instance(ImageReader, reader)

    encoder = JpegPreviewEncoder(settings.preview_quality)
    container.instance(PreviewEncoder, encoder)
    container.instance(JpegPreviewEncoder, encoder)

    container.instance(ModelRepository, ModelRepository(
        model_dir=settings.model_dir,
        cache_seconds=settings.model_cache_seconds,
    ))
    container.instance(ModuleIsolator, ModuleIsolator())
    container.instance(FacePersonLinker, FacePersonLinker())
    container.instance(ModuleReportBuilder, ModuleReportBuilder())
    container.instance(Fallbacks, Fallbacks())
    container.instance(InferenceGate, InferenceGate(settings.inference_slots))
    container.instance(
        RequestGuard,
        RequestGuard(OriginPolicy(allowed_origins=settings.allowed_origins)),
    )

    service = AnalysisService(
        settings=settings,
        reader=reader,
        detectors=detectors,
        isolator=container.resolve(ModuleIsolator),
        linker=container.resolve(FacePersonLinker),
        preview_encoder=encoder,
        reporter=container.resolve(ModuleReportBuilder),
        fallbacks=container.resolve(Fallbacks),
        gate=container.resolve(InferenceGate),
    )
    container.instance(AnalysisService, service)
    return container


_DEFAULT_CONTAINER: Container | None = None
_DEFAULT_LOCK = threading.Lock()


def get_default_container(
    settings: Settings | None = None,
    detectors_factory: Callable[[], Detectors] | None = None,
) -> Container:
    """Süreç genelindeki varsayılan konteyner (ilk çağrıda kurulur)."""
    global _DEFAULT_CONTAINER
    if _DEFAULT_CONTAINER is not None:
        return _DEFAULT_CONTAINER
    with _DEFAULT_LOCK:
        if _DEFAULT_CONTAINER is None:
            if detectors_factory is None:
                # Döngüsel importu önlemek için tembel içe aktarma.
                from app.analysis import default_detectors

                detectors_factory = default_detectors
            _DEFAULT_CONTAINER = build_container(
                settings or Settings(),
                detectors_factory(),
            )
    return _DEFAULT_CONTAINER


def set_default_container(container: Container) -> None:
    """Testlerin/araçların konteyneri değiştirmesine izin verir."""
    global _DEFAULT_CONTAINER
    with _DEFAULT_LOCK:
        _DEFAULT_CONTAINER = container


def reset_default_container() -> None:
    global _DEFAULT_CONTAINER
    with _DEFAULT_LOCK:
        _DEFAULT_CONTAINER = None

"""Hata izolasyonu (Core katmanı).

Bir analiz modülü çöktüğünde diğer modüllerin sonuçları korunur: modül hatası
loglanır, kullanıcıya yalnızca güvenli metin döner, ayrıntı sızdırılmaz.
"""

from __future__ import annotations

import logging
from typing import Any, Callable

from app.core.contracts import ModuleFallback

_PUBLIC_TEMPLATE = '{module} çalıştırılırken beklenmeyen bir hata oluştu.'


class ModuleIsolator:
    """Tek bir modülü sınırları içinde çalıştırır (fault isolation)."""

    def __init__(self, logger: logging.Logger | None = None) -> None:
        self._logger = logger or logging.getLogger(__name__)

    def run(
        self,
        module: str,
        operation: Callable[[], Any],
        fallback: ModuleFallback,
    ) -> Any:
        try:
            return operation()
        except Exception:  # noqa: BLE001 - izolasyon sınırı bilinçli olarak geniş
            self._logger.exception('%s modülü çalıştırılamadı', module)
            return fallback(_PUBLIC_TEMPLATE.format(module=module))

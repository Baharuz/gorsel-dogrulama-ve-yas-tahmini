"""İstek kaynağı güvenliği (Presentation katmanı).

Tarayıcıdan gelen analiz isteklerinin başka bir siteden tetiklenmesini engeller.
Kontrol yalnızca başlıklara bakar; bu yüzden multipart gövdesi ayrıştırılmadan
ÖNCE çalışır (büyük gövde + çapraz kaynak isteği 413 yerine 403 alır).
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from typing import Any

from app.core.errors import ForbiddenRequest

CROSS_SITE = 'cross-site'
NULL_ORIGIN = 'null'


@dataclass(frozen=True)
class OriginPolicy:
    """Aynı kaynak (same-origin) kuralı + ek izinli kaynaklar."""

    allowed_origins: frozenset[str] = frozenset()
    require_same_origin: bool = True

    def allows(self, origin: str | None, host_url: str, fetch_site: str | None) -> bool:
        if fetch_site == CROSS_SITE:
            return False
        if origin is None:
            # Origin başlığı yok: aynı kaynak ya da tarayıcı dışı istemci.
            return True
        normalized = origin.strip()
        if not normalized or normalized.lower() == NULL_ORIGIN:
            return False
        if not self.require_same_origin:
            return True
        return (
            normalized.rstrip('/') == host_url.rstrip('/')
            or normalized in self.allowed_origins
        )


class RequestGuard:
    """Analiz ucunu kaynak başlıklarına göre korur."""

    def __init__(
        self,
        policy: OriginPolicy | None = None,
        logger: logging.Logger | None = None,
    ) -> None:
        self._policy = policy or OriginPolicy()
        self._logger = logger or logging.getLogger(__name__)

    def enforce(self, request: Any) -> None:
        origin = request.headers.get('Origin')
        if self._policy.allows(
            origin,
            request.host_url,
            request.headers.get('Sec-Fetch-Site'),
        ):
            return
        self._logger.warning(
            'Çapraz kaynaklı analiz isteği reddedildi (origin=%s)', origin
        )
        raise ForbiddenRequest('Başka bir siteden görsel analizi başlatılamaz.')

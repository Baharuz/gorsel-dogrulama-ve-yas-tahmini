"""Ağır model çıkarımı için bellek tavanı (Core katmanı).

Model oturumları ve ara diziler büyük olduğundan, aynı anda yapılan çözme ve
çıkarım işi sınırlandırılır; böylece paralel isteklerde bellek şişmesi ve OOM
engellenir.

Güvenlik kuralları:
* Kapı bir istek hattının TAMAMINI kapsar (çözme + analiz + önizleme).
* Aynı iş parçacığında iç içe girme desteklenir ama **tek** izin tüketir:
  iç çağrı yeni izin almaz, çıkışta da serbest bırakmaz. Böylece yanlışlıkla
  iç içe kullanım kilitlenmeye (deadlock) veya izin sızmasına yol açmaz.
* Her çıkış yolu (istisna dahil) `__exit__` ile izni geri verir.
"""

from __future__ import annotations

import threading
from types import TracebackType

_DEPTH_ATTR = 'gate_depth'


class InferenceGate:
    """Semaphore tabanlı, iç içe girişe dayanıklı çıkarım kapısı."""

    def __init__(self, slots: int = 2) -> None:
        self.slots = max(1, int(slots))
        self._semaphore = threading.BoundedSemaphore(self.slots)
        self._local = threading.local()

    @property
    def depth(self) -> int:
        """Bu iş parçacığının mevcut iç içe giriş derinliği."""
        return getattr(self._local, _DEPTH_ATTR, 0)

    def __enter__(self) -> 'InferenceGate':
        depth = self.depth
        if depth == 0:
            # Yalnızca en dış giriş izin tüketir.
            self._semaphore.acquire()
        setattr(self._local, _DEPTH_ATTR, depth + 1)
        return self

    def __exit__(
        self,
        exc_type: type[BaseException] | None,
        exc: BaseException | None,
        traceback: TracebackType | None,
    ) -> bool:
        depth = self.depth
        if depth <= 0:  # pragma: no cover - yalnızca hatalı kullanımda
            raise RuntimeError('InferenceGate dengesiz çıkış: giriş yapılmamış.')
        depth -= 1
        setattr(self._local, _DEPTH_ATTR, depth)
        if depth == 0:
            self._semaphore.release()
        return False

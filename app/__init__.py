"""Uygulama fabrikası (composition root).

Katmanlar:
* Presentation  -> app/presentation  (HTTP uçları, güvenlik, hata eşlemesi)
* Business      -> app/business      (analiz akışı, modül raporu, bozunum)
* Data          -> app/infrastructure (görsel çözme, model keşfi)
* Core          -> app/core          (sözleşmeler, hatalar, izolasyon)
* Geriye dönük facade -> app/analysis

Buradaki tek iş, ayarları okuyup KONTEYNERİ HER UYGULAMA İÇİN AYRI kurmak ve
sunum katmanını bağlamak. Böylece farklı `MAX_UPLOAD_BYTES` / `INFERENCE_SLOTS`
ile oluşturulan Flask uygulamaları birbirinin ayarlarını sızdırmaz.

Model yeniden kullanımı etkilenmez: ağırlıklar uygulama konteynerinde değil,
`app.people` ve `app.face_age` içindeki modül düzeyi `lru_cache` önbelleklerinde
tutulur; her konteyner aynı önbellekli fonksiyonları çağırır.
"""

from __future__ import annotations

import logging

from flask import Flask

from app.analysis import InvalidImage, default_detectors, inspect_image  # noqa: F401
from app.config import Settings
from app.container import build_container
from app.presentation import register_api, register_error_handlers, register_web

__all__ = ['create_app', 'MAX_UPLOAD_BYTES', 'InvalidImage', 'inspect_image']

_DEFAULT_SETTINGS = Settings()
MAX_UPLOAD_BYTES = _DEFAULT_SETTINGS.max_bytes


def create_app(test_config: dict | None = None) -> Flask:
    app = Flask(__name__)  # NOSONAR: stateless API; Origin/Sec-Fetch-Site checked in presentation.py
    app.config.update(
        MAX_CONTENT_LENGTH=_DEFAULT_SETTINGS.max_content_length,
        MAX_UPLOAD_BYTES=_DEFAULT_SETTINGS.max_bytes,
    )
    if test_config:
        app.config.update(test_config)

    # JSON anahtar sırası korunur (sözleşme okunabilirliği).
    app.json.sort_keys = False

    settings = Settings.from_mapping(app.config)
    # Uygulama başına bağımsız konteyner: ayar sızıntısı yok.
    # (`app.analysis` facade'ı ise kendi varsayılan konteynerini kullanır.)
    app.extensions['container'] = build_container(settings, default_detectors(settings.model_dir))

    register_web(app)
    register_api(app)
    register_error_handlers(app)

    logging.getLogger(__name__).debug(
        'Uygulama hazır (max_bytes=%s, slots=%s, önizleme=%spx)',
        settings.max_bytes,
        settings.inference_slots,
        settings.preview_max_side,
    )
    return app

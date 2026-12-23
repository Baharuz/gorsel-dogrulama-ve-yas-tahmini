"""Hata -> HTTP eşlemesi (Presentation katmanı).

Core katmanı hataları burada durum kodlarına çevrilir. API yollarında her hata
`{"error": "..."}` biçiminde döner; beklenmeyen hatalar loglanır ve istemciye
iç ayrıntı sızdırılmaz.
"""

from __future__ import annotations

import logging

from flask import Flask, current_app, jsonify, request
from werkzeug.exceptions import HTTPException, RequestEntityTooLarge

from app.config import Settings
from app.core.errors import AnalysisError, ForbiddenRequest, InvalidImage, InvalidRequest

LOGGER = logging.getLogger(__name__)

GENERIC_MESSAGE = 'Beklenmeyen bir sunucu hatası oluştu.'


def _error(message: str, status: int):
    return jsonify(error=message), status


def _is_api_request() -> bool:
    return request.path.startswith('/api/')


def _settings() -> Settings:
    container = current_app.extensions.get('container')
    if container is not None:
        try:
            return container.resolve(Settings)
        except KeyError:  # pragma: no cover - konteyner eksik kurulmuş
            pass
    return Settings()


def register_error_handlers(app: Flask) -> None:
    """Uygulamaya hata işleyicilerini bağlar."""

    @app.errorhandler(InvalidImage)
    @app.errorhandler(InvalidRequest)
    def _bad_request(error: AnalysisError):
        return _error(str(error), 400)

    @app.errorhandler(ForbiddenRequest)
    def _forbidden(error: ForbiddenRequest):
        return _error(str(error), 403)

    @app.errorhandler(RequestEntityTooLarge)
    def _too_large(_error_instance):
        return _error(_settings().file_size_message, 413)

    @app.errorhandler(HTTPException)
    def _http_error(error: HTTPException):
        if _is_api_request():
            return _error(error.description or GENERIC_MESSAGE, error.code or 500)
        return error.get_response()

    @app.errorhandler(Exception)
    def _unexpected(error: Exception):
        if _is_api_request():
            LOGGER.exception('Beklenmeyen API hatası')
            return _error(GENERIC_MESSAGE, 500)
        # API dışı yollarda Flask'ın varsayılan davranışı korunur.
        raise error

"""JSON uçları (Presentation katmanı).

Görünümler HTTP'ye özgü işleri yapar: istek doğrulama, uç nokta adları ve
yanıt biçimi. İş kuralları `AnalysisService` içindedir.
"""

from __future__ import annotations

from flask import Flask, current_app, jsonify, request

from app.business.analysis_service import AnalysisService
from app.config import Settings
from app.core.errors import InvalidRequest
from app.infrastructure.model_repository import ModelRepository
from app.presentation.security import RequestGuard

UPLOAD_FIELD = 'image'


def _container():
    return current_app.extensions['container']


def health():
    """Servis sağlığı; model çıkarımı YAPMAZ."""
    container = _container()
    repository: ModelRepository = container.resolve(ModelRepository)
    return jsonify(
        status='ok',
        ai_engine=repository.engine(),
        models=repository.availability(),
    )


def analyze():
    """Multipart `image` alanını analiz eder."""
    container = _container()
    settings: Settings = container.resolve(Settings)
    upload = request.files.get(UPLOAD_FIELD)
    if upload is None or not upload.filename:
        raise InvalidRequest(settings.missing_upload_message)
    data = upload.read(settings.max_bytes + 1)
    service: AnalysisService = container.resolve(AnalysisService)
    return jsonify(service.analyze(data))


def _enforce_origin():
    """Yalnızca analiz ucunda ve gövde ayrıştırılmadan önce çalışır."""
    if request.endpoint != 'analyze':
        return None
    guard: RequestGuard = _container().resolve(RequestGuard)
    guard.enforce(request)
    return None


def register_api(app: Flask) -> None:
    """Uç noktaları sabit adlarla bağlar (`url_for('health')` korunur)."""
    app.add_url_rule('/api/health', 'health', health, methods=['GET'])
    app.add_url_rule('/api/analyze', 'analyze', analyze, methods=['POST'])
    app.before_request(_enforce_origin)

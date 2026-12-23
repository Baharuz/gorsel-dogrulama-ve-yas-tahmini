import logging

from flask import Flask, jsonify, render_template, request
from werkzeug.exceptions import HTTPException, RequestEntityTooLarge

from app.analysis import InvalidImage, inspect_image

_LOG = logging.getLogger(__name__)
MAX_UPLOAD_BYTES = 10 * 1024 * 1024


def _error(message, status):
    """Tüm API hataları aynı JSON biçimini kullanır: {"error": "..."}."""
    return jsonify(error=message), status


def create_app(test_config=None):
    app = Flask(__name__)
    app.config.update(MAX_CONTENT_LENGTH=11 * 1024 * 1024)
    if test_config:
        app.config.update(test_config)

    # HTTP katmanı yalnızca isteği alır ve analiz katmanını çağırır.
    @app.get('/')
    def index():
        return render_template('index.html')

    @app.get('/api/health')
    def health():
        from app.ai_forensics import DEFAULT_MODEL_DIR, DETECTRA_MODEL_FILENAME
        return jsonify(status='ok', ai_engine='detectra-v3' if
                       (DEFAULT_MODEL_DIR / DETECTRA_MODEL_FILENAME).exists() else 'legacy')

    @app.post('/api/analyze')
    def analyze():
        # The analysis endpoint is stateless, but cross-site browser requests
        # could still start expensive model inference on the local server.
        origin = request.headers.get('Origin')
        cross_origin = origin is not None and origin != request.host_url.rstrip('/')
        if cross_origin or request.headers.get('Sec-Fetch-Site') == 'cross-site':
            return jsonify(error='Başka bir siteden görsel analizi başlatılamaz.'), 403
        upload = request.files.get('image')
        if upload is None or not upload.filename:
            return _error('Lütfen bir görsel seçin.', 400)
        try:
            return jsonify(inspect_image(upload.read(MAX_UPLOAD_BYTES + 1)))
        except InvalidImage as exc:
            return _error(str(exc), 400)

    @app.errorhandler(RequestEntityTooLarge)
    def too_large(_error_):
        return _error('Dosya boyutu en fazla 10 MB olabilir.', 413)

    @app.errorhandler(HTTPException)
    def http_error(error):
        # /api altındaki 404/405 gibi hatalar da HTML yerine JSON döner.
        if request.path.startswith('/api/'):
            return _error(error.description or error.name, error.code)
        return error

    @app.errorhandler(Exception)
    def unexpected(error):
        _LOG.exception('Beklenmeyen sunucu hatası')
        if request.path.startswith('/api/'):
            return _error('Sunucuda beklenmeyen bir hata oluştu. Lütfen tekrar deneyin.', 500)
        return _error('Sunucuda beklenmeyen bir hata oluştu.', 500)

    return app

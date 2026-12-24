"""HTML görünümleri (Presentation katmanı)."""

from __future__ import annotations

from flask import Flask, render_template


def index():
    return render_template('index.html')


def register_web(app: Flask) -> None:
    app.add_url_rule('/', 'index', index, methods=['GET'])

"""Katmanlar arası taşınan hata tipleri (Core katmanı).

Presentation katmanı bu tipleri HTTP durum kodlarına çevirir; Business ve Data
katmanları yalnızca bu tipleri fırlatır, böylece HTTP ayrıntısı sızmaz.
"""

from __future__ import annotations


class AnalysisError(Exception):
    """Uygulama kaynaklı tüm beklenen hataların ortak atası."""


class InvalidImage(AnalysisError, ValueError):
    """Yüklenen görsel doğrulanamadı (boş, desteklenmeyen, bozuk, çok büyük)."""


class InvalidRequest(AnalysisError, ValueError):
    """İstek sözleşmesi geçersiz (ör. görsel alanı eksik)."""


class ForbiddenRequest(AnalysisError, PermissionError):
    """İstek kaynağı güvenlik politikasına uymuyor."""

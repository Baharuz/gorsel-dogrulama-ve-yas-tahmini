"""Bozunum (degradation) politikaları.

Bir modül çöktüğünde arayüzün beklediği alan iskeletini koruyan nötr sonuçlar
döneriz (Null Object). Böylece tek bir modül hatası tüm sonucu düşürmez ve
istemci tarafı eksik alanla karşılaşmaz. Kullanıcıya yalnızca güvenli metin
gider; istisna ayrıntısı Business katmanından sızmaz.
"""

from __future__ import annotations


class Fallbacks:
    """Modül bazlı nötr sonuç üreticileri (hepsi `message` ile biter)."""

    def metadata(self, message: str) -> tuple[dict, dict]:
        return {}, {
            'status': 'unavailable',
            'matches': [],
            'evidence': [message],
            'inspected_fields': 0,
            'message': message,
            'note': '',
        }

    def forgery(self, message: str) -> dict:
        return {
            'method': 'ORB',
            'status': 'error',
            'keypoints': 0,
            'candidate_matches': 0,
            'consistent_matches': 0,
            'regions': [],
            'visualization': None,
            'analysis_size': [],
            'message': message,
            'note': '',
        }

    def copy_move(self, message: str) -> dict:
        return {
            'status': 'error',
            'match_count': 0,
            'inlier_count': 0,
            'regions': [],
            'message': message,
            'note': '',
        }

    def akaze(self, message: str) -> dict:
        return self.copy_move(message)

    def ai_forensics(self, message: str) -> dict:
        return {
            'status': 'error',
            'method': 'AI sahtecilik analizi',
            'result': None,
            'evidence': [message],
            'limitations': '',
        }

    def people(self, width: int, height: int, message: str) -> dict:
        return {
            'status': 'unavailable',
            'count': None,
            'boxes': [],
            'visualization': None,
            'width': width,
            'height': height,
            'message': message,
            'note': '',
        }

    def faces(self, width: int, height: int, message: str) -> dict:
        return {
            'status': 'unavailable',
            'count': None,
            'faces': [],
            'width': width,
            'height': height,
            'message': message,
        }

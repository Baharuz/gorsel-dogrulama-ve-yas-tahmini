"""Selen'in kişi tespiti modülünü bellek içi web analizine uyarlar."""
import base64
import logging
from functools import lru_cache
from threading import Lock

import cv2
import numpy as np
from person_detector import PersonDetector

_LOG = logging.getLogger(__name__)
_LOCK = Lock()
NOTE = ('Kişiler görselde soldan sağa numaralandırılır. Kişi ve yüz sayıları '
        'farklı olabilir; yüzü görünmeyen kişiler yüz modelince tespit edilmeyebilir. '
        'Örtüşen, küçük veya kısmen görünen kişiler de atlanabilir. GIF için '
        'yalnızca ilk kare incelenir.')


@lru_cache(maxsize=1)
def get_detector():
    return PersonDetector()


def analyze_people(rgb_image):
    """Yönü düzeltilmiş PIL görselini analiz eder; model hatası diğer analizleri kesmez."""
    try:
        bgr = cv2.cvtColor(np.asarray(rgb_image), cv2.COLOR_RGB2BGR)
        # Model başlatma ve çıkarım aynı kilitle korunur; her istekte yüklenmez.
        with _LOCK:
            result = get_detector().analyze(bgr)
        ok, jpeg = cv2.imencode('.jpg', result.annotated_image, [cv2.IMWRITE_JPEG_QUALITY, 85])
        if not ok:
            raise RuntimeError('Sonuç görseli kodlanamadı.')
        return {
            'status': 'ok', 'count': result.count, 'boxes': result.boxes,
            'visualization': 'data:image/jpeg;base64,' + base64.b64encode(jpeg).decode(),
            'width': rgb_image.width, 'height': rgb_image.height,
            'message': '', 'note': NOTE,
        }
    except Exception:
        _LOG.exception('Kişi tespiti çalıştırılamadı')
        return {
            'status': 'unavailable', 'count': None, 'boxes': [], 'visualization': None,
            'width': rgb_image.width, 'height': rgb_image.height,
            'message': 'Kişi tespiti şu anda çalıştırılamıyor. Model kurulumu ve erişimini kontrol edin.',
            'note': NOTE,
        }

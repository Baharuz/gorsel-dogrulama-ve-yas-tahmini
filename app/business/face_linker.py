"""Yüz-kişi eşleştirme iş kuralı (Business katmanı).

Eski `app.analysis.match_faces_to_people` sözleşmesi korunur: her yüz kaydına
`person_id` ve `person_match_status` yazılır ve üç durum vardır:

* ``matched``   – yüz, tek bir kişi kutusuna güvenle atandı,
* ``ambiguous`` – birden çok kişi kutusu aday; çakışma çözülmedi,
* ``unmatched`` – uygun kişi kutusu yok.

Eşleştirme yalnızca geometriye dayanır (yeni model, skor modeli veya eşik
indirimi yoktur). Merkez-kutu testi tek başına yanlış güven üretiyordu:
9 yüz / 7 kişi gibi durumlarda aynı kişi birden fazla yüze "eşleşmiş"
görünüyor, gövdeye ya da kutunun dışına taşan yüzler de o kişiye
yazılabiliyordu. Bu yüzden üç temkinli kural eklendi:

1. **Baş bölgesi** – yüz merkezi kişi kutusunun alt %20'sine düşüyorsa o
   kutu aday değildir (gövde/ayak bölgesindeki bir yüz baş değildir).
2. **Kapsama oranı** – yüz kutusunun en az %60'ı kişi kutusunun içinde
   olmalıdır; kutu kenarını ortasından kesen yüz, o kişiye güvenle
   yazılmaz. Yüz kutusu kişi kutusundan büyük olamaz.
3. **Tek yüz kuralı** – bir kişi en fazla bir yüzü güvenle taşır. Aynı
   kişiye birden çok yüz aday olduğunda yalnızca belirgin biçimde daha iyi
   olan yüz ``matched`` kalır; diğerleri ``ambiguous`` olur (hangi yüzün o
   kişiye ait olduğu karara bağlanmaz). Fark belirgin değilse hiçbiri
   ``matched`` olmaz. Sıralama skora göre yapıldığı için yüzlerin giriş
   sırası sonucu değiştirmez.

Kişi sayısı yüz sayısına eşitlenmez; ``person_id`` değerleri
``people['boxes']`` sırasına göre 1'den başlar (eski davranış aynen).
"""

from __future__ import annotations

import math

#: Yüz merkezinin kişi kutusunda bulunabileceği en alt konum (baş bandı).
HEAD_BAND_RATIO = 0.8
#: Yüz kutusunun kişi kutusu içinde kalması gereken en küçük alan oranı.
MIN_CONTAINMENT_RATIO = 0.6
#: Kişi kutusunda aşağı inen yüzün güvenini düşüren katsayı (baş tepededir).
HEAD_POSITION_WEIGHT = 0.75
#: Aynı kişiye aday iki yüzden birinin "belirgin" sayılması için gereken fark.
MATCH_MARGIN = 0.15


def _parsed_box(box):
    """(x1, y1, x2, y2) üretir; geçersiz kutuda None döner."""
    try:
        x1, y1, x2, y2 = (float(value) for value in list(box)[:4])
    except (TypeError, ValueError):
        return None
    if not all(math.isfinite(value) for value in (x1, y1, x2, y2)):
        return None
    if x2 <= x1 or y2 <= y1:
        return None
    return x1, y1, x2, y2


def _parsed_face_box(bbox):
    """Yüz bbox'ı [x, y, w, h] biçimindedir; (x1, y1, x2, y2) üretir."""
    try:
        x, y, width, height = (float(value) for value in list(bbox)[:4])
    except (TypeError, ValueError):
        return None
    if not all(math.isfinite(value) for value in (x, y, width, height)):
        return None
    return _parsed_box((x, y, x + width, y + height))


def _containment_ratio(face_box, person_box) -> float:
    """Yüz kutusu alanının kişi kutusu içinde kalan oranı (0..1)."""
    fx1, fy1, fx2, fy2 = face_box
    px1, py1, px2, py2 = person_box
    overlap_w = min(fx2, px2) - max(fx1, px1)
    overlap_h = min(fy2, py2) - max(fy1, py1)
    if overlap_w <= 0 or overlap_h <= 0:
        return 0.0
    area = (fx2 - fx1) * (fy2 - fy1)
    if area <= 0:
        return 0.0
    return max(0.0, min(1.0, (overlap_w * overlap_h) / area))


def _plausibility(face_box, person_box):
    """Yüz bu kişi kutusunun başı olabilir mi? Uygun değilse None."""
    fx1, fy1, fx2, fy2 = face_box
    px1, py1, px2, py2 = person_box

    center_x = (fx1 + fx2) / 2
    center_y = (fy1 + fy2) / 2
    if not (px1 <= center_x <= px2 and py1 <= center_y <= py2):
        return None

    face_w, face_h = fx2 - fx1, fy2 - fy1
    person_w, person_h = px2 - px1, py2 - py1
    # Yüz, kişi kutusundan büyük olamaz (ölçek uyuşmazlığı).
    if face_w > person_w or face_h > person_h:
        return None

    ratio = _containment_ratio(face_box, person_box)
    if ratio < MIN_CONTAINMENT_RATIO:
        return None

    relative_y = (center_y - py1) / person_h
    if relative_y > HEAD_BAND_RATIO:
        return None

    # Baş, kişi kutusunun tepesindedir: kapsama tam olsa bile kutu içinde
    # aşağı indikçe "bu kişinin başı olma" olasılığı düşer.
    return ratio * (1.0 - HEAD_POSITION_WEIGHT * relative_y)


class FacePersonLinker:
    """Yüzleri kişi tespit kutularıyla eşleştirir (port: `FaceLinker`)."""

    def link(self, people: dict, faces: dict) -> dict:
        person_boxes = (people or {}).get('boxes') or []
        candidates = []
        for person_id, box in enumerate(person_boxes, start=1):
            parsed = _parsed_box(box)
            if parsed is not None:
                candidates.append((person_id, parsed))

        claims: dict[int, list[tuple[float, dict]]] = {}

        for face in (faces or {}).get('faces') or []:
            face['person_id'] = None
            face['person_match_status'] = 'unmatched'

            face_box = _parsed_face_box(face.get('bbox'))
            if face_box is None:
                continue

            plausible = []
            for person_id, person_box in candidates:
                score = _plausibility(face_box, person_box)
                if score is not None:
                    plausible.append((score, person_id))

            if len(plausible) > 1:
                face['person_match_status'] = 'ambiguous'
            elif len(plausible) == 1:
                # Atama burada kesinleşmez: aynı kişi kutusuna ikinci bir yüz
                # düşebilir. Tek yüz kuralı _assign_unique içinde uygulanır.
                score, person_id = plausible[0]
                claims.setdefault(person_id, []).append((score, face))

        self._assign_unique(claims)
        self._enforce_unique(faces)
        return faces

    @staticmethod
    def _assign_unique(claims) -> None:
        """Her kişiye en fazla bir ``matched`` yüz atar.

        Kazanan yalnızca skorla belirlenir (giriş sırasına bakılmaz). Aynı
        kişiye yarışan yüzlerden en iyisi ikinciden en az :data:`MATCH_MARGIN`
        daha iyiyse ``matched`` olur; aksi hâlde hiçbiri o kişiye atanmaz ve
        hepsi ``ambiguous`` kalır. Böylece "hangi yüz bu kişinin?" sorusu
        ayırt edilemediğinde karara bağlanmaz.
        """
        for person_id, claimants in claims.items():
            claimants.sort(key=lambda item: item[0], reverse=True)
            if len(claimants) == 1:
                winner = claimants[0]
            elif claimants[0][0] - claimants[1][0] >= MATCH_MARGIN:
                winner = claimants[0]
            else:
                winner = None

            for _score, face in claimants:
                if winner is not None and face is winner[1]:
                    face['person_id'] = person_id
                    face['person_match_status'] = 'matched'
                else:
                    face['person_id'] = None
                    face['person_match_status'] = 'ambiguous'

    @staticmethod
    def _enforce_unique(faces) -> None:
        """Emniyet kemeri: bir kişi id'si yalnızca bir ``matched`` yüzde kalır.

        ``_assign_unique`` bunu zaten garanti eder; bu kontrol ileride yapılan
        değişikliklerde sözleşmenin sessizce bozulmasını engeller.
        """
        seen: set[int] = set()
        for face in (faces or {}).get('faces') or []:
            if face.get('person_match_status') != 'matched':
                continue
            person_id = face.get('person_id')
            if person_id is None:
                face['person_match_status'] = 'unmatched'
            elif person_id in seen:
                face['person_id'] = None
                face['person_match_status'] = 'ambiguous'
            else:
                seen.add(person_id)

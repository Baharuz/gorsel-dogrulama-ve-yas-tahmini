"""Yüz-kişi eşleştirme iş kuralı (Business katmanı).

Eski `app.analysis.match_faces_to_people` davranışı birebir korunur: yüz
merkezinin hangi kişi kutusuna düştüğü hesaplanır ve sonuç yüz kaydına yazılır.
"""

from __future__ import annotations


class FacePersonLinker:
    """Yüzleri kişi tespit kutularıyla eşleştirir (port: `FaceLinker`)."""

    def link(self, people: dict, faces: dict) -> dict:
        person_boxes = people.get('boxes', []) or []

        for face in faces.get('faces', []) or []:
            x, y, w, h = face['bbox']

            # Yüz kutusunun merkezi
            center_x = x + w / 2
            center_y = y + h / 2

            matched_people = []

            for person_id, box in enumerate(person_boxes, start=1):
                x1, y1, x2, y2 = box[:4]

                if x1 <= center_x <= x2 and y1 <= center_y <= y2:
                    matched_people.append(person_id)

            if len(matched_people) == 1:
                face['person_id'] = matched_people[0]
                face['person_match_status'] = 'matched'

            elif len(matched_people) > 1:
                face['person_id'] = None
                face['person_match_status'] = 'ambiguous'

            else:
                face['person_id'] = None
                face['person_match_status'] = 'unmatched'

        return faces

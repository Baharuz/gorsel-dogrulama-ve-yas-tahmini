"""Modül durum raporu (Business katmanı).

Arayüzde gösterilen "hangi analiz çalıştı?" listesini üretir. Her modülün bir
kimliği (`id`) vardır; frontend bu kimlikle eşleştirme yapar. Modül sırası
sözleşmedir: 0 = özellik tabanlı, 1 = yapay zekâ.
"""

from __future__ import annotations

from dataclasses import dataclass

READY = 'ready'
UNAVAILABLE = 'unavailable'

#: Modül kimlikleri (frontend sözleşmesi).
FORGERY = 'forgery'
AI_FORGERY = 'ai_forgery'
AKAZE = 'akaze'
COPY_MOVE = 'copy_move'
METADATA = 'metadata'
PEOPLE = 'people'
FACES = 'faces'


@dataclass(frozen=True)
class ModuleReport:
    id: str
    name: str
    status: str
    message: str = ''

    def as_dict(self) -> dict:
        return {
            'id': self.id,
            'name': self.name,
            'status': self.status,
            'message': self.message,
        }


def _status_for(payload: dict, ok_states: tuple[str, ...]) -> str:
    return READY if payload.get('status') in ok_states else UNAVAILABLE


def _evidence_text(value: object) -> str:
    """Kanıt alanı liste/dict/str olabilir; güvenli biçimde metne çevirir."""
    if isinstance(value, str):
        return value
    if isinstance(value, (list, tuple)):
        return ' '.join(_evidence_text(item) for item in value if item is not None)
    if isinstance(value, dict):
        return ' '.join(
            f'{key}: {_evidence_text(item)}' for key, item in value.items()
        )
    if value is None:
        return ''
    return str(value)


class ModuleReportBuilder:
    """Analiz sonuçlarından modül raporu üretir (sunumdan bağımsız)."""

    def build(
        self,
        *,
        forgery: dict,
        copy_move: dict,
        akaze: dict,
        ai_forensics: dict,
        ai_metadata: dict,
        people: dict,
        faces: dict,
    ) -> list[dict]:
        reports = [
            ModuleReport(
                id=FORGERY,
                name='Özellik tabanlı sahtecilik analizi',
                status=READY if forgery.get('status') != 'error' else UNAVAILABLE,
                message='' if forgery.get('status') != 'error' else forgery.get('message', ''),
            ),
            ModuleReport(
                id=AI_FORGERY,
                name='Yapay zekâ ile sahtecilik analizi (iki algoritma)',
                status=_status_for(ai_forensics, ('ok',)),
                message=_evidence_text(ai_forensics.get('evidence')),
            ),
            ModuleReport(
                id=AKAZE,
                name='AKAZE kopya-bölge analizi',
                status=READY if akaze.get('status') != 'error' else UNAVAILABLE,
                message='' if akaze.get('status') != 'error' else akaze.get('message', ''),
            ),
            ModuleReport(
                id=COPY_MOVE,
                name='ORB kopya-bölge analizi',
                status=READY if copy_move.get('status') != 'error' else UNAVAILABLE,
                message='' if copy_move.get('status') != 'error' else copy_move.get('message', ''),
            ),
            ModuleReport(
                id=METADATA,
                name='Metadata incelemesi',
                status=(
                    UNAVAILABLE
                    if ai_metadata.get('status') in ('unavailable', 'error')
                    else READY
                ),
                message=_evidence_text(ai_metadata.get('evidence')),
            ),
            ModuleReport(
                id=PEOPLE,
                name='Kişi sayımı',
                status=_status_for(people, ('ok',)),
                message=people.get('message', ''),
            ),
            ModuleReport(
                id=FACES,
                name='Yaş tahmini',
                status=_status_for(faces, ('ok',)),
                message=faces.get('message', ''),
            ),
        ]
        return [report.as_dict() for report in reports]

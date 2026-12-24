"""Metadata ipuçları; görüntü içeriği veya kaynak imzası doğrulanmaz."""
import re
import unicodedata
import warnings
from xml.etree import ElementTree

from PIL import ExifTags, IptcImagePlugin

MAX_FIELD_LENGTH = 2000
MAX_RAW_LENGTH = 256 * 1024
MAX_BINARY_FIELD = 4096
MAX_EVIDENCE_EXCERPT = 160

# Üretim aracı imzaları. Belirsiz adlar (flux, firefly, imagen) yalnız üretim
# bağlamında eşleşir: sürüm/üretici eki veya kısa "araç adı" alanı gerekir.
MARKERS = {
    'stable diffusion': r'\bstable[ _-]?diffusion\b',
    'midjourney': r'\bmidjourney\b',
    'dall-e': r'\bdall[ ·-]?e\b',
    'comfyui': r'\bcomfyui\b',
    'automatic1111': r'\bautomatic1111\b',
    'chatgpt': r'\bchatgpt\b',
    'openai': r'\bopenai\b',
    'adobe firefly': r'\badobe[ _-]?firefly\b',
    'ideogram': r'\bideogram\b',
    'flux': r'\bflux(?:[ ._-]?(?:1(?:\.1)?|dev|schnell|pro|kontext|krea))\b'
            r'|\bblack[ _-]?forest[ _-]?labs\b',
    'fooocus': r'\bfooocus\b',
    'invokeai': r'\binvoke[ _-]?ai\b',
    'novelai': r'\bnovel[ _-]?ai\b',
    'leonardo ai': r'\bleonardo[ ._-]?ai\b',
    'recraft': r'\brecraft\b',
    'bing image creator': r'\bbing[ _-]?image[ _-]?creator\b',
    'imagen': r'\bimagen[ ._-]?(?:[234](?:\.\d)?)\b|\bgoogle[ _-]?imagen\b',
}

# Yalnız kısa araç adı alanlarında (Software gibi) kabul edilen yalın adlar.
SHORT_NAME_MARKERS = {
    'adobe firefly': r'\bfirefly\b',
    'flux': r'\bflux\b',
    'imagen': r'\bimagen\b',
}

SOFTWARE_FIELDS = frozenset({
    'software', 'artist', 'usercomment', 'xpcomment', 'comment', 'xmp',
    'parameters', 'prompt', 'workflow', 'generation_data', 'creatortool',
    'creator_tool', 'source', 'credit',
})

GENERATION_FIELDS = frozenset({'parameters', 'prompt', 'workflow', 'generation_data'})

GENERATION_PARAMETERS = re.compile(
    r'\bSteps:\s*\d+\s*,\s*Sampler:|\bCFG scale:\s*\d|"(?:class_type|KSampler|CheckpointLoaderSimple)"\s*:'
)

# XMP DigitalSourceType: yalnız XMP alanındaki gerçek DigitalSourceType
# özniteliği/değeri kanıttır. Düz açıklama metninde geçen kaynak türü adı
# kanıt sayılmaz. composite ve trained ayrı işaretlerdir.
DIGITAL_SOURCE_TYPE_COMPOSITE = re.compile(
    r'digitalsourcetype(?:\s*[/:=]\s*|\s+)"?[^"\s]*?compositewith(?:trained)?algorithmicmedia',
    re.IGNORECASE,
)
DIGITAL_SOURCE_TYPE_TRAINED = re.compile(
    r'digitalsourcetype(?:\s*[/:=]\s*|\s+)"?[^"\s]*?trainedalgorithmicmedia',
    re.IGNORECASE,
)

# Teknik (JFIF/kapsayıcı) alanlar: açıklayıcı alanlardan ayrılır, metin olarak
# taranmaz ve descriptive_fields sayımına girmez.
TECHNICAL_FIELDS = frozenset({
    'jfif', 'jfif_version', 'jfif_unit', 'jfif_density', 'dpi', 'aspect',
    'aspect_ratio', 'gamma', 'interlace', 'duration', 'loop', 'background',
    'version', 'extension', 'progressive', 'progression', 'adobe',
    'adobe_transform', 'compression', 'bitdepth', 'colorspace',
    'planar_configuration', 'compression_method', 'offset_x', 'offset_y',
    'interlace_type', 'filter', 'delay', 'sequence', 'photoshop',
})

TECHNICAL_EXIF_TAGS = frozenset({
    'ExifVersion', 'FlashpixVersion', 'ColorSpace', 'ComponentsConfiguration',
    'CompressedBitsPerPixel', 'PixelXDimension', 'PixelYDimension',
    'XResolution', 'YResolution', 'ResolutionUnit', 'Orientation',
    'YCbCrPositioning', 'ExposureTime', 'FNumber', 'ISOSpeedRatings',
    'PhotographicSensitivity', 'ExposureProgram', 'MeteringMode', 'Flash',
    'FocalLength', 'ExposureBiasValue', 'MaxApertureValue', 'SubjectDistance',
    'DigitalZoomRatio', 'FocalLengthIn35mmFilm', 'SceneCaptureType',
    'WhiteBalance', 'ExposureMode', 'LensSpecification', 'HostComputer',
    'BodySerialNumber', 'CameraOwnerName', 'ImageUniqueID', 'SubjectArea',
    'BitsPerSample', 'SamplesPerPixel',
})

# Çekim bilgisi alanları: açıklayıcı SAYILIR (metin içermese bile tarih gibi),
# ama marka/model/tarih/seri no metni AI aracı kanıtı olarak TARANMAZ.
CAPTURE_FIELDS = frozenset({
    'EXIF Make', 'EXIF Model', 'EXIF DateTime', 'EXIF DateTimeOriginal',
    'EXIF DateTimeDigitized', 'EXIF LensModel', 'EXIF LensMake',
    'EXIF HostComputer', 'EXIF BodySerialNumber', 'EXIF CameraOwnerName',
    'EXIF ImageUniqueID',
})

XP_TAGS = frozenset({'XPTitle', 'XPComment', 'XPAuthor', 'XPKeywords', 'XPSubject'})

IPTC_NAMES = {
    (2, 5): 'ObjectName',
    (2, 10): 'Urgency',
    (2, 15): 'Category',
    (2, 20): 'SupplementalCategories',
    (2, 25): 'Keywords',
    (2, 26): 'ContentLocationCode',
    (2, 27): 'ContentLocationName',
    (2, 40): 'SpecialInstructions',
    (2, 55): 'DateCreated',
    (2, 60): 'TimeCreated',
    (2, 62): 'DigitalCreationDate',
    (2, 63): 'DigitalCreationTime',
    (2, 65): 'OriginatingProgram',
    (2, 70): 'ProgramVersion',
    (2, 80): 'Byline',
    (2, 85): 'BylineTitle',
    (2, 90): 'City',
    (2, 92): 'SubLocation',
    (2, 95): 'ProvinceState',
    (2, 100): 'CountryCode',
    (2, 101): 'Country',
    (2, 103): 'TransmissionReference',
    (2, 105): 'Headline',
    (2, 110): 'Credit',
    (2, 115): 'Source',
    (2, 116): 'Copyright',
    (2, 118): 'Contact',
    (2, 120): 'Caption',
    (2, 122): 'Writer',
    (2, 130): 'ImageType',
    (2, 131): 'ImageOrientation',
    (2, 135): 'LanguageIdentifier',
}

# Teknik/ikili IIM kayıtları: 1:0 Model Version, 1:90 Coded Character Set,
# 2:0 Record Version, 2:125 Rasterized Caption (ikili).
IPTC_TECHNICAL_DATASETS = frozenset({(1, 0), (1, 90), (2, 0), (2, 125)})

XMP_FIELDS = frozenset({'xmp', 'xml:com.adobe.xmp'})

_ASCII_PREFIX = b'ASCII\x00\x00\x00'
_UNICODE_PREFIX = b'UNICODE\x00'
_JIS_PREFIX = b'JIS\x00\x00\x00\x00\x00'
_ZERO_PREFIX = b'\x00' * 8
_BOM_PREFIXES = (b'\xff\xfe', b'\xfe\xff')

_LETTERS = re.compile(r'[^\W\d_]{2,}', re.UNICODE)

NOTE = (
    'Metadata değiştirilebilir veya silinebilir. Bulunan araç adı yalnızca bir '
    'ipucudur; görselin AI üretimi olduğunu kanıtlamaz. Etiket bulunmaması da '
    'gerçeklik kanıtı değildir. C2PA imza doğrulaması yapılmaz.'
)


def _decode_utf16(raw):
    """BOM'suz UTF-16 baytlarında bayt düzenini kestirerek çözer."""
    payload = bytes(raw)
    if payload[:2] in _BOM_PREFIXES:
        return payload.decode('utf-16', errors='replace')
    if len(payload) % 2:
        payload = payload[:-1]
    if not payload:
        return ''
    even_nulls = payload[0::2].count(0)
    odd_nulls = payload[1::2].count(0)
    if even_nulls != odd_nulls:
        codec = 'utf-16-be' if even_nulls > odd_nulls else 'utf-16-le'
        return payload.decode(codec, errors='replace')
    # Sıfır dağılımı eşitse iki düzeni deneyip daha temiz metni seç.
    candidates = (
        payload.decode('utf-16-le', errors='replace'),
        payload.decode('utf-16-be', errors='replace'),
    )
    return min(candidates, key=_badness)


def text_value(value):
    if isinstance(value, (bytes, bytearray)):
        raw = bytes(value)
        try:
            if raw.startswith(b'\xef\xbb\xbf'):
                text = raw.decode('utf-8', errors='replace')
            elif raw.startswith(_ASCII_PREFIX):
                text = raw[len(_ASCII_PREFIX):].decode('utf-8', errors='replace')
            elif raw.startswith(_UNICODE_PREFIX):
                text = _decode_utf16(raw[len(_UNICODE_PREFIX):])
            elif raw.startswith(_JIS_PREFIX):
                text = raw[len(_JIS_PREFIX):].decode('shift_jis', errors='replace')
            elif raw.startswith(_ZERO_PREFIX):
                text = raw[len(_ZERO_PREFIX):].decode('utf-8', errors='replace')
            elif raw[:2] in _BOM_PREFIXES:
                text = _decode_utf16(raw)
            else:
                text = raw.decode('utf-8', errors='replace')
                if '\x00' in text and len(raw) % 2 == 0 and len(raw) >= 4:
                    even_nulls = raw[0::2].count(0)
                    odd_nulls = raw[1::2].count(0)
                    if max(even_nulls, odd_nulls) >= len(raw) // 4:
                        text = _decode_utf16(raw)
        except Exception:
            text = raw.decode('utf-8', errors='replace')
        return text.replace('\x00', '').strip()
    return str(value)


def _bounded(text, limit=MAX_RAW_LENGTH):
    text = str(text)
    return text if len(text) <= limit else text[:limit]


def _looks_binary(raw):
    sample = raw[:512]
    if not sample:
        return False
    printable = sum(1 for byte in sample if 32 <= byte < 127 or byte in (9, 10, 13))
    return printable / len(sample) < 0.5


def _badness(text):
    return sum(1 for char in text if char == '\ufffd' or unicodedata.category(char) == 'Cc')


def _decode_user_comment(raw):
    """UserComment: ASCII/UNICODE/JIS önekleri, BOM'lu ve BOM'suz Unicode.

    Bozuk kodlama bilinçli olarak istisna üretir; çağıran alanı atlar ama
    diğer alanları korur (kısmi okuma).
    """
    if raw.startswith(_UNICODE_PREFIX):
        payload = raw[len(_UNICODE_PREFIX):]
        if payload[:2] in _BOM_PREFIXES:
            text = payload.decode('utf-16', errors='strict')
        else:
            text = _decode_utf16(payload)
    elif raw.startswith(_ASCII_PREFIX):
        text = raw[len(_ASCII_PREFIX):].decode('utf-8', errors='strict')
    elif raw.startswith(_JIS_PREFIX):
        text = raw[len(_JIS_PREFIX):].decode('shift_jis', errors='replace')
    elif raw.startswith(_ZERO_PREFIX):
        text = raw[len(_ZERO_PREFIX):].decode('utf-8', errors='strict')
    else:
        text = raw.decode('utf-8', errors='strict')
    return text.replace('\x00', '').strip()


def _exif_value(name, value):
    if isinstance(value, (bytes, bytearray)):
        raw = bytes(value)
        if str(name) == 'UserComment':
            return _decode_user_comment(raw)
        if str(name) in XP_TAGS and raw[:2] not in _BOM_PREFIXES:
            return _decode_utf16(raw).replace('\x00', '').strip()
        return text_value(raw)
    return text_value(value)


def _exif_fields(image):
    """EXIF alanları; bozuk tek etiket diğerlerini düşürmez."""
    fields = {}
    failures = 0
    try:
        exif = image.getexif()
    except Exception:
        return {}, 1
    try:
        items = list(exif.items())
    except Exception:
        items = []
        failures += 1
    for key, value in items:
        if key in (34665, 34853):  # IFD/GPS işaretçileri: ikili veri dökülmez.
            continue
        name = ExifTags.TAGS.get(key, key)
        try:
            fields[f'EXIF {name}'] = _bounded(_exif_value(name, value))
        except Exception:
            failures += 1
    try:
        sub_ifd = exif.get_ifd(34665) if 34665 in exif else {}
    except Exception:
        sub_ifd = {}
        failures += 1
    for key, value in (sub_ifd or {}).items():
        name = ExifTags.TAGS.get(key, key)
        try:
            fields[f'EXIF {name}'] = _bounded(_exif_value(name, value))
        except Exception:
            failures += 1
    return fields, failures


_IPTC_ESCAPE = re.compile(rb'^\x1b(?:%G|\([A-Za-z]|-[A-Za-z0-9])')


def _iptc_text(value):
    """IPTC-IIM metni; kodlama kaçış dizilerini ve kontrol baytlarını ayıklar."""
    if isinstance(value, (list, tuple)):
        parts = [_iptc_text(item) for item in value]
        return ', '.join(part for part in parts if part)
    if isinstance(value, (bytes, bytearray)):
        raw = bytes(value)
        while True:
            stripped = _IPTC_ESCAPE.sub(b'', raw, count=1)
            if stripped == raw:
                break
            raw = stripped
        text = raw.decode('utf-8', errors='replace')
    else:
        text = str(value)
    text = ''.join(char for char in text if char >= ' ' or char in '\t\n\r')
    return text.replace('\x00', '').strip()


def _iptc_fields(image):
    """JPEG APP13/Photoshop IPTC-IIM metin alanları."""
    try:
        info = IptcImagePlugin.getiptcinfo(image)
    except Exception:
        return {}, 1
    if not info:
        return {}, 0
    fields = {}
    failures = 0
    for key, value in info.items():
        record, dataset = key if isinstance(key, tuple) and len(key) == 2 else (0, 0)
        if (record, dataset) in IPTC_TECHNICAL_DATASETS:
            # 1:90 Coded Character Set gibi teknik/ikili kayıtlar metin alanı olmaz.
            continue
        try:
            name = IPTC_NAMES.get((record, dataset), f'{record}:{dataset}')
            text = _iptc_text(value)
            if text:
                fields[f'IPTC {name}'] = _bounded(text)
        except Exception:
            failures += 1
    return fields, failures


def _flatten_xmp(node, parts):
    if isinstance(node, dict):
        for key, value in node.items():
            if isinstance(value, (dict, list)):
                _flatten_xmp(value, parts)
            else:
                parts.append(f'{key}={value}')
    elif isinstance(node, (list, tuple)):
        for item in node:
            _flatten_xmp(item, parts)
    elif node is not None:
        parts.append(str(node))


def _xmp_text(packet):
    if isinstance(packet, dict):
        parts = []
        _flatten_xmp(packet, parts)
        return _bounded(' | '.join(dict.fromkeys(parts)))
    text = packet if isinstance(packet, str) else text_value(packet)
    text = _bounded(text.strip())
    if not text:
        return ''
    try:
        root = ElementTree.fromstring(text)
    except Exception:
        return text
    parts = []
    for element in root.iter():
        for name, value in element.attrib.items():
            parts.append(f'{str(name).split("}")[-1]}={value}')
        if isinstance(element.tag, str) and element.text and element.text.strip():
            parts.append(f'{element.tag.split("}")[-1]}={element.text.strip()}')
        if len(parts) >= 200:
            break
    summary = ' | '.join(dict.fromkeys(part for part in parts if part))
    return _bounded(summary or text)


XMP_APP1_PREFIXES = (
    b'http://ns.adobe.com/xap/1.0/\x00',
    b'http://ns.adobe.com/xmp/extension/\x00',
)


def _raw_xmp_blocks(image):
    """JPEG APP1 XMP bloklarını ham okur (Pillow'ın tanımadığı önekler için).

    Yalnız dosya konumu erişilebilirse çalışır; okuma ve konum sınırlıdır.
    """
    fp = getattr(image, 'fp', None)
    if fp is None or not hasattr(fp, 'read'):
        return []
    if str(getattr(image, 'format', '') or '').upper() not in ('JPEG', 'MPO'):
        return []
    try:
        if not fp.seekable():
            return []
        position = fp.tell()
    except Exception:
        return []
    try:
        fp.seek(0)
        data = fp.read(MAX_RAW_LENGTH)
    except Exception:
        return []
    finally:
        try:
            fp.seek(position)
        except Exception:
            pass
    if not isinstance(data, (bytes, bytearray)) or data[:2] != b'\xff\xd8':
        return []
    blocks = []
    offset = 2
    while offset + 4 <= len(data) and len(blocks) < 8 and data[offset] == 0xFF:
        marker = data[offset + 1]
        if marker == 0xDA:  # görüntü verisi başlıyor
            break
        if marker in (0xD8, 0x01) or 0xD0 <= marker <= 0xD7:
            offset += 2
            continue
        size = int.from_bytes(data[offset + 2:offset + 4], 'big')
        if size < 2 or offset + 2 + size > len(data):
            break
        payload = bytes(data[offset + 4:offset + 2 + size])
        if marker == 0xE1 and not payload.startswith(b'Exif\x00\x00'):
            for prefix in XMP_APP1_PREFIXES:
                if payload.startswith(prefix):
                    blocks.append(payload[len(prefix):])
                    break
            else:
                if b'<x:xmpmeta' in payload[:128] or b'trainedalgorithmicmedia' in payload.lower():
                    blocks.append(payload)
        offset += 2 + size
    return blocks


def _xmp_field(image, fields):
    """Pillow birinci elden XMP vermediyse özet alan ekler."""
    if any(name.lower() in ('xmp', 'xml:com.adobe.xmp') for name in fields):
        return None, 0
    try:
        with warnings.catch_warnings():
            warnings.simplefilter('ignore')  # defusedxml yoksa Pillow uyarı basar
            packet = image.getxmp()
    except Exception:
        packet = None
    candidates = [packet] if packet else []
    try:
        candidates.extend(_raw_xmp_blocks(image))
    except Exception:
        pass
    failures = 0
    for candidate in candidates:
        try:
            text = _xmp_text(candidate)
        except Exception:
            failures += 1
            continue
        if text:
            return text, failures
    return None, failures


def is_descriptive_field(name, value):
    """Teknik (JFIF/kapsayıcı) alanları açıklayıcı metin alanlarından ayırır."""
    text = str(value or '').strip()
    if not text:
        return False
    lowered = str(name).strip().lower()
    if name in CAPTURE_FIELDS:
        return True
    if lowered in TECHNICAL_FIELDS:
        return False
    if lowered.startswith('exif '):
        tag = str(name)[5:].strip()
        if tag in TECHNICAL_EXIF_TAGS:
            return False
    if lowered.startswith('iptc ') or lowered == 'xmp':
        return True
    return bool(_LETTERS.search(text))


def _short_name_field(field):
    lowered = str(field).strip().lower()
    if lowered.startswith('exif '):
        lowered = lowered[5:].strip()
    if lowered.startswith('iptc '):
        return False
    return lowered in SOFTWARE_FIELDS or lowered.replace(' ', '_') in SOFTWARE_FIELDS


def _add_evidence(evidence, marker, field, value, match):
    start, end = match.span()
    evidence.append({
        'marker': marker,
        'field': field,
        'excerpt': value[max(0, start - 60):end + 100][:MAX_EVIDENCE_EXCERPT * 3],
    })


def _scan_field(field, value, evidence):
    if field in CAPTURE_FIELDS:
        return
    short_name_field = _short_name_field(field)
    for marker, pattern in MARKERS.items():
        match = re.search(pattern, value, re.IGNORECASE)
        if match:
            _add_evidence(evidence, marker, field, value, match)
        elif short_name_field and marker in SHORT_NAME_MARKERS and len(value) <= 120:
            match = re.search(SHORT_NAME_MARKERS[marker], value, re.IGNORECASE)
            if match:
                _add_evidence(evidence, marker, field, value, match)
    if str(field).strip().lower() in GENERATION_FIELDS:
        match = GENERATION_PARAMETERS.search(value)
        if match:
            _add_evidence(evidence, 'generation parameters', field, value, match)
    if field.lower() not in XMP_FIELDS:
        return
    # Yalnız XMP DigitalSourceType bağlamı kanıttır; composite ve trained ayrı.
    match = DIGITAL_SOURCE_TYPE_COMPOSITE.search(value)
    if match:
        _add_evidence(evidence, 'iptc compositeWithTrainedAlgorithmicMedia', field, value, match)
        return
    match = DIGITAL_SOURCE_TYPE_TRAINED.search(value)
    if match:
        _add_evidence(evidence, 'iptc trainedAlgorithmicMedia', field, value, match)


def _error_result():
    return {}, {
        'status': 'error',
        'matches': [],
        'evidence': [],
        'inspected_fields': 0,
        'descriptive_fields': 0,
        'partial': False,
        'note': NOTE,
    }


def inspect_metadata(image):
    try:
        return _inspect(image)
    except Exception:
        return _error_result()


def _inspect(image):
    fields = {}
    failures = 0
    try:
        info_items = list(getattr(image, 'info', {}).items())
    except Exception:
        info_items = []
        failures += 1
    for key, value in info_items:
        name = str(key)
        if name in ('exif', 'icc_profile', 'transparency'):
            continue
        if isinstance(value, (bytes, bytearray)):
            raw = bytes(value)
            if len(raw) > MAX_BINARY_FIELD and _looks_binary(raw):
                continue
        elif not isinstance(value, (str, int, float)):
            continue
        try:
            fields[name] = _bounded(text_value(value))
        except Exception:
            failures += 1

    exif_fields, exif_failures = _exif_fields(image)
    fields.update(exif_fields)
    failures += exif_failures

    iptc_fields, iptc_failures = _iptc_fields(image)
    fields.update(iptc_fields)
    failures += iptc_failures

    xmp_field, xmp_failures = _xmp_field(image, fields)
    failures += xmp_failures
    if xmp_field:
        fields['XMP'] = xmp_field

    descriptive = [name for name, value in fields.items() if is_descriptive_field(name, value)]
    evidence = []
    for name in descriptive:
        try:
            _scan_field(name, fields[name], evidence)
        except Exception:
            failures += 1

    if not fields and failures:
        return _error_result()

    evidence = [item for item in evidence if item.get('marker')]
    return {key: value[:MAX_FIELD_LENGTH] for key, value in fields.items()}, {
        'status': 'indicator_found' if evidence else 'no_indicator_found',
        'matches': list(dict.fromkeys(item['marker'] for item in evidence)),
        'evidence': evidence,
        'inspected_fields': len(fields),
        'descriptive_fields': len(descriptive),
        'partial': bool(failures),
        'note': NOTE,
    }

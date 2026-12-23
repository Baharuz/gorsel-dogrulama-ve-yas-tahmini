"""Metadata ipuçları; görüntü içeriği veya kaynak imzası doğrulanmaz."""
import re
from PIL import ExifTags

MARKERS = {
    'stable diffusion': r'\bstable[ _-]?diffusion\b',
    'midjourney': r'\bmidjourney\b',
    'dall-e': r'\bdall[ ·-]?e\b',
    'comfyui': r'\bcomfyui\b',
    'automatic1111': r'\bautomatic1111\b',
    'chatgpt': r'\bchatgpt\b',
    'openai': r'\bopenai\b',
    'adobe firefly': r'\b(?:adobe[ _-]?)?firefly\b',
    'ideogram': r'\bideogram\b',
    'flux': r'\bflux(?:[ ._-]?(?:1|dev|schnell))?\b',
    'fooocus': r'\bfooocus\b',
    'invokeai': r'\binvoke[ _-]?ai\b',
    'novelai': r'\bnovel[ _-]?ai\b',
    'leonardo ai': r'\bleonardo[ ._-]?ai\b',
    'recraft': r'\brecraft\b',
    'bing image creator': r'\bbing[ _-]?image[ _-]?creator\b',
    'imagen': r'\bimagen(?:[ _-]?[234])?\b',
}

# Bu kalıplar yalnızca üretim parametrelerini taşıyan alanlarda aranır.
GENERATION_PARAMETERS = re.compile(
    r'\bSteps:\s*\d+\s*,\s*Sampler:|\bCFG scale:\s*\d|'
    r'"(?:class_type|KSampler|CheckpointLoaderSimple)"\s*:', re.IGNORECASE
)


def text_value(value):
    if isinstance(value, bytes):
        # EXIF UserComment may contain an eight-byte character encoding prefix.
        if value.startswith(b'ASCII\x00\x00\x00'):
            value = value[8:]
        elif value.startswith(b'UNICODE\x00'):
            return value[8:].decode('utf-16', errors='replace').replace('\x00', '')
        return value.decode('utf-8', errors='replace').replace('\x00', '')
    return str(value)


def inspect_metadata(image):
    fields = {str(k): text_value(v) for k, v in image.info.items()
              if isinstance(v, (str, bytes, int, float))
              and k not in ('exif', 'icc_profile', 'transparency')}
    exif = image.getexif()
    for key, value in exif.items():
        if key not in (34665, 34853):  # IFD pointers are not human-readable values.
            fields[f'EXIF {ExifTags.TAGS.get(key, key)}'] = text_value(value)
    if 34665 in exif:
        for key, value in exif.get_ifd(34665).items():
            fields[f'EXIF {ExifTags.TAGS.get(key, key)}'] = text_value(value)
    evidence = []
    for field, value in fields.items():
        for marker, pattern in MARKERS.items():
            match = re.search(pattern, value, re.IGNORECASE)
            if match:
                start, end = match.span()
                evidence.append({'marker': marker, 'field': field,
                                 'excerpt': value[max(0, start-60):end+100]})
        if field.lower() in {'parameters', 'prompt', 'workflow', 'generation_data'}:
            match = GENERATION_PARAMETERS.search(value)
            if match:
                start, end = match.span()
                evidence.append({'marker': 'generation parameters', 'field': field,
                                 'excerpt': value[max(0, start-60):end+100]})
    return {k: v[:2000] for k, v in fields.items()}, {
        'status': 'indicator_found' if evidence else 'no_indicator_found',
        'matches': list(dict.fromkeys(e['marker'] for e in evidence)),
        'evidence': evidence,
        'inspected_fields': len(fields),
        'note': 'Metadata değiştirilebilir veya silinebilir. Bulunan araç adı yalnızca bir ipucudur; görselin AI üretimi olduğunu kanıtlamaz. Etiket bulunmaması da gerçeklik kanıtı değildir. C2PA imza doğrulaması yapılmaz.'}

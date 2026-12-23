"""Round-trip real image containers entirely in memory."""

import io
import unittest

from PIL import Image, IptcImagePlugin, PngImagePlugin

from app.metadata import inspect_metadata


def read_image(fmt, **options):
    with io.BytesIO() as stream:
        Image.new('RGB', (24, 16), 'white').save(stream, fmt, **options)
        stream.seek(0)
        with Image.open(stream) as image:
            image.load()
            return inspect_metadata(image)


def read_iptc(records):
    # Photoshop APP13 resource 0x0404 contains the IPTC-IIM datasets.
    iim = b''.join(bytes((0x1c, record, dataset)) + len(value).to_bytes(2, 'big') + value
                   for (record, dataset), value in records.items())
    resource = b'Photoshop 3.0\0' + b'8BIM\x04\x04\0\0' + len(iim).to_bytes(4, 'big')
    resource += iim + b'\0' * (len(iim) % 2)
    segment = b'\xff\xed' + (len(resource) + 2).to_bytes(2, 'big') + resource
    with io.BytesIO() as stream:
        Image.new('RGB', (24, 16), 'white').save(stream, 'JPEG', extra=segment)
        stream.seek(0)
        with Image.open(stream) as image:
            image.load()
            return IptcImagePlugin.getiptcinfo(image), inspect_metadata(image)


def source_xmp(source):
    return (
        '<x:xmpmeta xmlns:x="adobe:ns:meta/">'
        '<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">'
        '<rdf:Description rdf:about="" xmlns:Iptc4xmpExt="http://iptc.org/std/Iptc4xmpExt/2008-02-29/" '
        f'Iptc4xmpExt:DigitalSourceType="http://cv.iptc.org/newscodes/digitalsourcetype/{source}"/>'
        '</rdf:RDF></x:xmpmeta>'
    )


class MetadataContainerTests(unittest.TestCase):
    def assert_summary(self, result, *, descriptive=True, partial=False):
        self.assertIs(type(result['descriptive_fields']), int)
        self.assertLessEqual(result['descriptive_fields'], result['inspected_fields'])
        if descriptive:
            self.assertGreater(result['descriptive_fields'], 0)
        else:
            self.assertEqual(result['descriptive_fields'], 0)
        self.assertIs(result['partial'], partial)

    def test_unicode_user_comment_in_nested_exif_ifd(self):
        for encoding in ('utf-16-be', 'utf-16-le', 'utf-16'):
            with self.subTest(encoding=encoding):
                exif = Image.Exif()
                text = 'Işık çalışması – ComfyUI'
                exif[34665] = {37510: b'UNICODE\0' + text.encode(encoding)}
                fields, result = read_image('JPEG', exif=exif)
                self.assertIn('comfyui', result['matches'])
                self.assertIn(text, fields['EXIF UserComment'])
                self.assert_summary(result)

    def test_windows_xp_fields_preserve_non_ascii_text(self):
        for tag, name in ((40091, 'XPTitle'), (40092, 'XPComment'), (40094, 'XPKeywords')):
            with self.subTest(name=name):
                exif = Image.Exif()
                text = 'İç mekân çizimi · Midjourney'
                exif[tag] = (text + '\0').encode('utf-16-le')
                fields, result = read_image('JPEG', exif=exif)
                self.assertIn(text, fields['EXIF ' + name])
                self.assertIn('midjourney', result['matches'])
                self.assert_summary(result)

    def test_xmp_digital_source_is_distinct_from_camera_capture(self):
        for source, generated in (('trainedAlgorithmicMedia', True), ('digitalCapture', False)):
            xml = source_xmp(source)
            png = PngImagePlugin.PngInfo()
            png.add_itxt('XML:com.adobe.xmp', xml)
            for fmt, options in [('JPEG', {'xmp': xml.encode()}), ('PNG', {'pnginfo': png})]:
                with self.subTest(fmt=fmt, source=source):
                    _, result = read_image(fmt, **options)
                    self.assertEqual(bool(result['matches']), generated)
                    self.assertEqual(bool(result['evidence']), generated)
                    self.assertEqual(result['status'], 'indicator_found' if generated else 'no_indicator_found')
                    self.assert_summary(result)

    def test_iptc_coded_character_set_is_technical_only(self):
        for charset in (b'\x1b%G', b'\x1b-A'):
            with self.subTest(charset=charset):
                records = {(1, 90): charset}
                decoded, (fields, result) = read_iptc(records)
                self.assertEqual(decoded, records)
                self.assert_summary(result, descriptive=False)
                self.assertNotIn('IPTC DigitalSourceType', fields)
                self.assertEqual(result['matches'], [])

    def test_iptc_program_and_byline_title_use_distinct_datasets(self):
        records = {(1, 90): b'\x1b%G', (2, 65): b'ComfyUI', (2, 85): b'Photo Editor'}
        decoded, (fields, result) = read_iptc(records)
        self.assertEqual(decoded, records)
        self.assertEqual(fields.get('IPTC OriginatingProgram'), 'ComfyUI')
        self.assertEqual(fields.get('IPTC BylineTitle'), 'Photo Editor')
        self.assertEqual(result['descriptive_fields'], 2)
        self.assertIn('comfyui', result['matches'])
        self.assert_summary(result)

    def test_source_type_mentioned_in_plain_description_is_not_evidence(self):
        text = 'Glossary entry about trainedAlgorithmicMedia in a photography course.'
        exif = Image.Exif()
        exif[270] = text
        png = PngImagePlugin.PngInfo()
        png.add_text('Description', text)
        for fmt, options in [('JPEG', {'exif': exif}), ('PNG', {'pnginfo': png})]:
            with self.subTest(fmt=fmt):
                fields, result = read_image(fmt, **options)
                self.assertIn(text, fields.values())
                self.assertEqual(result['matches'], [])
                self.assertEqual(result['evidence'], [])
                self.assertEqual(result['status'], 'no_indicator_found')
                self.assert_summary(result)

    def test_compressed_png_text_and_workflow(self):
        info = PngImagePlugin.PngInfo()
        info.add_text('Software', 'Stable Diffusion', zip=True)
        info.add_itxt('workflow', '{"1":{"class_type":"KSampler"}}', zip=True)
        info.add_itxt('Description', 'Gün ışığı')
        fields, result = read_image('PNG', pnginfo=info)
        self.assertEqual(fields['Description'], 'Gün ışığı')
        self.assertIn('stable diffusion', result['matches'])
        self.assertIn('generation parameters', result['matches'])
        self.assert_summary(result)

    def test_gif_comment(self):
        _, result = read_image('GIF', comment=b'Created using ComfyUI')
        self.assertIn('comfyui', result['matches'])
        self.assert_summary(result)

    def test_container_headers_are_not_descriptive_metadata(self):
        for fmt in ('JPEG', 'PNG', 'GIF'):
            with self.subTest(fmt=fmt):
                _, result = read_image(fmt)
                self.assertEqual(result['matches'], [])
                self.assertEqual(result['status'], 'no_indicator_found')
                self.assert_summary(result, descriptive=False)

    def test_invalid_unicode_comment_does_not_hide_valid_software(self):
        exif = Image.Exif()
        exif[305] = 'ComfyUI'
        exif[34665] = {37510: b'UNICODE\0\xff\xfe\x00'}
        _, result = read_image('JPEG', exif=exif)
        self.assertIn('comfyui', result['matches'])
        self.assert_summary(result, partial=True)

    def test_ordinary_description_is_not_generation_metadata(self):
        info = PngImagePlugin.PngInfo()
        info.add_itxt('Description', 'Workshop Steps: 24, Sampler: Euler. NotComfyUI, OpenAIx.')
        _, result = read_image('PNG', pnginfo=info)
        self.assertEqual(result['matches'], [])
        self.assertEqual(result['evidence'], [])
        self.assert_summary(result)

from unittest.mock import patch
import io
import unittest
from PIL import Image, PngImagePlugin
from app.analysis import inspect_image
from app.metadata import inspect_metadata


class MetadataTests(unittest.TestCase):
    def test_generation_parameters_without_tool_name(self):
        image = Image.new('RGB', (16, 16))
        image.info['parameters'] = 'portrait\nSteps: 24, Sampler: Euler, CFG scale: 7'
        _, result = inspect_metadata(image)
        self.assertEqual(result['matches'], ['generation parameters'])

    def test_generation_terms_in_ordinary_description_are_not_parameters(self):
        image = Image.new('RGB', (16, 16))
        image.info['description'] = 'Workshop notes: Steps: 24, Sampler: Euler'
        _, result = inspect_metadata(image)
        self.assertEqual(result['matches'], [])

    def setUp(self):
        people = patch('app.analysis.analyze_people', return_value={'status': 'unavailable'})
        people.start()
        self.addCleanup(people.stop)

    def png(self, fields):
        info = PngImagePlugin.PngInfo()
        for key, value in fields.items():
            info.add_text(key, value)
        output = io.BytesIO()
        Image.new('RGB', (16, 16)).save(output, format='PNG', pnginfo=info)
        return output.getvalue()

    def test_reports_evidence_field_and_case_insensitive_marker(self):
        result = inspect_image(self.png({'Software': 'COMFYUI'}))
        self.assertEqual(result['ai_metadata']['evidence'][0]['field'], 'Software')
        self.assertEqual(result['ai_metadata']['matches'], ['comfyui'])

    def test_long_metadata_is_scanned_before_display_truncation(self):
        result = inspect_image(self.png({'description': 'x' * 2500 + ' Midjourney'}))
        self.assertEqual(result['ai_metadata']['matches'], ['midjourney'])
        self.assertLessEqual(len(result['metadata']['description']), 2000)

    def test_marker_word_boundary(self):
        result = inspect_image(self.png({'description': 'notcomfyui compatible'}))
        self.assertEqual(result['ai_metadata']['matches'], [])

    def test_stripped_metadata(self):
        tagged = self.png({'Software': 'Stable Diffusion'})
        with Image.open(io.BytesIO(tagged)) as image:
            output = io.BytesIO()
            Image.frombytes('RGB', image.size, image.tobytes()).save(output, format='PNG')
        self.assertEqual(inspect_image(tagged)['ai_metadata']['matches'], ['stable diffusion'])
        self.assertEqual(inspect_image(output.getvalue())['ai_metadata']['matches'], [])

    def test_jpeg_exif_readable_names(self):
        exif = Image.Exif()
        exif[305] = 'Automatic1111'
        output = io.BytesIO()
        Image.new('RGB', (16, 16)).save(output, format='JPEG', exif=exif)
        result = inspect_image(output.getvalue())
        self.assertIn('EXIF Software', result['metadata'])
        self.assertEqual(result['ai_metadata']['matches'], ['automatic1111'])
        self.assertEqual(result['note'], '')

    def test_gif_binary_comment(self):
        output = io.BytesIO()
        Image.new('RGB', (16, 16)).save(output, format='GIF', comment=b'ComfyUI')
        self.assertEqual(inspect_image(output.getvalue())['ai_metadata']['matches'], ['comfyui'])

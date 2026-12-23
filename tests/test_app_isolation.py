"""Factory settings and bounded, reentrant inference admission."""

from concurrent.futures import Future
import io
from threading import Event, Thread
import unittest
from unittest.mock import patch

from PIL import Image

from app import create_app
from app.config import Settings
from app.core.gate import InferenceGate


class FactoryIsolationTests(unittest.TestCase):
    def test_upload_limits_and_slots_are_local_to_each_app(self):
        stream = io.BytesIO()
        Image.new('RGB', (32, 24), 'white').save(stream, 'PNG')
        content = stream.getvalue()
        for model in ('analyze_people', 'analyze_faces', 'analyze_ai_forgery'):
            self.enterContext(patch('app.analysis.' + model, return_value={
                'status': 'unavailable', 'faces': [], 'boxes': [], 'evidence': [],
            }))

        def factory(limit, slots):
            return create_app({'TESTING': True, 'MAX_UPLOAD_BYTES': limit,
                               'INFERENCE_SLOTS': slots})

        small = factory(len(content) - 1, 1)
        large = factory(len(content), 3)
        for app, limit, slots, status in (
            (small, len(content) - 1, 1, 400),
            (large, len(content), 3, 200),
            (small, len(content) - 1, 1, 400),
        ):
            with self.subTest(limit=limit, slots=slots):
                container = app.extensions['container']
                self.assertEqual(container.resolve(Settings).max_bytes, limit)
                self.assertEqual(container.resolve(InferenceGate).slots, slots)
                response = app.test_client().post('/api/analyze', data={
                    'image': (io.BytesIO(content), 'sample.png')})
                self.assertEqual(response.status_code, status)
                if status == 400:
                    self.assertEqual(response.json, {'error': container.resolve(Settings).file_size_message})
                else:
                    self.assertEqual(response.json['image']['bytes'], len(content))


def in_worker(action):
    """Propagate worker assertions without joining a potentially blocked thread."""
    result = Future()

    def run():
        try:
            result.set_result(action())
        except BaseException as exc:
            result.set_exception(exc)

    Thread(target=run, daemon=True).start()
    return result


class GateTests(unittest.TestCase):
    def test_exception_releases_slot_for_another_thread(self):
        gate = InferenceGate(1)

        def fail():
            with gate:
                raise ValueError('inference failed')

        def retry():
            with gate:
                return gate.depth

        with self.assertRaisesRegex(ValueError, 'inference failed'):
            in_worker(fail).result(timeout=3)
        self.assertEqual(in_worker(retry).result(timeout=3), 1)

    def test_nested_entry_holds_single_slot_until_outer_exit(self):
        gate = InferenceGate(1)
        started = Event()
        entered = Event()

        def competitor():
            started.set()
            with gate:
                entered.set()
                self.assertEqual(gate.depth, 1)

        def nested():
            with gate:
                with gate:
                    self.assertEqual(gate.depth, 2)
                self.assertEqual(gate.depth, 1)
                contender = in_worker(competitor)
                self.assertTrue(started.wait(1))
                self.assertFalse(entered.wait(0.1), 'inner exit released the outer slot')
            self.assertEqual(gate.depth, 0)
            contender.result(timeout=2)
            self.assertTrue(entered.is_set())

        in_worker(nested).result(timeout=5)

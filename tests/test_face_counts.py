"""Face matching must not change independent detector counts."""

import unittest

from app.business.face_linker import FacePersonLinker


class IndependentCountTests(unittest.TestCase):
    def test_equal_candidates_do_not_depend_on_face_order(self):
        outcomes = []
        for order in ((20, 60), (60, 20)):
            people = {'count': 1, 'boxes': [[0, 0, 100, 200]]}
            faces = {'count': 2, 'faces': [{'bbox': [x, 20, 20, 20]} for x in order]}
            result = FacePersonLinker().link(people, faces)
            self.assertEqual((people['count'], result['count']), (1, 2))
            outcomes.append({f['bbox'][0]: (f['person_id'], f['person_match_status'])
                             for f in result['faces']})
        self.assertEqual(outcomes[0], outcomes[1])
        self.assertEqual(set(outcomes[0]), {20, 60})
        self.assertLessEqual(sum(status == 'matched' for _, status in outcomes[0].values()), 1)
        self.assertNotIn((None, 'unmatched'), outcomes[0].values())

    def test_seven_people_nine_faces_with_conflicts(self):
        # First two people overlap. Two faces compete for person 3.
        boxes = [[0, 0, 100, 200], [60, 0, 160, 200]]
        boxes.extend([x, 0, x + 100, 200] for x in range(200, 700, 100))
        people = {'status': 'ok', 'count': 7, 'boxes': boxes}
        centers = [25, 80, 135, 220, 280, 350, 450, 550, 750]
        faces = {'status': 'ok', 'count': 9, 'faces': [
            {'bbox': [x - 10, 15, 20, 20]} for x in centers
        ]}
        result = FacePersonLinker().link(people, faces)
        self.assertEqual((people['count'], len(people['boxes'])), (7, 7))
        self.assertEqual((result['count'], len(result['faces'])), (9, 9))
        by_center = {face['bbox'][0] + 10: (face['person_id'], face['person_match_status'])
                     for face in result['faces']}
        self.assertCountEqual(by_center, centers)
        self.assertEqual(by_center[80], (None, 'ambiguous'))
        self.assertEqual(by_center[750], (None, 'unmatched'))
        for center, person_id in ((25, 1), (135, 2), (350, 4), (450, 5), (550, 6)):
            self.assertEqual(by_center[center], (person_id, 'matched'))
        confirmed = [pid for pid, status in by_center.values() if status == 'matched']
        self.assertEqual(len(confirmed), len(set(confirmed)), 'Two confirmed faces for one person')
        for center in (220, 280):
            self.assertIn(by_center[center], ((3, 'matched'), (None, 'ambiguous'), (None, 'unmatched')))

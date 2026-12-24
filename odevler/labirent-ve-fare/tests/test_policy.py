import sys, unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'src'))
from rl_agent import RLAgent
from maze import generate_maze


class PolicyTests(unittest.TestCase):
    def test_requires_experience(self):
        with self.assertRaises(ValueError):
            RLAgent((1,1)).replay((1,1),(3,1))

    def test_bellman_target(self):
        a = RLAgent((1,1))
        a.samples = [((1,1),2,(2,1)),((2,1),2,(3,1))]
        a.won = True
        q = a.train((3,1))
        self.assertEqual(q[(2,1)][2],100)
        self.assertEqual(q[(1,1)][2],97)

    def test_action_depends_on_q(self):
        for best, expected in [(2,(2,1)),(3,(1,2))]:
            a = RLAgent((1,1))
            a.policy = {(1,1):{2:0,3:0}}
            a.policy[(1,1)][best] = 1
            a.step(['####','#..#','#..#','####'],(2,2))
            self.assertEqual(a.position,expected)

    def test_frozen_policy(self):
        grid,s,g = generate_maze(seed=42)
        a = RLAgent(s)
        for _ in range(2000):
            if a.finished:
                break
            a.step(grid,g)
        b = a.replay(s,g)
        before = {p:dict(v) for p,v in b.policy.items()}
        while not b.finished:
            b.step(grid,g)
        self.assertTrue(b.won)
        self.assertEqual(b.collisions,0)
        self.assertEqual(b.policy,before)

"""Tekrarlanabilir deney ve gerçek Pygame ekranları."""
import csv, os, sys
from pathlib import Path
from collections import deque
from statistics import mean

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / 'src'))
os.environ.update(SDL_VIDEODRIVER='dummy', SDL_AUDIODRIVER='dummy')
from maze import generate_maze
from rl_agent import RLAgent, DIRECTIONS


def shortest(grid, start, goal):
    queue = deque([(start, 0)])
    seen = {start}
    while queue:
        (x, y), d = queue.popleft()
        if (x, y) == goal:
            return d
        for dx, dy in DIRECTIONS:
            p = x + dx, y + dy
            if p not in seen and grid[p[1]][p[0]] != '#':
                queue.append((p, d+1))
                seen.add(p)


def run():
    import pygame, main
    out = ROOT / 'kanit'
    out.mkdir(exist_ok=True)
    app = main.GameApplication()
    rows = []
    trace = []
    def shot(name):
        app.draw()
        pygame.image.save(main.ui.screen, str(out / (name+'.png')))
    for seed in range(100):
        grid, start, goal = generate_maze(seed=seed)
        app.grid, app.start, app.goal = grid, start, goal
        app.start_game(True, same=True)
        first = app.agent
        for _ in range(2000):
            if first.finished:
                break
            first.step(grid, goal)
            app.trail.add(first.position)
        if not first.won:
            raise AssertionError(('DFS', seed))
        if not seed:
            shot('01-kesif')
        app.event(pygame.event.Event(pygame.KEYDOWN, key=pygame.K_q))
        agent = app.agent
        assert agent.policy is not None
        while not agent.finished:
            pos = agent.position
            agent.step(grid, goal)
            app.trail.add(agent.position)
            if not seed:
                trace.append([agent.attempts,*pos,*agent.position,agent.last_action,agent.last_reward,
                              *[agent.policy[pos].get(i,'') for i in range(4)]])
                if agent.moves == 20:
                    shot('02-politika')
        if not seed:
            shot('03-hedef')
        d = shortest(grid, start, goal)
        rows.append([seed,first.moves,first.collisions,first.attempts,agent.training_updates,
                     agent.moves,agent.collisions,int(agent.won),d,int(agent.won and agent.moves==d)])
    pygame.quit()
    for name, header, data in [
        ('sonuclar','seed dfs_hamle dfs_carpisma dfs_deneme q_guncelleme q_hamle q_carpisma hedef bfs_minimum optimal',rows),
        ('rota-0','adim x y yeni_x yeni_y eylem odul sol yukari sag asagi',trace)]:
        with (out/(name+'.csv')).open('w', newline='',encoding='utf-8-sig') as f:
            w = csv.writer(f)
            w.writerow(header.split())
            w.writerows(data)
    print('Ortalamalar:',[mean(c) for c in zip(*rows)])
    print('Seed 0:',rows[0])


if __name__ == '__main__':
    run()

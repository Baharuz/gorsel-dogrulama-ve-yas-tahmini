"""İsteğe bağlı kayıt aracı. Ek bağımlılık opencv-python."""
import kanit
import pygame, cv2, main

app = main.GameApplication()
app.grid, app.start, app.goal = kanit.generate_maze(seed=0)
app.start_game(True, same=True)
out = kanit.ROOT / 'kanit' / 'demo.mp4'
writer = cv2.VideoWriter(str(out), cv2.VideoWriter_fourcc(*'mp4v'), 24, main.ui.screen.get_size())
assert writer.isOpened()


def capture(n):
    app.draw()
    frame = pygame.surfarray.array3d(main.ui.screen).transpose(1,0,2)[:,:,::-1].copy()
    for _ in range(n):
        writer.write(frame)


try:
    for speed in [24,8]:
        app.speed = speed
        if speed == 8:
            app.event(pygame.event.Event(pygame.KEYDOWN,key=pygame.K_q))
        capture(24)
        while not app.agent.finished:
            app.last_step = -1000
            app.update()
            capture(24//speed)
        assert app.agent.won
        capture(60)
finally:
    writer.release()
    pygame.quit()
reader = cv2.VideoCapture(str(out))
count = 0
while reader.read()[0]:
    count += 1
reader.release()
print(count, 'frames')
assert count == 506

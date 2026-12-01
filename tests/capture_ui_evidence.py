"""Capture the live result panel for the three photo cases (requires Selenium/Edge)."""

import sys
import os
import threading
from pathlib import Path
from werkzeug.serving import make_server
from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait

ROOT = Path(__file__).resolve().parents[1]
os.environ['SE_CACHE_PATH'] = str(ROOT / 'work' / 'selenium-cache')
sys.path.insert(0, str(ROOT))
from app import create_app

server = make_server('127.0.0.1', 0, create_app())
threading.Thread(target=server.serve_forever, daemon=True).start()
options = webdriver.EdgeOptions()
options.add_argument('--headless=new')
options.add_argument('--window-size=1440,1100')
driver = webdriver.Edge(options=options)
try:
    for name in ['fruits_original', 'fruits_copied', 'chessboard_natural',
                 'fruits_rotated_copy', 'fruits_small_blurred_copy']:
        driver.get(f'http://127.0.0.1:{server.server_port}/')
        driver.find_element(By.ID, 'image').send_keys(str(ROOT / 'tests' / 'fixtures' / f'{name}.jpg'))
        driver.find_element(By.ID, 'submit').click()
        WebDriverWait(driver, 15).until(lambda d: d.find_element(By.ID, 'result').is_displayed())
        if name in ('fruits_copied', 'fruits_rotated_copy'):
            WebDriverWait(driver, 10).until(lambda d: d.find_element(By.ID, 'copy-canvas').is_displayed())
        height = driver.execute_script('return document.documentElement.scrollHeight')
        driver.set_window_size(1440, height + 100)
        driver.save_screenshot(str(ROOT / 'docs' / 'evidence' / f'{name}_screen.png'))
        print(name, driver.find_element(By.ID, 'copy-result').text)
finally:
    driver.quit()
    server.shutdown()

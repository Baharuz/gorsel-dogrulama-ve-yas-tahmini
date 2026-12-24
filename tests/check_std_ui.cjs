// Run with Node, playwright-core, Edge and the repository's .venv.
// No screenshots or uploaded image data are written to disk.
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const {createInterface} = require('node:readline');
const {once} = require('node:events');
const path = require('node:path');
const fs = require('node:fs');
const {chromium} = require('playwright-core');

const fixture = name => path.join(__dirname, 'fixtures', name);
const copied = 'fruits_copied.jpg';
const replacement = 'chessboard_natural.jpg';

async function successfulAnalysis(page, endpoint, button, filename) {
  const [response] = await Promise.all([
    page.waitForResponse(r => r.url() === endpoint && r.request().method() === 'POST',
      {timeout: 180000}),
    page.click(button)
  ]);
  assert.equal(response.status(), 200);
  const data = await response.json();
  assert.equal(data.image.bytes, fs.statSync(fixture(filename)).size);
  await page.waitForSelector('#state-result');
  assert.ok(await page.isVisible('#panel-summary'));
  assert.ok((await page.innerText('#panel-summary')).trim());
  assert.ok(!await page.isVisible('#state-error'));
  assert.equal((await page.innerText('#file-name')).trim(), filename);
  return data;
}

async function tc08(page, endpoint) {
  await page.setInputFiles('#file-input', fixture(copied));
  const first = await successfulAnalysis(page, endpoint, '#analyze-btn', copied);
  await page.waitForSelector('#overlay > *');
  const before = await page.locator('#preview-img').evaluate(img => img.currentSrc);
  assert.ok(before);
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('#change-btn')]);
  await chooser.setFiles(fixture(replacement));
  await page.waitForSelector('#state-idle');
  const preview = page.locator('#preview-img');
  await preview.evaluate(img => img.decode());
  assert.ok(await preview.isVisible());
  assert.equal((await page.innerText('#file-name')).trim(), replacement);
  const changed = await preview.evaluate((img, old) => ({
    different: img.currentSrc !== old, width: img.naturalWidth, height: img.naturalHeight
  }), before);
  assert.deepEqual(changed, {different: true, width: 640, height: 480});
  assert.notEqual(first.image.width, changed.width);
  assert.equal(await page.locator('#overlay > *').count(), 0);
  for (const id of ['state-result', 'state-error', 'state-loading', 'analysis-details', 'panel-summary']) {
    assert.ok(!await page.isVisible('#' + id), id + ' still visible');
  }
  assert.ok(await page.locator('#analyze-btn').evaluate(el => !el.disabled));
  const retained = await page.locator('#preview').evaluate((el, oldPreview) =>
    !!oldPreview && (el.getAttribute('src') === oldPreview || el.src === oldPreview), first.preview);
  const hiddenSummary = await page.locator('#panel-summary').evaluate(el => !!el.textContent.trim());
  console.log('TC08 replacement preview, hidden results, empty overlay OK', {retained, hiddenSummary});
  assert.deepEqual({retained, hiddenSummary}, {retained: false, hiddenSummary: false},
    'Previous preview or summary remains in the DOM');
}

async function tc10(page, endpoint) {
  await page.setInputFiles('#file-input', fixture(replacement));
  let aborted = 0;
  const interrupt = async route => {
    if (route.request().method() !== 'POST') return route.continue();
    aborted++;
    await route.abort('internetdisconnected');
  };
  await page.route(endpoint, interrupt);
  try {
    await page.click('#analyze-btn');
    await page.waitForSelector('#state-error');
  } finally {
    await page.unroute(endpoint, interrupt);
  }
  assert.equal(aborted, 1);
  assert.ok(!await page.isVisible('#state-loading'));
  assert.ok(!await page.isVisible('#state-result'));
  const message = (await page.innerText('#error-text')).trim();
  for (const id of ['analyze-btn', 'retry-btn']) {
    const button = page.locator('#' + id);
    assert.ok(await button.isVisible() && await button.evaluate(el => !el.disabled), id + ' unavailable');
  }
  // Always exercise retry even when the error text is a raw browser exception.
  await successfulAnalysis(page, endpoint, '#retry-btn', replacement);
  console.log('TC10 one POST interrupted, controls enabled, retry HTTP 200', {message});
  assert.match(message, /bağlantı|sunucu|ağ hatası|internete|ulaşılamadı/iu,
    'Expected a Turkish network error, got: ' + message);
}

async function main() {
  const server = spawn('.venv/Scripts/python.exe', ['-B', '-c', [
    'from app import create_app',
    'from werkzeug.serving import make_server',
    'server = make_server("127.0.0.1", 0, create_app(), threaded=True)',
    'print(server.server_port, flush=True)',
    'import sys, threading',
    'threading.Thread(target=server.serve_forever, daemon=True).start()',
    'sys.stdin.read()',
    'server.shutdown()',
    'server.server_close()'
  ].join('\n')], {cwd: path.resolve(__dirname, '..'), stdio: ['pipe', 'pipe', 'inherit']});
  let browser;
  try {
    const lines = createInterface({input: server.stdout});
    const [port] = await Promise.race([once(lines, 'line'), once(server, 'exit').then(() => {
      throw Error('Flask exited before binding');
    })]);
    const url = 'http://127.0.0.1:' + Number(port);
    browser = await chromium.launch({channel: 'msedge'});
    for (const scenario of [tc08, tc10]) {
      const page = await browser.newPage({viewport: {width: 1440, height: 1000}, locale: 'tr-TR'});
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      try {
        // External fonts can still be loading after the app is interactive.
        await page.goto(url, {waitUntil: 'commit'});
        page.setDefaultTimeout(20000);
        await page.waitForFunction(() => document.documentElement.classList.contains('md-ready'));
        await scenario(page, url + '/api/analyze');
        assert.deepEqual(errors, []);
        console.log(scenario.name, 'PASS');
      } catch (error) {
        console.error(scenario.name, 'FAIL', error.message.slice(0, 800), errors);
        process.exitCode = 1;
      } finally {
        await page.close();
      }
    }
  } finally {
    server.stdin.end();
    await browser?.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });

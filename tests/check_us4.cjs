// node tests/check_us4.cjs [--api-only] (Node 20+, playwright-core, Edge, .venv).
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const {createInterface} = require('node:readline');
const path = require('node:path');
const {chromium, request} = require('playwright-core');

const expected = {
  'jfif.jpg': {fields: 0},
  'camera.jpg': {fields: 2, text: 'Studio 42'},
  'partial.jpg': {partial: true, marker: /comfyui/i, text: 'ComfyUI'},
  'source.png': {marker: /trainedAlgorithmicMedia/i},
  'description.png': {fields: 1, text: 'A glossary entry for trainedAlgorithmicMedia.'}
};

function verifyApi(data, sample, spec) {
  const meta = data.ai_metadata;
  assert.equal(data.image.bytes, sample.buffer.length);
  assert.equal(data.image.format, sample.mimeType === 'image/png' ? 'PNG' : 'JPEG');
  assert.ok(Number.isInteger(meta.descriptive_fields) && meta.descriptive_fields >= 0);
  assert.ok(Number.isInteger(meta.inspected_fields) && meta.inspected_fields >= meta.descriptive_fields);
  if (spec.fields !== undefined) assert.equal(meta.descriptive_fields, spec.fields);
  else assert.ok(meta.descriptive_fields > 0);
  assert.equal(meta.partial, !!spec.partial);
  assert.equal(meta.status, spec.marker ? 'indicator_found' : 'no_indicator_found');
  assert.equal(meta.matches.length, spec.marker ? 1 : 0);
  if (spec.marker) {
    assert.match(meta.matches[0], spec.marker);
    assert.ok(meta.evidence.some(item => spec.marker.test(item.marker)));
  } else assert.deepEqual(meta.evidence, []);
  if (spec.text) assert.ok(Object.values(data.metadata).includes(spec.text));
}

async function readRows(panel) {
  return panel.locator('tr:visible').evaluateAll(rows => Object.fromEntries(rows.map(row => [
    row.querySelector('th').firstChild.textContent.trim(), row.querySelector('td').innerText.trim()
  ])));
}

async function checkWidth(page, panel) {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    'Horizontal document overflow');
  assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1), 'Panel overflow');
}

async function verifyDom(page, data, spec, mobile) {
  const meta = data.ai_metadata;
  const summary = page.locator('#panel-summary');
  await summary.waitFor({state: 'visible'});
  const metrics = await summary.locator('.metric:visible').evaluateAll(nodes =>
    Object.fromEntries(nodes.map(n => [n.querySelector('.metric__label span').innerText.trim(),
      n.querySelector('.metric__value').innerText.trim()])));
  const brief = (await readRows(summary)).Metadata;
  await checkWidth(page, summary);
  const tab = page.locator('#result-tabs md-primary-tab').filter({hasText: 'Dosya'});
  if (mobile) await tab.tap();
  else await tab.click();
  const file = page.locator('#panel-file');
  await file.waitFor({state: 'visible'});
  await checkWidth(page, file);
  const rows = await readRows(file);
  assert.equal(rows['Okunan içerik alanı'], String(meta.descriptive_fields));
  assert.equal(rows['İncelenen alan'], String(meta.inspected_fields));
  assert.equal(rows['Kısmi okuma'], meta.partial ? 'evet' : 'hayır');
  assert.equal(rows['İz sayısı'], String(meta.matches.length));
  assert.equal(rows['Eşleşen araç'], meta.matches.join(', ') || 'yok');
  if (spec.text) assert.ok((await file.innerText()).includes(spec.text));
  assert.equal(metrics['Okunan alan'], String(meta.descriptive_fields));
  assert.equal(metrics['AI izi'], String(meta.matches.length));
  if (spec.marker) assert.match(brief, spec.marker);
  else assert.match(brief, /AI izi (?:yok|(?:de )?bulunmadı)/i);
  if (meta.partial) assert.match(brief, /kısmi/i);
}

// Exercise the layout independently of detector accuracy, without a user photo.
async function checkLabels(page, device) {
  await page.evaluate(async () => {
    const view = window.GorselIz.View;
    const size = {width: 640, height: 480};
    const canvas = Object.assign(document.createElement('canvas'), size);
    const preview = canvas.toDataURL();
    view.setState('result');
    view.showPreview(preview);
    await document.querySelector('#preview-img').decode();
    const boxes = Array.from({length: 7}, (_, i) => [10 + i*48, 12, 250 + i*48, 465, .72]);
    const faces = Array.from({length: 9}, (_, i) => ({
      id: i+1, age: 25, bbox: [25 + 55*i, 40 + (i%2)*32, 85, 100]
    }));
    view.render({preview, analysisSize: size, image: {...size, format:'PNG'},
      people:{status:'ok', count:7, boxes}, faces:{status:'ok', count:9, faces},
      metadata:{}, modules:[]});
    view.setOverlayVisibility('face', true);
    view.setOverlayVisibility('person', true);
    await document.fonts.ready;
  });
  for (const visible of [true, false, true]) {
    await page.evaluate(on => window.GorselIz.View.setOverlayVisibility('person', on), visible);
    await page.waitForFunction(expected => {
      const overlay = document.querySelector('#overlay');
      const frame = overlay.getBoundingClientRect();
      const rects = [...overlay.querySelectorAll('.box__label')]
        .filter(el => el.getClientRects().length).map(el => el.getBoundingClientRect());
      return rects.length === expected && rects.every((a,i) =>
        a.left >= frame.left-1 && a.top >= frame.top-1 &&
        a.right <= frame.right+1 && a.bottom <= frame.bottom+1 &&
        rects.slice(i+1).every(b => a.right <= b.left+1 || b.right <= a.left+1 ||
          a.bottom <= b.top+1 || b.bottom <= a.top+1));
    }, visible ? 16 : 9, {timeout: 4000});
  }
  console.log(device, 'labels OK');
}

async function runCases(url, samples, browser, mobile) {
  const device = !browser ? 'api' : mobile ? 'mobile' : 'desktop';
  const errors = [];
  const api = !browser && await request.newContext({baseURL: url});
  const page = browser && await browser.newPage({
    viewport: mobile ? {width: 390, height: 844} : {width: 1440, height: 1000},
    isMobile: mobile, hasTouch: mobile, locale: 'tr-TR'
  });
  try {
    if (page) {
      page.on('pageerror', error => errors.push(error.message));
      page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
      await page.goto(url, {timeout: 90000});
      page.setDefaultTimeout(8000);
      await page.waitForFunction(() => document.documentElement.classList.contains('md-ready'));
      await page.evaluate(() => document.fonts.ready.then(() => true));
    }
    for (const [name, spec] of Object.entries(expected)) {
      const sample = {name, mimeType: name.endsWith('.png') ? 'image/png' : 'image/jpeg',
        buffer: Buffer.from(samples[name], 'base64')};
      try {
        let response;
        if (page) {
          await page.setInputFiles('#file-input', sample);
          [response] = await Promise.all([
            page.waitForResponse(r => r.url() === url + '/api/analyze' && r.request().method() === 'POST'),
            page.click('#analyze-btn')
          ]);
        } else {
          response = await api.post('/api/analyze', {multipart: {image: sample}});
        }
        assert.equal(response.status(), 200);
        const data = await response.json();
        let apiFailure;
        try {
          verifyApi(data, sample, spec);
        } catch (error) {
          apiFailure = error;
          console.error(device, name, 'API:', error.message);
        }
        if (page) await verifyDom(page, data, spec, mobile);
        if (apiFailure) throw apiFailure;
        console.log(device, name, 'OK');
      } catch (error) {
        process.exitCode = 1;
        console.error(device, name, error.stack);
      } finally {
        if (page) {
          await page.click('#reset-btn');
          await page.waitForSelector('#state-idle');
        }
      }
    }
    if (page) await checkLabels(page, device);
    assert.deepEqual(errors, [], device + ' console: ' + errors.join(', '));
  } finally {
    if (page) await page.close();
    if (api) await api.dispose();
  }
}

async function main() {
  const server = spawn('.venv/Scripts/python.exe', ['tests/us4_server.py'], {
    cwd: path.resolve(__dirname, '..'), stdio: ['ignore', 'pipe', 'inherit']
  });
  let browser;
  try {
    const lines = createInterface({input: server.stdout});
    const init = await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.once('exit', code => reject(Error('Flask exited: ' + code)));
      lines.once('line', resolve);
    });
    const {port, samples} = JSON.parse(init);
    const url = 'http://127.0.0.1:' + port;
    if (process.argv.includes('--api-only')) return await runCases(url, samples);
    browser = await chromium.launch({channel: 'msedge'});
    for (const mobile of [false, true]) {
      try {
        await runCases(url, samples, browser, mobile);
      } catch (error) {
        process.exitCode = 1;
        console.error(error);
      }
    }
  } finally {
    server.kill();
    await browser?.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });

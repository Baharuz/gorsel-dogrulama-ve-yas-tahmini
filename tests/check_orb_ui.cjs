'use strict';

/**
 * ORB — gerçek yanıt ve gerçek çizim karşılaştırması (Edge + playwright-core).
 *
 * Çalıştırma (depo kökünden):
 *   $env:NODE_PATH = "$env:TEMP\gorsel-iz-capture\node_modules"
 *   node tests/check_orb_ui.cjs
 *
 * Kural ve kapsam:
 *  - Geçici yerel Flask (port 0) ayağa kaldırılır, iş bitince kapatılır.
 *  - Yalnız tests/fixtures/fruits_copied.jpg ve fruits_original.jpg kullanılır; kullanıcı fotoğrafı yok.
 *  - Masaüstü 1440 ve mobil 390 genişlik birlikte denenir.
 *  - İki yöntemin (öznitelik/ORB eşleşmesi + kopyala-taşı/ORB) beklenen kutu sayıları
 *    API yanıtından türetilmez; bu iki yerel fixture için sabit altın değerlerdir.
 *    Yanıt bu sayılarla karşılaştırılır, çizim de bu sayılarla karşılaştırılır.
 *  - Kanıt: docs/evidence/gorsel-iz/orb/*.png + *.json
 */

const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const {once} = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const {createInterface} = require('node:readline');
const {chromium} = require('playwright-core');

const ROOT = path.resolve(__dirname, '..');
const FIXTURES = path.join(__dirname, 'fixtures');
const EVIDENCE_DIR = path.join(ROOT, 'docs', 'evidence', 'gorsel-iz', 'orb');

const VIEWPORTS = [
  {name: 'desktop-1440', width: 1440, height: 1000},
  {name: 'mobile-390', width: 390, height: 844}
];

/* API'DEN BAĞIMSIZ ALTIN DEĞERLER
 * fruits_copied.jpg: kopyalanmış meyve bölgesi -> her iki yöntem de birer çift bulur (2+2 kutu).
 * fruits_original.jpg: kopya yok -> iki yöntem de kutu çizmez.
 * "statusText" arayüzdeki Durum satırının Türkçe karşılığıdır. */
const GOLDEN = {
  'fruits_copied.jpg': {
    key: 'copied',
    forgery: {status: 'suspicious', regions: 1, pairs: 1, boxes: 2, statusText: 'şüpheli'},
    copyMove: {status: 'suspected', regions: 2, pairs: 1, boxes: 2, statusText: 'şüpheli'},
    totalPairs: 2,
    totalBoxes: 4,
    forgerySummary: 'Öznitelik eşleşmesi şüphesi (1 bölge çifti)',
    copySummary: /^kopyala-taşı şüphesi \(\d+ tutarlı eşleşme\)$/
  },
  'fruits_original.jpg': {
    key: 'original',
    forgery: {status: 'no_copy_evidence', regions: 0, pairs: 0, boxes: 0, statusText: 'işaret yok'},
    copyMove: {status: 'no_evidence', regions: 0, pairs: 0, boxes: 0, statusText: 'işaret yok'},
    totalPairs: 0,
    totalBoxes: 0,
    forgerySummary: 'Öznitelik eşleşmesi bulunmadı.',
    copySummary: 'kopyala-taşı işareti bulunmadı'
  }
};

const ORB_BOX_TITLES = [
  'Öznitelik ORB · kaynak kutu',
  'Öznitelik ORB · hedef kutu',
  'Kopyala-taşı ORB · kaynak bölge',
  'Kopyala-taşı ORB · hedef bölge'
];

const TOLERANCE = 0.02; // yüzde puan; UI 3 ondalıkla yazar

function fixturePath(name) {
  return path.join(FIXTURES, name);
}

function pixelRect(value) {
  assert.ok(Array.isArray(value) && value.length >= 4, `Beklenmeyen kutu biçimi: ${JSON.stringify(value)}`);
  const [x1, y1, x2, y2] = value.map(Number);
  assert.ok([x1, y1, x2, y2].every(Number.isFinite), `Kutu koordinatı sonlu değil: ${JSON.stringify(value)}`);
  return {x: x1, y: y1, w: x2 - x1, h: y2 - y1};
}

/* API sözleşmesinden bağımsız beklenen kutu geometrisi:
 * forgery.regions[] {source_box, target_box} ve copy_move.regions[] [x1,y1,x2,y2] -> yüzde kutu. */
function expectedOrbBoxes(payload) {
  const size = payload.analysis_size || {};
  assert.ok(Number.isFinite(Number(size.width)) && Number.isFinite(Number(size.height)),
    'Yanıtta analysis_size yok; kutu ölçeği hesaplanamaz.');
  const width = Number(size.width);
  const height = Number(size.height);
  const boxes = [];
  const push = (rect, title) => {
    if (!(rect.w > 0 && rect.h > 0)) return;
    boxes.push({
      title,
      left: rect.x / width * 100,
      top: rect.y / height * 100,
      boxWidth: rect.w / width * 100,
      boxHeight: rect.h / height * 100
    });
  };
  const forgery = payload.forgery || {};
  if (forgery.status === 'suspicious') {
    (forgery.regions || []).forEach(region => {
      push(pixelRect(region.source_box), ORB_BOX_TITLES[0]);
      push(pixelRect(region.target_box), ORB_BOX_TITLES[1]);
    });
  }
  const copyMove = payload.copy_move || {};
  if (copyMove.status === 'suspected') {
    (copyMove.regions || []).forEach((region, index) => {
      push(pixelRect(region), ORB_BOX_TITLES[2 + Math.min(index, 1)]);
    });
  }
  return boxes;
}

async function startFlask() {
  const server = spawn(path.join(ROOT, '.venv', 'Scripts', 'python.exe'), ['-B', '-c', [
    'from app import create_app',
    'from werkzeug.serving import make_server',
    'server = make_server("127.0.0.1", 0, create_app(), threaded=True)',
    'print(server.server_port, flush=True)',
    'import sys, threading',
    'threading.Thread(target=server.serve_forever, daemon=True).start()',
    'sys.stdin.read()',
    'server.shutdown()',
    'server.server_close()'
  ].join('\n')], {cwd: ROOT, stdio: ['pipe', 'pipe', 'inherit']});

  const lines = createInterface({input: server.stdout});
  const [line] = await Promise.race([
    once(lines, 'line'),
    once(server, 'exit').then(() => {
      throw new Error('Flask portu açmadan çıktı.');
    })
  ]);
  const port = Number(String(line).trim());
  assert.ok(Number.isInteger(port) && port > 0, `Flask portu okunamadı: ${line}`);
  return {server, port};
}

async function analyze(page, url, name) {
  const file = fixturePath(name);
  await page.setInputFiles('#file-input', file);
  await page.waitForFunction(expect => {
    const node = document.getElementById('file-name');
    return node && node.textContent.trim() === expect;
  }, name);

  const [response] = await Promise.all([
    page.waitForResponse(r => r.url() === `${url}/api/analyze` && r.request().method() === 'POST', {timeout: 240000}),
    page.click('#analyze-btn')
  ]);
  assert.equal(response.status(), 200, 'Analiz yanıtı 200 değil');
  const payload = await response.json();
  assert.equal(payload.image.bytes, fs.statSync(file).size, 'Sunucunun gördüğü dosya boyutu fixture ile uyuşmuyor');

  await page.waitForSelector('#state-result', {state: 'visible'});
  assert.ok(await page.isVisible('#panel-summary'), 'Özet paneli görünmüyor');
  assert.ok(!await page.isVisible('#state-error'), 'Hata durumu görünür kaldı');
  return payload;
}

async function readSummary(page) {
  return page.evaluate(() => {
    const clean = node => (node ? node.textContent.replace(/\s+/g, ' ').trim() : '');
    const metrics = Array.from(document.querySelectorAll('#panel-summary .metric')).map(node => ({
      label: clean(node.querySelector('.metric__label')),
      value: clean(node.querySelector('.metric__value')),
      hint: clean(node.querySelector('.metric__hint'))
    }));
    const rows = {};
    Array.from(document.querySelectorAll('#panel-summary table.kv tr')).forEach(row => {
      const th = row.querySelector('th');
      const td = row.querySelector('td');
      if (!th || !td) return;
      const head = th.cloneNode(true);
      head.querySelectorAll('.kv__note').forEach(note => note.remove());
      rows[head.textContent.replace(/\s+/g, ' ').trim()] = clean(td);
    });
    return {metrics, rows};
  });
}

async function readTables(page, hostId) {
  return page.evaluate(id => {
    const host = document.getElementById(id);
    if (!host) return null;
    const clean = node => (node ? node.textContent.replace(/\s+/g, ' ').trim() : '');
    const rowsOf = container => {
      const rows = {};
      Array.from(container.querySelectorAll('tr')).forEach(row => {
        if (row.closest('tbody') && row.closest('tbody') !== container
          && container.tagName === 'TBODY') return;
        const th = row.querySelector('th');
        const td = row.querySelector('td');
        if (!th || !td) return;
        const head = th.cloneNode(true);
        head.querySelectorAll('.kv__note').forEach(note => note.remove());
        rows[head.textContent.replace(/\s+/g, ' ').trim()] = clean(td);
      });
      return rows;
    };
    // Hem tablo kabı (#panel-*) hem satır kabı (tbody#detail-…-rows) desteklenir.
    const tables = host.tagName === 'TBODY'
      ? [rowsOf(host)]
      : Array.from(host.querySelectorAll('table.kv')).map(table => rowsOf(table));
    const scope = host.tagName === 'TBODY' ? host.closest('article') || host : host;
    return {
      titles: Array.from(scope.querySelectorAll('.section-title, .details__title')).map(node => clean(node)),
      tables,
      text: clean(scope)
    };
  }, hostId);
}

async function readOverlay(page) {
  return page.evaluate(() => {
    const overlay = document.getElementById('overlay');
    return {
      classes: overlay.className,
      boxes: Array.from(overlay.querySelectorAll('.box')).map(node => {
        const label = node.querySelector('.box__label');
        const numeric = node.querySelector('.box__label__num');
        return {
          orb: node.classList.contains('box--orb'),
          left: parseFloat(node.style.left),
          top: parseFloat(node.style.top),
          boxWidth: parseFloat(node.style.width),
          boxHeight: parseFloat(node.style.height),
          index: label ? label.getAttribute('data-index') : null,
          title: label ? label.getAttribute('title') : null,
          number: numeric ? numeric.textContent.trim() : '',
          display: getComputedStyle(node).display
        };
      })
    };
  });
}

async function setLayer(page, id, visible) {
  await page.evaluate(([target, want]) => {
    const toggle = document.getElementById(target);
    if (!toggle) throw new Error(`Katman anahtarı yok: ${target}`);
    toggle.selected = want;
    toggle.dispatchEvent(new Event('change', {bubbles: true}));
  }, [id, visible]);
}

function assertClose(actual, expected, message) {
  assert.ok(Math.abs(actual - expected) <= TOLERANCE,
    `${message}: beklenen ${expected.toFixed(3)}, çizilen ${Number.isFinite(actual) ? actual.toFixed(3) : actual}`);
}

async function checkDrawings(page, payload, golden, name) {
  const expected = expectedOrbBoxes(payload);
  assert.equal(expected.length, golden.totalBoxes,
    `${name}: API kutuları altın kutu sayısıyla uyuşmuyor (${expected.length} ≠ ${golden.totalBoxes})`);

  await page.waitForFunction(count => document.querySelectorAll('#overlay .box--orb').length === count,
    golden.totalBoxes);

  const overlay = await readOverlay(page);
  assert.equal(overlay.boxes.length, golden.totalBoxes, `${name}: katmanda beklenmeyen sayıda kutu var`);
  assert.ok(overlay.boxes.every(box => box.orb), `${name}: ORB katmanında ORB dışı kutu var`);

  overlay.boxes.forEach((box, index) => {
    const want = expected[index];
    assert.equal(box.title, want.title, `${name}: ${index + 1}. kutunun etiketi yanlış`);
    assert.equal(box.index, String(index + 1), `${name}: ${index + 1}. kutunun data-index değeri yanlış`);
    assert.equal(box.number, String(index + 1), `${name}: ${index + 1}. kutunun numarası yanlış`);
    assert.ok(Number.isFinite(box.left) && Number.isFinite(box.top)
      && Number.isFinite(box.boxWidth) && Number.isFinite(box.boxHeight),
      `${name}: ${index + 1}. kutu konumlandırılmamış (style boş)`);
    assert.ok(box.boxWidth > 0 && box.boxHeight > 0, `${name}: ${index + 1}. kutu sıfır boyutlu`);
    assert.ok(box.left >= -TOLERANCE && box.top >= -TOLERANCE
      && box.left + box.boxWidth <= 100 + TOLERANCE
      && box.top + box.boxHeight <= 100 + TOLERANCE,
      `${name}: ${index + 1}. kutu görsel sınırlarının dışına taşıyor`);
    assertClose(box.left, want.left, `${name}: ${index + 1}. kutu sol`);
    assertClose(box.top, want.top, `${name}: ${index + 1}. kutu üst`);
    assertClose(box.boxWidth, want.boxWidth, `${name}: ${index + 1}. kutu genişlik`);
    assertClose(box.boxHeight, want.boxHeight, `${name}: ${index + 1}. kutu yükseklik`);
  });
  return expected;
}

async function runCase(page, url, name, viewport) {
  const golden = GOLDEN[name];
  await page.goto(url, {waitUntil: 'commit'});
  await page.setDefaultTimeout(30000);
  await page.waitForFunction(() => document.documentElement.classList.contains('md-ready'));

  const payload = await analyze(page, url, name);

  // 1) API yükü altın değerlerle uyuşuyor mu?
  assert.equal(payload.forgery.status, golden.forgery.status, `${name}: forgery durumu beklenenden farklı`);
  assert.equal((payload.forgery.regions || []).length, golden.forgery.regions,
    `${name}: forgery bölge sayısı beklenenden farklı`);
  assert.equal(payload.copy_move.status, golden.copyMove.status, `${name}: copy_move durumu beklenenden farklı`);
  assert.equal((payload.copy_move.regions || []).length, golden.copyMove.regions,
    `${name}: copy_move bölge sayısı beklenenden farklı`);

  // 2) Özet: ORB kutu metriği + modül durumu satırları
  const summary = await readSummary(page);
  const metric = summary.metrics.find(item => item.label.includes('ORB kutu'));
  assert.ok(metric, `${name}: özette "ORB kutu" metriği yok`);
  assert.equal(metric.value, String(golden.totalBoxes), `${name}: özet ORB kutu değeri yanlış`);
  assert.equal(metric.hint, `iki yöntemin toplamı · ${golden.forgery.boxes}+${golden.copyMove.boxes}`,
    `${name}: özet ORB kutu ipucu yanlış`);

  const forgeryRow = summary.rows['Öznitelik eşleşmesi (ORB)'];
  const copyRow = summary.rows['Kopyala-taşı eşleşmesi (ORB)'];
  assert.ok(forgeryRow !== undefined, `${name}: özette öznitelik eşleşmesi satırı yok`);
  assert.ok(copyRow !== undefined, `${name}: özette kopyala-taşı eşleşmesi satırı yok`);
  assert.equal(forgeryRow, golden.forgerySummary, `${name}: öznitelik eşleşmesi özeti yanlış`);
  if (golden.copySummary instanceof RegExp) {
    assert.match(copyRow, golden.copySummary, `${name}: kopyala-taşı eşleşmesi özeti yanlış`);
  } else {
    assert.equal(copyRow, golden.copySummary, `${name}: kopyala-taşı eşleşmesi özeti yanlış`);
  }

  // 3) ORB paneli: iki yöntem + toplam tablosu
  const panel = await readTables(page, 'panel-orb');
  assert.ok(panel, `${name}: ORB paneli yok`);
  assert.equal(panel.tables.length, 3, `${name}: ORB panelinde üç tablo beklenir (yöntem + yöntem + toplam)`);
  assert.ok(panel.titles.some(title => title.includes('Öznitelik eşleşmesi (ORB)')),
    `${name}: ORB panelinde öznitelik başlığı yok`);
  assert.ok(panel.titles.some(title => title.includes('Kopyala-taşı eşleşmesi (ORB)')),
    `${name}: ORB panelinde kopyala-taşı başlığı yok`);

  const [forgeryTable, copyTable, totalTable] = panel.tables;
  assert.equal(forgeryTable['Durum'], golden.forgery.statusText, `${name}: öznitelik durum satırı yanlış`);
  assert.equal(forgeryTable['Bölge çifti'], String(golden.forgery.pairs), `${name}: öznitelik bölge çifti yanlış`);
  assert.equal(forgeryTable['Çizilen kutu'], String(golden.forgery.boxes), `${name}: öznitelik çizilen kutu yanlış`);
  assert.equal(copyTable['Durum'], golden.copyMove.statusText, `${name}: kopyala-taşı durum satırı yanlış`);
  assert.equal(copyTable['Bölge çifti'], String(golden.copyMove.pairs), `${name}: kopyala-taşı bölge çifti yanlış`);
  assert.equal(copyTable['Çizilen kutu'], String(golden.copyMove.boxes), `${name}: kopyala-taşı çizilen kutu yanlış`);
  assert.equal(totalTable['Toplam bölge çifti'], String(golden.totalPairs), `${name}: toplam bölge çifti yanlış`);
  assert.equal(totalTable['Toplam çizilen kutu'], String(golden.totalBoxes), `${name}: toplam çizilen kutu yanlış`);
  assert.ok(!/akaze/i.test(panel.text), `${name}: ORB panelinde AKAZE referansı var`);

  // 4) Ayrıntı grupları: panel ile aynı sayılar
  const forgeryRows = await readTables(page, 'detail-forgery-rows');
  const copyRows = await readTables(page, 'detail-copy-move-rows');
  const totalRows = await readTables(page, 'detail-orb-total-rows');
  assert.ok(forgeryRows && forgeryRows.tables.length === 1, `${name}: forgery ayrıntı grubu okunamadı`);
  assert.ok(copyRows && copyRows.tables.length === 1, `${name}: kopyala-taşı ayrıntı grubu okunamadı`);
  assert.ok(totalRows && totalRows.tables.length === 1, `${name}: ORB toplam ayrıntı grubu okunamadı`);
  assert.equal(forgeryRows.tables[0]['Çizilen kutu'], String(golden.forgery.boxes), `${name}: ayrıntı forgery kutusu yanlış`);
  assert.equal(copyRows.tables[0]['Çizilen kutu'], String(golden.copyMove.boxes), `${name}: ayrıntı kopyala-taşı kutusu yanlış`);
  assert.equal(totalRows.tables[0]['Toplam çizilen kutu'], String(golden.totalBoxes), `${name}: ayrıntı toplam kutu yanlış`);

  // 5) Katman açıkken gerçekten çizilen kutular
  const layerOn = await page.evaluate(() => document.getElementById('t-orb').selected);
  assert.equal(layerOn, true, `${name}: ORB katmanı varsayılan olarak açık olmalı`);
  const expected = await checkDrawings(page, payload, golden, name);

  // 6) Katman kapat/aç: DOM korunmalı, yalnız görünürlük değişmeli
  await setLayer(page, 't-orb', false);
  await page.waitForFunction(() => document.getElementById('overlay').classList.contains('hide-orb'));
  const hidden = await readOverlay(page);
  assert.equal(hidden.boxes.length, golden.totalBoxes, `${name}: katman kapatılınca kutular DOM'dan silinmemeli`);
  assert.ok(hidden.boxes.every(box => box.display === 'none'), `${name}: katman kapalıyken kutu hâlâ görünür`);
  await setLayer(page, 't-orb', true);
  await page.waitForFunction(() => !document.getElementById('overlay').classList.contains('hide-orb'));
  const shown = await readOverlay(page);
  assert.equal(shown.boxes.length, golden.totalBoxes, `${name}: katman açılınca kutu sayısı değişti`);
  assert.ok(shown.boxes.every(box => box.display !== 'none'), `${name}: katman açıkken kutu görünmüyor`);

  // 7) AKAZE hiçbir yerde geçmiyor
  const body = await page.evaluate(() => document.body.innerText);
  assert.ok(!/akaze/i.test(body), `${name}: sayfada AKAZE metni var`);
  assert.ok(!/akaze/i.test(JSON.stringify(payload)), `${name}: API yanıtında AKAZE geçiyor`);

  // 8) Kanıt: ORB sekmesi açıkken görüntü + sayısal özet
  await page.evaluate(() => window.GorselIz.View.selectTab(4));
  await page.waitForSelector('#panel-orb', {state: 'visible'});
  const shot = path.join(EVIDENCE_DIR, `orb-${viewport.name}-${golden.key}.png`);
  await page.screenshot({path: shot, fullPage: true, animations: 'disabled'});
  const panelShot = path.join(EVIDENCE_DIR, `orb-panel-${viewport.name}-${golden.key}.png`);
  await page.locator('#panel-orb').screenshot({path: panelShot, animations: 'disabled'});

  const evidence = {
    viewport: {width: viewport.width, height: viewport.height},
    fixture: name,
    api: {
      analysis_size: payload.analysis_size,
      forgery: {status: payload.forgery.status, regions: (payload.forgery.regions || []).length},
      copy_move: {status: payload.copy_move.status, regions: (payload.copy_move.regions || []).length}
    },
    golden: {
      forgery_boxes: golden.forgery.boxes,
      copy_move_boxes: golden.copyMove.boxes,
      total_pairs: golden.totalPairs,
      total_boxes: golden.totalBoxes
    },
    ui: {
      summary_metric: metric,
      panel_tables: panel.tables,
      details: {
        forgery: forgeryRows.tables[0],
        copy_move: copyRows.tables[0],
        total: totalRows.tables[0]
      },
      drawn_boxes: shown.boxes.map(box => ({
        title: box.title,
        data_index: box.index,
        left: box.left,
        top: box.top,
        width: box.boxWidth,
        height: box.boxHeight
      })),
      expected_boxes: expected.map(box => ({
        title: box.title,
        left: Number(box.left.toFixed(3)),
        top: Number(box.top.toFixed(3)),
        width: Number(box.boxWidth.toFixed(3)),
        height: Number(box.boxHeight.toFixed(3))
      })),
      akaze_referenced: false
    },
    screenshot: path.relative(ROOT, shot).replace(/\\/g, '/'),
    panel_screenshot: path.relative(ROOT, panelShot).replace(/\\/g, '/'),
    result: 'pass'
  };
  fs.writeFileSync(
    path.join(EVIDENCE_DIR, `orb-${viewport.name}-${golden.key}.json`),
    `${JSON.stringify(evidence, null, 2)}\n`,
    'utf8');
  return evidence;
}

async function main() {
  fs.mkdirSync(EVIDENCE_DIR, {recursive: true});
  const {server, port} = await startFlask();
  const url = `http://127.0.0.1:${port}`;
  let browser = null;
  const errors = [];
  const cases = [];

  try {
    browser = await chromium.launch({channel: 'msedge'});
    for (const viewport of VIEWPORTS) {
      const context = await browser.newContext({
        viewport: {width: viewport.width, height: viewport.height},
        locale: 'tr-TR'
      });
      const page = await context.newPage();
      page.on('pageerror', error => errors.push(`${viewport.name}: ${error.message}`));
      page.on('console', message => {
        if (message.type() === 'error') errors.push(`${viewport.name}: console ${message.text()}`);
      });
      for (const name of Object.keys(GOLDEN)) {
        const evidence = await runCase(page, url, name, viewport);
        cases.push(evidence);
        process.stdout.write(
          `${viewport.name} · ${name}: forgery ${evidence.ui.panel_tables[0]['Çizilen kutu']} kutu, `
          + `kopyala-taşı ${evidence.ui.panel_tables[1]['Çizilen kutu']} kutu, `
          + `toplam ${evidence.ui.panel_tables[2]['Toplam çizilen kutu']} çizilen kutu, `
          + `çizilen DOM kutusu ${evidence.ui.drawn_boxes.length}, AKAZE yok\n`);
      }
      await context.close();
    }
    assert.deepEqual(errors, [], `Tarayıcı hataları: ${errors.join(' | ')}`);
    fs.writeFileSync(
      path.join(EVIDENCE_DIR, 'orb-summary.json'),
      `${JSON.stringify({
        generated_by: 'tests/check_orb_ui.cjs',
        viewports: VIEWPORTS.map(viewport => `${viewport.width}x${viewport.height}`),
        golden_count_source: 'yerel fixture sabitleri (API yanıtından türetilmez)',
        cases: cases.map(item => ({
          viewport: item.viewport,
          fixture: item.fixture,
          total_boxes: item.golden.total_boxes,
          drawn_boxes: item.ui.drawn_boxes.length,
          screenshot: item.screenshot,
          result: item.result
        })),
        browser_errors: errors
      }, null, 2)}\n`,
      'utf8');
    process.stdout.write(`ORB UI doğrulaması geçti. Kanıt: ${path.relative(ROOT, EVIDENCE_DIR).replace(/\\/g, '/')}\n`);
  } finally {
    if (browser) await browser.close();
    server.stdin.end();
    await once(server, 'exit').catch(() => {});
  }
}

main().catch(error => {
  process.stderr.write(`${error && error.stack ? error.stack : error}\n`);
  process.exitCode = 1;
});

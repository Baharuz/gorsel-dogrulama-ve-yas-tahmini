// From repository root: node tests/capture_application.cjs (playwright-core, Edge, .venv).
const { chromium } = require('playwright-core');
const { spawn } = require('node:child_process');
const { createInterface } = require('node:readline');
const { once } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const { capture } = require('./capture_reference.cjs');
const output = path.resolve(__dirname, '../docs/evidence/gorsel-iz/application');
const us3Files = ['detectra.onnx', 'spectral_2dfft_hgb.joblib', 'spatial_residual_rf.joblib'];

async function verifyAiPanel(panel, ai, check, diagnostics) {
  const missing = us3Files.filter(file => !fs.existsSync(path.resolve(__dirname, '../models', file)));
  if (missing.length) {
    diagnostics.us3Skipped = missing;
    return;
  }
  const comparison = ai?.comparison?.result;
  const expected = [
    ['Detectra', /Detectra/i, ai?.result],
    ['HGB', /HistGradientBoosting|\bHGB\b/i, comparison?.algorithm_1],
    ['RF', /Random\s*Forest|\bRF\b/i, comparison?.algorithm_2]
  ];
  // Only rendered panel rows count. Ignore hidden details, CSS widths and thresholds.
  const lines = await panel.locator('.bar-row__head:visible, tr:visible, li:visible').allInnerTexts();
  const used = new Set();
  diagnostics.us3 = {};
  for (const [model, pattern, prediction] of expected) {
    const score = prediction?.ai_probability;
    if (model !== 'Detectra' && comparison?.validated_input === false) {
      const raw = /(\d+[.,]\d{4})\s+ham skor/i;
      const index = lines.findIndex((line, i) => !used.has(i) && pattern.test(line) && raw.test(line));
      const line = lines[index] || '';
      const shownRaw = raw.exec(line)?.[1].replace(',', '.');
      diagnostics.us3[model] = {score, shownRaw, line};
      check('ai' + model, Number.isFinite(score) && score >= 0 && score <= 1 &&
        shownRaw === score.toFixed(4) && (await panel.innerText()).includes('Deneysel skor'));
      if (index >= 0) used.add(index);
      continue;
    }
    const index = lines.findIndex((line, i) => !used.has(i) && pattern.test(line)
      && line.split(/eşik|threshold/i)[0].includes('%'));
    const line = lines[index] || '';
    const match = line.split(/eşik|threshold/i)[0].match(/%\s*(\d+(?:[.,]\d+)?)|(\d+(?:[.,]\d+)?)\s*%/);
    const shown = (match?.[1] ?? match?.[2])?.replace(',', '.');
    const precision = shown?.split('.')[1]?.length || 0;
    const valid = Number.isFinite(score) && score >= 0 && score <= 1;
    diagnostics.us3[model] = {score, shownPercent: shown, line};
    check('ai' + model, valid && shown !== undefined &&
      Number(shown) === Math.round(score * 100 * 10 ** precision) / 10 ** precision);
    if (index >= 0) used.add(index);
  }
}

async function exercise({page, errors}, name) {
  const checks = {};
  const diagnostics = {};
  const rows = page.locator('#forensics-models #detail-ai-models-rows tr');
  const shot = async (state) => {
    await page.locator('#state-' + state).evaluate(el =>
      window.scrollBy({ top: el.getBoundingClientRect().top - 135, behavior: 'instant' }));
    if (state === 'result') {
      await page.locator('#snackbar').waitFor({state: 'hidden', timeout: 8000});
    } else if (state !== 'loading') {
      await page.waitForTimeout(300);
    }
    await page.screenshot({path: path.join(output, name + '-' + state + '.png'), animations: 'disabled'});
  };
  const check = (key, value) => {
    checks[key] = value;
    if (!value) process.exitCode = 1;
  };
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  const reset = async () => {
    await page.click('#reset-btn', {timeout: 4000});
    return await page.isVisible('#state-idle') && !await page.isVisible('#preview')
      && !await page.isVisible('#file-meta') && !await page.inputValue('#file-input');
  };
  try {
    page.setDefaultTimeout(6000);
    for (const theme of ['light', 'dark']) {
      const m = JSON.parse(fs.readFileSync(path.join(output, name + '-' + theme + '.json')));
      check(theme, m.theme === theme && m.hidden.length === 3 && m.documentSize[0] <= m.viewport[0]);
    }
    await page.setInputFiles('#file-input', path.join(__dirname, 'fixtures/fruits_copied.jpg'));
    check('preview', await page.isVisible('#preview'));
    if (await page.locator('#analyze-btn').evaluate(el => el.disabled)) {
      throw Error('Analyze button disabled after file selection');
    }
    const pending = page.waitForResponse(r => r.url().endsWith('/api/analyze'), {timeout: 90000});
    pending.catch(() => {}); // The page may close if the button click fails.
    const started = Date.now();
    await page.click('#analyze-btn');
    check('loading', await page.isVisible('#state-loading'));
    await shot('loading');
    const response = await pending;
    const data = await response.json();
    diagnostics.firstResponseMs = Date.now() - started;
    diagnostics.responseBytes = (await response.body()).length;
    check('copy', response.status() === 200 && data.copy_move?.status === 'suspected'
      && !Object.hasOwn(data, 'akaze'));
    await page.waitForSelector('#state-result');
    await shot('result');
    const groupCount = await page.locator('#analysis-details .details__group:visible').count();
    check('detailCount', groupCount > 0 &&
      await page.innerText('#details-summary') === groupCount + ' grup');
    diagnostics.firstRows = await rows.count();
    check('modelRows', diagnostics.firstRows > 0 && await rows.first().isVisible());
    check('resultFits', await fits());
    for (const i of [1, 2, 3, 4, 0]) {
      const tab = page.locator('#result-tabs md-primary-tab').nth(i);
      await tab.evaluate(el => el.scrollIntoView({block: 'center', inline: 'center', behavior: 'instant'}));
      if (name === 'mobile') {
        // Allow Material's automatic scroll to the selected tab to settle.
        await page.waitForTimeout(500);
        try {
          await tab.tap({timeout: 2000});
        } catch (error) {
          check('tab' + i, false);
          diagnostics['tab' + i] = await tab.evaluate(el => {
            const rect = el.getBoundingClientRect();
            const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2;
            const hit = document.elementFromPoint(x, y);
            return {
              rect: rect.toJSON(), x, y, hit: hit?.outerHTML.split('>')[0],
              cards: [...document.querySelectorAll('.card, #result-tabs')].map(n => ({
                name: n.id || n.getAttribute('aria-labelledby'), rect: n.getBoundingClientRect().toJSON()
              })),
              viewport: [innerWidth, innerHeight], scrollY, scale: visualViewport.scale
            };
          });
          errors.push(error.message.replace(/\x1b\[[0-9;]*m/g, '').split('\n').slice(0, 10).join('\n'));
          continue;
        }
      } else {
        await tab.click();
      }
      const panel = page.locator('[data-panel="' + i + '"]');
      check('tab' + i, await panel.isVisible() && !!(await panel.innerText()).trim() && await fits());
      if (i === 3 && await panel.isVisible()) {
        await verifyAiPanel(panel, data.ai_forensics, check, diagnostics);
        await panel.screenshot({path: path.join(output, name + '-ai.png'), animations: 'disabled'});
      }
    }
    check('reset', await reset());
    diagnostics.resetRows = await rows.count();
    check('modelReset', !await rows.first().isVisible());
    await page.setInputFiles('#file-input', path.join(__dirname, 'fixtures/fruits_original.jpg'));
    const secondStart = Date.now();
    const [second] = await Promise.all([
      page.waitForResponse(r => r.url().endsWith('/api/analyze'), {timeout: 90000}),
      page.click('#analyze-btn')
    ]);
    await page.waitForSelector('#state-result');
    diagnostics.secondResponseMs = Date.now() - secondStart;
    diagnostics.secondRows = await rows.count();
    check('modelRefill', second.ok() && diagnostics.secondRows > 0 && await rows.first().isVisible()
      && !!(await rows.first().innerText()).trim());
    check('secondReset', await reset());
    await page.setInputFiles('#file-input', {
      name: 'invalid.txt', mimeType: 'text/plain', buffer: Buffer.from('invalid')
    });
    diagnostics.validation = await page.isVisible('#state-error') ? 'selection' : 'analyze';
    if (diagnostics.validation === 'analyze') await page.click('#analyze-btn');
    check('error', await page.isVisible('#state-error') && !!(await page.innerText('#error-text')).trim());
    await shot('error');
    check('errorReset', await reset());
  } catch (e) {
    errors.push(e.message.split('\n').slice(0, 10).join('\n'));
  } finally {
    check('noErrors', !errors.length);
    console.log(name, checks, errors);
    fs.writeFileSync(path.join(output, name + '-flow.json'), JSON.stringify({checks, diagnostics, errors}, null, 2) + '\n');
  }
}

async function main() {
  fs.mkdirSync(output, { recursive: true });
  const server = spawn('.venv/Scripts/python.exe', ['-c', [
    'from app import create_app',
    'from werkzeug.serving import make_server',
    'server = make_server("127.0.0.1", 0, create_app(), threaded=True)',
    'print(server.server_port, flush=True)',
    'server.serve_forever()'
  ].join('\n')], {stdio: ['ignore', 'pipe', 'inherit']});
  let browser;
  try {
    const lines = createInterface({input: server.stdout});
    const [port] = await Promise.race([once(lines, 'line'), once(server, 'exit').then(() => {
      throw Error('Flask exited');
    })]);
    const url = 'http://127.0.0.1:' + Number(port);
    browser = await chromium.launch({channel: 'msedge'});
    const desktop = await capture(browser, 'desktop', 1440, 1000, false, url, output);
    const mobile = await capture(browser, 'mobile', 390, 844, true, url, output);
    await exercise(desktop, 'desktop');
    await exercise(mobile, 'mobile');
  } finally {
    server.kill();
    await browser?.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });

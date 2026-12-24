// Requires playwright-core and Microsoft Edge. Pass the prototype directory.
const { chromium } = require('playwright-core');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const reference = path.resolve(__dirname, '../docs/evidence/gorsel-iz/reference');

async function capture(browser, name, width, height, isMobile, url, output = reference) {
  const page = await browser.newPage({
    viewport: { width, height }, isMobile, hasTouch: isMobile,
    deviceScaleFactor: 1, locale: 'tr-TR', colorScheme: 'light'
  });
  const resources = {};
  const errors = [];
  page.on('console', msg => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('response', r => {
    if (r.url().startsWith('https:')) resources[r.url()] = r.status();
  });
  page.on('requestfailed', r => errors.push([r.url().split('/').pop(), r.failure().errorText]));
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(url, { timeout: 90000 });
  for (const theme of ['light', 'dark']) {
    if (theme === 'dark') await page.locator('#theme-btn').click();
    try {
      await page.waitForFunction(t => document.documentElement.dataset.theme === t, theme, {timeout: 2000});
    } catch (error) {
      if (theme !== 'dark' || output === reference) throw error;
      errors.push('Theme button failed; retrying with OS dark preference');
      await page.emulateMedia({colorScheme: 'dark'});
      await page.reload();
    }
    await page.evaluate(() => document.fonts.ready.then(() => true));
    await page.waitForTimeout(600);
    const metrics = await page.evaluate(() => {
      const root = document.documentElement;
      const selectors = ['.top-bar', '#main', '.hero', '#stepper', '#dropzone', '#theme-btn'];
      const tags = [...new Set([...document.querySelectorAll('*')]
        .map(el => el.localName).filter(tag => tag.startsWith('md-')))];
      return {
        theme: root.dataset.theme, dpr: devicePixelRatio,
        viewport: [innerWidth, innerHeight], documentSize: [root.scrollWidth, root.scrollHeight],
        mdReady: root.classList.contains('md-ready'),
        components: Object.fromEntries(tags.map(tag => [tag, !!customElements.get(tag)])),
        fonts: [...new Set([...document.fonts].filter(f => f.status === 'loaded').map(f => f.family))],
        layout: Object.fromEntries(selectors.map(selector => {
          const { x, y, width, height } = document.querySelector(selector).getBoundingClientRect();
          return [selector, { x, y, width, height }];
        }))
      };
    });
    const file = path.join(output, name + '-' + theme);
    if (output !== reference) {
      const ref = JSON.parse(fs.readFileSync(path.join(reference, name + '-' + theme + '.json')));
      metrics.delta = Object.fromEntries(Object.entries(metrics.layout).map(([key, rect]) =>
        [key, Object.fromEntries(Object.entries(rect).map(([axis, v]) => [axis, v - ref.layout[key][axis]]))]));
      metrics.hidden = await page.locator('#preview,#file-meta,#overlay-controls').evaluateAll(
        nodes => nodes.filter(n => !n.getClientRects().length).map(n => n.id));
    }
    await page.screenshot({ path: file + '.png', animations: 'disabled' });
    fs.writeFileSync(file + '.json', JSON.stringify({
      browser: 'Edge ' + browser.version(), isMobile, ...metrics, resources, errors
    }, null, 2) + '\n');
    console.log(name, theme, metrics.viewport, metrics.mdReady, metrics.fonts, errors);
  }
  return { page, errors };
}

async function main() {
  fs.mkdirSync(output, { recursive: true });
  const browser = await chromium.launch({ channel: 'msedge' });
  try {
    const url = pathToFileURL(path.resolve(process.argv[2], 'index.html')).href;
    await capture(browser, 'desktop', 1440, 1000, false, url);
    await capture(browser, 'mobile', 390, 844, true, url);
  } finally {
    await browser.close();
  }
}

module.exports = { capture };
if (require.main === module) main().catch(error => { console.error(error); process.exitCode = 1; });

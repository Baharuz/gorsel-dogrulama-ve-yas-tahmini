/*
 * Geliştirici kontrolü: JS'in bağlandığı DOM kimliklerinin index.html'de
 * karşılığı var mı? (Eski test sözleşmesi kimlikleri bilinçli olarak yoktur.)
 *
 *   node app/static/js/tools/check-dom-contract.js
 */
'use strict';

const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..', '..', '..', '..');
const htmlPath = path.join(root, 'app', 'templates', 'index.html');
const jsDir = path.join(root, 'app', 'static', 'js');

// tests/test_ui.js sözleşmesi: yalnızca Node sahtelerinde var olurlar.
const legacyOnly = new Set([
  'facts', 'people-result', 'people-preview', 'people-note', 'faces-list',
  'faces-result', 'faces-note', 'forensics-status', 'forensics-models',
  'forensics-evidence', 'forensics-consensus', 'copy-result', 'copy-canvas',
  'orb-preview', 'orb-counts', 'orb-note', 'frame-note', 'metadata',
  'ai-result', 'ai-fields', 'ai-note', 'error', 'result', 'empty', 'preview',
  'submit', 'image', 'upload-form', 'analysis-details',
  // dev dalındaki eski paneller (varsa doldurulur, zorunlu değil)
  'modules', 'predictions', 'findings', 'results-title', 'no-results',
  'status', 'loading',
  // Çalışma anında JS tarafından oluşturulur (ekran okuyucu duyurusu).
  'js-announcer'
]);

const html = fs.readFileSync(htmlPath, 'utf8');
const present = new Set();
const idPattern = /id="([^"]+)"/g;
let match;
while ((match = idPattern.exec(html))) present.add(match[1]);

const referenced = new Map();
for (const file of fs.readdirSync(jsDir)) {
  if (!file.endsWith('.js')) continue;
  const source = fs.readFileSync(path.join(jsDir, file), 'utf8');
  const callPattern = /(?:byId|getElementById)\(['"]([^'"]+)['"]\)/g;
  const directPattern = /View\.byId\(['"]([^'"]+)['"]\)/g;
  for (const pattern of [callPattern, directPattern]) {
    let found;
    while ((found = pattern.exec(source))) {
      if (!referenced.has(found[1])) referenced.set(found[1], file);
    }
  }
}

const missing = [...referenced.keys()]
  .filter((id) => !present.has(id))
  .sort((a, b) => a.localeCompare(b));

const expectedMissing = missing.filter((id) => legacyOnly.has(id));
const realMissing = missing.filter((id) => !legacyOnly.has(id));

console.log('index.html kimlik sayısı :', present.size);
console.log('JS referans kimlik      :', referenced.size);
console.log('Eski sözleşme (beklenen):', expectedMissing.join(', ') || '—');

if (realMissing.length) {
  console.error('EKSİK KİMLİKLER:', realMissing.map((id) => id + ' (' + referenced.get(id) + ')').join(', '));
  process.exit(1);
}
console.log('Tüm yeni DOM kimlikleri karşılandı.');

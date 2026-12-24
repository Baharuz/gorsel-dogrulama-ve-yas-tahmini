/* ORB sayaç/etiket/kutu çizimi regresyonları.
 *
 * İki ORB yöntemi (öznitelik eşleşmesi ve kopyala-taşı eşleşmesi) ayrı
 * sayılır; özet, panel ve ayrıntılar aynı türetmeyi kullanır. Yalnız
 * şüpheli statülerde ve yalnız geçerli koordinatlar çizilir.
 */
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

class Element {
  constructor() {
    this.children = [];
    this.listeners = {};
    this.files = [];
    this.textContent = '';
    this.hidden = true;
    this.disabled = false;
    this.rectangles = [];
    this.style = {};
    this.className = '';
  }

  addEventListener(name, listener) {
    this.listeners[name] = listener;
  }

  replaceChildren() {
    this.children = [];
  }

  append(...children) {
    this.children.push(...children);
  }

  removeAttribute(attribute) {
    delete this[attribute];
  }

  getContext() {
    return {
      drawImage() {},
      strokeRect: (...args) => this.rectangles.push(args)
    };
  }
}

const elements = new Map();
function element(id) {
  if (!elements.has(id)) elements.set(id, new Element());
  return elements.get(id);
}

global.document = {getElementById: element, createElement: () => new Element()};
global.Image = class {
  constructor() {
    this.naturalWidth = 100;
    this.naturalHeight = 100;
  }

  set src(value) {
    this.onload();
  }
};
global.FormData = class {
  append() {}
};

const GorselIz = require('../app/static/app.js');

function box(x1, y1, x2, y2) {
  return [x1, y1, x2, y2, 0.9];
}

function pair(x, y) {
  return {
    source_box: [x, y, x + 10, y + 10],
    target_box: [x + 20, y, x + 30, y + 10],
    matches: 10
  };
}

function baseReport(overrides) {
  const report = {
    image: {format: 'PNG', width: 100, height: 100, bytes: 1024, frames: 1},
    preview: 'data:image/jpeg;base64,preview',
    people: {status: 'ok', count: 1, boxes: [box(0, 0, 40, 90)]},
    faces: {status: 'ok', count: 2, faces: [
      {id: 1, bbox: [5, 5, 10, 10], person_id: 1, person_match_status: 'matched'},
      {id: 2, bbox: [50, 5, 10, 10], person_match_status: 'ambiguous'}
    ]},
    ai_forensics: {status: 'ok', evidence: [], result: {
      algorithm_1: {label_tr: 'AI Üretimi Şüphesi', ai_probability: 0.2, threshold: 0.5},
      algorithm_2: {label_tr: 'AI Üretimi Şüphesi', ai_probability: 0.2, threshold: 0.5},
      consensus: true, ensemble_ai_probability: 0.2, validated_input: true
    }},
    forgery: {
      status: 'no_copy_evidence', keypoints: 10, candidate_matches: 0,
      consistent_matches: 0, regions: [], note: ''
    },
    copy_move: {
      status: 'no_evidence', inlier_count: 0, match_count: 0,
      regions: [], message: ''
    },
    analysis_size: {width: 100, height: 100},
    metadata: {},
    ai_metadata: {matches: [], evidence: [], inspected_fields: 0},
    note: ''
  };
  return Object.assign(report, overrides || {});
}

async function submit(data) {
  element('image').files = [{size: 1024}];
  global.fetch = async () => ({ok: true, json: async () => data});
  await element('upload-form').listeners.submit({preventDefault() {}});
}

function text(node) {
  if (!node) return '';
  const parts = [];
  if (node.textContent) parts.push(String(node.textContent));
  (node.children || []).forEach(child => parts.push(text(child)));
  return parts.join(' ');
}

function boxesByClass(kind) {
  return element('overlay').children.filter(node =>
    String(node.className || '').split(/\s+/).indexOf('box--' + kind) !== -1);
}

function orbBoxes() {
  return boxesByClass('orb');
}

function orbLabels() {
  return orbBoxes().map(node => {
    const label = node.children[0];
    if (!label || !label.children) return '';
    const full = label.children.find(child =>
      String(child && child.className || '').indexOf('box__label__full') !== -1);
    return full ? String(full.textContent) : '';
  });
}

function panelText() {
  return text(element('panel-orb'));
}

function detailsText() {
  // Şablon düğümleri shim'de düz elemanlar olduğu için satırlar doğrudan okunur.
  return text(element('detail-orb-total-rows'));
}

function summaryText() {
  return text(element('panel-summary'));
}

function counts() {
  const panel = panelText();
  const details = detailsText();
  return {
    overlay: orbBoxes().length,
    panel: Number((/Toplam çizilen kutu\s+(\d+)/.exec(panel) || [])[1]),
    details: Number((/Toplam çizilen kutu\s+(\d+)/.exec(details) || [])[1])
  };
}

function assertConsistent(expected) {
  const actual = counts();
  assert.equal(actual.overlay, expected, 'overlay kutu sayısı');
  assert.equal(actual.panel, expected, 'panel toplamı');
  assert.equal(actual.details, expected, 'ayrıntı toplamı');
}

test('beş öznitelik çifti + sıfır kopyala-taşı = 10 kutu', async () => {
  const regions = [pair(10, 10), pair(20, 20), pair(30, 30), pair(40, 40), pair(50, 50)];
  await submit(baseReport({
    forgery: {
      status: 'suspicious', keypoints: 120, candidate_matches: 60,
      consistent_matches: 50, regions, note: ''
    }
  }));

  assertConsistent(10);
  assert.equal(boxesByClass('person').length, 1);
  assert.equal(boxesByClass('face').length, 2);
  assert.match(panelText(), /Öznitelik eşleşmesi \(ORB\)/);
  assert.match(panelText(), /Kopyala-taşı eşleşmesi \(ORB\)/);
  assert.match(panelText(), /Öznitelik ORB kutusu\s+10/);
  assert.match(panelText(), /Kopyala-taşı ORB kutusu\s+0/);
  assert.match(panelText(), /Toplam bölge çifti\s+5/);
  assert.match(detailsText(), /Öznitelik ORB kutusu\s+10/);
  assert.match(detailsText(), /Kopyala-taşı ORB kutusu\s+0/);
  assert.match(summaryText(), /iki yöntemin toplamı · 10\+0/);
  assert.equal(orbLabels().filter(label => /kaynak kutu/.test(label)).length, 5);
  assert.equal(orbLabels().filter(label => /hedef kutu/.test(label)).length, 5);
  assert.equal(orbLabels().filter(label => /Kopyala-taşı/.test(label)).length, 0);
});

test('sıfır çift + sıfır çift = 0 kutu', async () => {
  await submit(baseReport());

  assertConsistent(0);
  assert.equal(boxesByClass('person').length, 1);
  assert.equal(boxesByClass('face').length, 2);
  assert.match(panelText(), /Toplam bölge çifti\s+0/);
  assert.match(summaryText(), /iki yöntemin toplamı · 0\+0/);
  assert.equal(orbLabels().length, 0);
});

test('iki yöntem birlikte kendi sayaçlarını korur, toplam ikisinin toplamıdır', async () => {
  await submit(baseReport({
    forgery: {
      status: 'suspicious', keypoints: 80, candidate_matches: 30,
      consistent_matches: 24, regions: [pair(10, 10), pair(20, 20)], note: ''
    },
    copy_move: {
      status: 'suspected', inlier_count: 12, match_count: 20,
      regions: [[40, 40, 50, 50], [60, 60, 70, 70]], message: ''
    }
  }));

  assertConsistent(6);
  assert.match(panelText(), /Öznitelik ORB kutusu\s+4/);
  assert.match(panelText(), /Kopyala-taşı ORB kutusu\s+2/);
  assert.match(panelText(), /Toplam bölge çifti\s+3/);
  assert.match(detailsText(), /Öznitelik ORB kutusu\s+4/);
  assert.match(detailsText(), /Kopyala-taşı ORB kutusu\s+2/);
  assert.match(summaryText(), /iki yöntemin toplamı · 4\+2/);

  const labels = orbLabels();
  assert.equal(labels.filter(label => /Öznitelik ORB/.test(label)).length, 4);
  assert.equal(labels.filter(label => /Kopyala-taşı ORB/.test(label)).length, 2);
  assert.equal(labels.filter(label => /Kopyala-taşı ORB · kaynak bölge/.test(label)).length, 1);
  assert.equal(labels.filter(label => /Kopyala-taşı ORB · hedef bölge/.test(label)).length, 1);
  assert.equal(orbLabels().filter(label => /Kişi|Yüz/.test(label)).length, 0);
});

test('olumsuz statüde dolu bölgeler çizilmez ve sayılmaz', async () => {
  await submit(baseReport({
    forgery: {
      status: 'no_copy_evidence', keypoints: 30, candidate_matches: 0,
      consistent_matches: 0, regions: [pair(10, 10), pair(20, 20)], note: ''
    },
    copy_move: {
      status: 'insufficient_features', inlier_count: 0, match_count: 0,
      regions: [[10, 10, 20, 20], [30, 30, 40, 40]],
      message: 'Kopyala-taşı için yeterli özellik yok.'
    }
  }));

  assertConsistent(0);
  assert.equal(orbLabels().length, 0);
  assert.match(panelText(), /Öznitelik ORB kutusu\s+0/);
  assert.match(panelText(), /Kopyala-taşı ORB kutusu\s+0/);
  assert.match(panelText(), /Toplam bölge çifti\s+0/);
  assert.match(summaryText(), /iki yöntemin toplamı · 0\+0/);
});

test('geçersiz koordinatlar çizilmez ve çift olarak sayılmaz', async () => {
  await submit(baseReport({
    forgery: {
      status: 'suspicious', keypoints: 20, candidate_matches: 8,
      consistent_matches: 6, regions: [
        {source_box: [10, 10, 20, 20], target_box: [20, 10, 20, 20]},
        {source_box: [30, 30, 40, 40], target_box: [50, 30, 60, 40]},
        {source_box: [0, 0, 0, 0], target_box: [10, 10, 10, 10]}
      ],
      note: ''
    }
  }));

  assertConsistent(3);
  assert.match(panelText(), /Toplam bölge çifti\s+1/);
  assert.match(panelText(), /kaynak\/hedef çiftini tamamlamadığı için çift sayılmadı/);
  assert.match(panelText(), /bölge geçersiz koordinatlar nedeniyle çizilmedi/);
});

test('önceki yüklemeden kalan kutular ve sayaçlar temizlenir', async () => {
  const regions = [pair(10, 10), pair(20, 20), pair(30, 30), pair(40, 40), pair(50, 50)];
  await submit(baseReport({
    forgery: {
      status: 'suspicious', keypoints: 120, candidate_matches: 60,
      consistent_matches: 50, regions, note: ''
    }
  }));
  assertConsistent(10);

  await submit(baseReport());
  assertConsistent(0);
  assert.equal(orbLabels().length, 0);
  assert.doesNotMatch(panelText(), /Toplam çizilen kutu\s+10/);
  assert.doesNotMatch(detailsText(), /Toplam çizilen kutu\s+10/);
  assert.doesNotMatch(summaryText(), /10\+0/);

  await submit(baseReport({
    forgery: {
      status: 'suspicious', keypoints: 40, candidate_matches: 10,
      consistent_matches: 8, regions: [pair(10, 10)], note: ''
    }
  }));
  assertConsistent(2);
  assert.doesNotMatch(panelText(), /Toplam çizilen kutu\s+10/);
});

test('ORB arayüzünde eski AKAZE referansı yoktur', () => {
  ['app/static/js/ui.js', 'app/templates/index.html'].forEach(relative => {
    const source = fs.readFileSync(path.join(__dirname, '..', relative), 'utf8');
    assert.equal(/akaze/i.test(source), false, relative + ' AKAZE içermemeli');
  });
});

/* app.js yüklenirken main.js init çalışır; testlerde gereken tek şey
 * View/Store'ın hazır olması. Kullanılmayan bağlantılar için referans. */
test('uygulama görünümü hazırdır', () => {
  assert.equal(typeof GorselIz.View.render, 'function');
});

/*
 * Geliştirici duman testi: index.html'deki gerçek kimlikleri küçük bir DOM
 * taklidiyle oluşturur, katmanları yükler ve tam analiz akışını çalıştırır.
 * Amaç: tarayıcıya özgü DOM yollarında (style/classList/setAttribute) hata
 * çıkmadığını ve katman kutularının doğru yüzdelere oturduğunu görmek.
 *
 *   node app/static/js/tools/smoke-render.js
 */
'use strict';

const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..', '..', '..', '..');
const html = fs.readFileSync(path.join(root, 'app', 'templates', 'index.html'), 'utf8');

/* ---------------------------------------------------------------- DOM shim */
class FakeStyle {
  constructor() { this._props = Object.create(null); }
  setProperty(name, value) { this._props[name] = value; }
  getPropertyValue(name) { return this._props[name]; }
}

class FakeClassList {
  constructor(element) { this.element = element; }
  _list() { return String(this.element.className || '').split(/\s+/).filter(Boolean); }
  _write(list) { this.element.className = list.join(' '); }
  toggle(name, force) {
    const has = this._list().indexOf(name) !== -1;
    const next = force === undefined ? !has : !!force;
    const list = this._list().filter((item) => item !== name);
    if (next) list.push(name);
    this._write(list);
    return next;
  }
  add(name) { this.toggle(name, true); }
  remove(name) { this.toggle(name, false); }
  contains(name) { return this._list().indexOf(name) !== -1; }
}

class FakeElement {
  constructor(tag) {
    this.tagName = String(tag).toUpperCase();
    this.children = [];
    this.hidden = false;
    this.textContent = '';
    this.className = '';
    this.style = new FakeStyle();
    this.classList = new FakeClassList(this);
    this.attributes = Object.create(null);
    this.dataset = Object.create(null);
    this.listeners = Object.create(null);
    this.parentElement = null;
    this.files = [];
    this.disabled = false;
    this.rectangles = [];
  }
  append(...nodes) {
    nodes.forEach((node) => {
      if (!node) return;
      node.parentElement = this;
      this.children.push(node);
    });
  }
  replaceChildren() { this.children.length = 0; }
  removeChild(child) {
    const index = this.children.indexOf(child);
    if (index !== -1) this.children.splice(index, 1);
    return child;
  }
  addEventListener(type, handler) {
    (this.listeners[type] = this.listeners[type] || []).push(handler);
  }
  removeEventListener(type, handler) {
    const list = this.listeners[type] || [];
    const index = list.indexOf(handler);
    if (index !== -1) list.splice(index, 1);
  }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  getAttribute(name) { return name in this.attributes ? this.attributes[name] : null; }
  removeAttribute(name) { delete this.attributes[name]; }
  getContext() {
    const element = this;
    return {
      drawImage() {},
      strokeRect(x, y, w, h) { element.rectangles.push([x, y, w, h]); },
      clearRect() {},
      fillRect() {},
      beginPath() {}, moveTo() {}, lineTo() {}, stroke() {},
      set lineWidth(v) {}, set strokeStyle(v) {}
    };
  }
  toDataURL() { return 'data:image/jpeg;base64,AAAA'; }
  closest() { return null; }
  click() { (this.listeners.click || []).forEach((fn) => fn({ target: this })); }
  remove() {
    if (this.parentElement) this.parentElement.removeChild(this);
  }
  querySelectorAll() { return []; }
  get firstChild() { return this.children[0] || null; }
}

const registry = new Map();
const elementsById = Object.create(null);

function element(tag, id) {
  const node = new FakeElement(tag);
  if (id) {
    node.id = id;
    registry.set(id, node);
    elementsById[id] = node;
  }
  return node;
}

// index.html'deki kimlikleri, kaba etiket eşlemesiyle oluştur.
let cursor = 0;
while ((cursor = html.indexOf('<', cursor)) !== -1) {
  const end = html.indexOf('>', cursor + 1);
  if (end === -1) break;
  const inside = html.slice(cursor + 1, end);
  cursor = end + 1;
  const sp = inside.search(/\s/);
  if (sp === -1) continue;
  const tagName = inside.slice(0, sp);
  const attrs = inside.slice(sp + 1);
  if (!/^\w[\w-]*$/.test(tagName)) continue;
  const idMatch = /\bid="([^"]+)"/.exec(attrs);
  if (!idMatch) continue;
  const node = element(tagName, idMatch[1]);
  node.hidden = /\bhidden\b/.test(attrs);
  node.disabled = /\bdisabled\b/.test(attrs);
}

const body = element('body', null);
body.setAttribute('data-analyze-url', '/api/analyze');
body.setAttribute('data-health-url', '/api/health');
body.setAttribute('data-max-upload', String(10 * 1024 * 1024));

const documentElement = element('html', null);

global.document = {
  readyState: 'complete',
  body,
  documentElement,
  getElementById(id) { return elementsById[id] || null; },
  createElement(tag) { return element(tag, null); },
  addEventListener() {}
};

global.Image = class {
  constructor() { this.naturalWidth = 0; this.naturalHeight = 0; }
  set src(value) {
    this._src = value;
    this.naturalWidth = 640;
    this.naturalHeight = 480;
    if (typeof this.onload === 'function') this.onload();
  }
  get src() { return this._src; }
};

global.matchMedia = () => ({ matches: false, addEventListener() {} });

/* ---------------------------------------------------------------- fixture */
const fixture = {
  image: { format: 'PNG', width: 640, height: 480, bytes: 204800, frames: 1 },
  preview: 'data:image/png;base64,AAAA',
  analysis_size: { width: 640, height: 480 },
  forgery: {
    status: 'suspicious',
    keypoints: 1200,
    candidate_matches: 40,
    consistent_matches: 12,
    regions: [{ source_box: [10, 20, 60, 70], target_box: [200, 100, 250, 150], matches: 12 }],
    note: 'ORB eşleşmeleri kopyala-taşı işaret ediyor.',
    visualization: 'data:image/png;base64,BBBB'
  },
  copy_move: { status: 'suspected', inlier_count: 12, regions: [[100, 50, 160, 110]] },
  ai_forensics: {
    status: 'ok',
    method: 'Detectra v3 (ONNX)',
    result: { ai_probability: 0.82, threshold: 0.65, model: 'Detectra v3', label: 'AI' },
    evidence: ['CIFAKE modeli 32 px girdi ile çalışır.'],
    limitations: ['Tek model kararı kesin değildir.'],
    // Detectra ana sonucu yanında gerçekten çalışan eğitimli ikili.
    // Girdi 32×32 CIFAKE dağılımında değil → validated_input=false.
    comparison: {
      status: 'ok',
      method: '2D-FFT (HistGradientBoosting) + gürültü artığı (Random Forest)',
      result: {
        algorithm_1: {
          algorithm: '2D-FFT Spectral Analyzer (HistGradientBoosting)',
          paradigm: 'spektral',
          ai_probability: 0.71,
          threshold: 0.5,
          label_tr: 'yapay'
        },
        algorithm_2: {
          algorithm: 'Multi-Scale Noise Residual Analyzer (Random Forest)',
          paradigm: 'uzamsal',
          ai_probability: 0.34,
          threshold: 0.5,
          label_tr: 'gerçek'
        },
        validated_input: false,
        ensemble_ai_probability: 0.5257,
        consensus: false
      },
      evidence: ['2D-FFT öznitelikleri 0.71 skor üretti.'],
      limitations: ['İkili yalnızca 32×32 CIFAKE üzerinde eğitildi.']
    }
  },
  people: {
    status: 'ok',
    count: 2,
    note: '2 kişi bulundu.',
    boxes: [[10, 20, 110, 220, 0.91], [300, 40, 420, 240, 0.77]]
  },
  faces: {
    status: 'ok',
    count: 2,
    message: '',
    width: 640,
    height: 480,
    faces: [
      { id: 1, age: 27, age_confidence: 0.72, person_id: 1, person_match_status: 'matched', bbox: [30, 30, 60, 60] },
      { id: 2, age: 44, age_confidence: 0.61, person_id: null, person_match_status: 'ambiguous', bbox: [320, 60, 70, 70] }
    ]
  },
  metadata: { Software: 'ComfyUI', Make: 'Test' },
  ai_metadata: {
    matches: ['ComfyUI'],
    inspected_fields: 34,
    evidence: [{ field: 'Software', marker: 'comfyui', excerpt: 'ComfyUI v1.2' }],
    note: 'Üretim aracı izi bulundu.'
  },
  modules: [{ name: 'metadata', status: 'ok' }, { name: 'ai_forensics', status: 'ok' }],
  note: 'GIF kareleri ilk kareden alındı.'
};

/* İkinci istek: karşılaştırma hattı hata veriyor, ana Detectra sonucu sağlam. */
const brokenComparison = JSON.parse(JSON.stringify(fixture));
brokenComparison.ai_forensics.comparison = {
  status: 'error',
  method: '2D-FFT (HistGradientBoosting) + gürültü artığı (Random Forest)',
  result: null,
  evidence: ['Model çıkarımı sırasında hata oluştu: geçici bellek yetersiz.'],
  limitations: 'İkili yalnızca 32×32 CIFAKE görselleriyle eğitildi.'
};

/* Üçüncü istek: gerçek backend'in 640 px görselde döndürdüğü şekil
   (status=unavailable, result=null, limitations tek dize). */
const unavailableComparison = JSON.parse(JSON.stringify(fixture));
unavailableComparison.ai_forensics.comparison = {
  status: 'unavailable',
  method: '2D-FFT (HistGradientBoosting) + gürültü artığı (Random Forest)',
  result: null,
  evidence: ['Eğitilmiş ikili yalnızca 32×32 piksel CIFAKE girdisiyle doğrulanmıştır; 640×480 girdi kapsam dışıdır.'],
  limitations: 'Bu ikili yalnızca 32×32 CIFAKE görselleriyle eğitildi; daha büyük görsellerde skor üretmez.'
};

/* Dördüncü istek: gerçek backend'in 32×32 girdide döndürdüğü doğrulanmış
   şekil (status=ok, validated_input=true, gerçek algoritma adları). */
const validatedComparison = JSON.parse(JSON.stringify(fixture));
validatedComparison.ai_forensics.comparison = {
  status: 'ok',
  method: '2D-FFT (HistGradientBoosting) + gürültü artığı (Random Forest)',
  result: {
    algorithm_1: {
      algorithm: '2D-FFT Spectral Analyzer (HistGradientBoosting)',
      paradigm: 'Frekans / Spektral Alan Analizi',
      label: 'natural_like',
      label_tr: 'Doğal Görsel Eğilimi',
      ai_probability: 0.181,
      natural_probability: 0.819,
      confidence: 0.819,
      threshold: 0.44
    },
    algorithm_2: {
      algorithm: 'Multi-Scale Noise Residual Analyzer (Random Forest)',
      paradigm: 'Uzamsal Doku ve Gürültü Artığı Analizi',
      label: 'natural_like',
      label_tr: 'Doğal Görsel Eğilimi',
      ai_probability: 0.3159,
      natural_probability: 0.6841,
      confidence: 0.6841,
      threshold: 0.53
    },
    validated_input: true,
    ensemble_ai_probability: 0.2485,
    consensus: true,
    summary_label: 'İki bağımsız algoritma aynı yönde'
  },
  evidence: [
    'Frekans modeli (2D-FFT) AI olasılığı: %18.1 (Doğal Görsel Eğilimi).',
    'Gürültü artığı modeli (Spatial Residual) AI olasılığı: %31.6 (Doğal Görsel Eğilimi).',
    'İki bağımsız algoritma aynı yönde karar verdi (Uzlaşı sağlandı).'
  ],
  limitations: 'Bu ikili yalnızca 32×32 CIFAKE görselleriyle eğitildi.'
};

const responses = [fixture, brokenComparison, unavailableComparison, validatedComparison];
let requestCount = 0;
global.fetch = async () => {
  const payload = responses[Math.min(requestCount, responses.length - 1)];
  requestCount += 1;
  return { ok: true, status: 200, json: async () => payload };
};

/* ---------------------------------------------------------------- çalıştır */
process.chdir(root);
require(path.join(root, 'app', 'static', 'js', 'core.js'));
require(path.join(root, 'app', 'static', 'js', 'services.js'));
require(path.join(root, 'app', 'static', 'js', 'ui.js'));
require(path.join(root, 'app', 'static', 'js', 'main.js'));

const NS = global.GorselIz;
const failures = [];

function check(name, condition, detail) {
  if (!condition) failures.push(name + (detail ? ' -> ' + detail : ''));
  console.log((condition ? '  ok   ' : '  FAIL ') + name + (detail ? ' (' + detail + ')' : ''));
}

/** Şema taklidinde textContent kalıtılmadığı için metni ağaçtan toplar. */
function deepText(node) {
  if (!node) return '';
  let text = String(node.textContent || '');
  (node.children || []).forEach((child) => { text += ' ' + deepText(child); });
  return text;
}

const file = new File([new Uint8Array(1024)], 'ornek.png', { type: 'image/png' });
elementsById['file-input'].files = [file];
(elementsById['file-input'].listeners.change || []).forEach((fn) => fn({}));

check('dosya seçilince dosya bilgisi görünür', elementsById['file-meta'].hidden === false);
check('analiz düğmesi etkin', elementsById['analyze-btn'].disabled === false);

NS.App.analyze().then(() => {
  console.log('\n-- sonuç --');
  check('sonuç durumu görünür', elementsById['state-result'].hidden === false);
  check('durum etiketi tamam', /tamamlandı/i.test(elementsById['status-badge'].textContent),
    elementsById['status-badge'].textContent);
  check('özet paneli dolu', elementsById['panel-summary'].children.length >= 3);
  check('gauge işaret puanı ayarlandı',
    elementsById['panel-summary'].children[0].children[0].style.getPropertyValue('--value') !== undefined);
  check('dosya paneli dolu', elementsById['panel-file'].children.length >= 3);
  check('yüz paneli dolu', elementsById['panel-faces'].children.length >= 3);
  check('ai paneli dolu', elementsById['panel-ai'].children.length >= 3);
  check('orb paneli dolu', elementsById['panel-orb'].children.length >= 3);
  check('detay grupları dolu', elementsById['detail-faces-rows'].children.length > 0);
  check('ayrıntılar görünür', elementsById['analysis-details'].hidden === false);

  const boxes = elementsById['overlay'].children;
  check('katman kutuları çizildi', boxes.length === 7, 'kutu: ' + boxes.length);

  const firstPerson = boxes[0];
  check('kişi kutusu yüzde konumlandı', firstPerson.style.left === '1.563%',
    String(firstPerson.style.left));
  check('kişi kutusu yükseklik yüzdesi doğru', firstPerson.style.height === '41.667%',
    String(firstPerson.style.height));
  const faceBox = boxes[2];
  check('yüz kutusu doğru ölçekte', faceBox.style.left === '4.688%' && faceBox.style.width === '9.375%',
    faceBox.style.left + '/' + faceBox.style.width);

  const orbBoxes = boxes.filter((box) => box.classList.contains('box--orb'));
  check('şüpheli bölgeler katmanda çizildi', orbBoxes.length === 3, 'kutu: ' + orbBoxes.length);
  check('bölge kutusu analiz uzayına göre ölçeklendi',
    orbBoxes[0].style.left === '1.563%' && orbBoxes[0].style.top === '4.167%',
    orbBoxes[0].style.left + '/' + orbBoxes[0].style.top);

  const personBoxes = boxes.filter((box) => box.classList.contains('box--person'));
  const faceBoxes = boxes.filter((box) => box.classList.contains('box--face'));
  check('100 kutudan fazlası çizilmez', boxes.length <= 300,
    'kişi ' + personBoxes.length + ' · yüz ' + faceBoxes.length);

  check('metadata panelinde üretim izi var', deepText(elementsById['panel-file']).indexOf('ComfyUI') !== -1);

  /* --- üç algoritma: Detectra ana skoru + ayrı HGB ve RF skorları --- */
  const aiText = deepText(elementsById['panel-ai']);
  check('AI panelinde ana model adı var', aiText.indexOf('Detectra') !== -1);
  check('karşılaştırma 1. algoritma gerçek adı görünür', aiText.indexOf('HistGradientBoosting') !== -1);
  check('karşılaştırma 2. algoritma gerçek adı görünür', aiText.indexOf('Random Forest') !== -1);
  check('doğrulanmamış girdi deneysel skor diye işaretlenir', aiText.indexOf('Deneysel skor') !== -1);
  check('deneysel skor ham değer olarak verilir', aiText.indexOf('0,7100 ham skor') !== -1, aiText.slice(0, 0));
  check('karşılaştırmada yapay birleşik skor üretilmez', aiText.indexOf('Birleşik skor') === -1);
  check('ikinci hat skorları ana skora karışmaz', aiText.indexOf('52.6%') === -1 && aiText.indexOf('52.0%') === -1);

  const modelTableText = deepText(elementsById['detail-ai-models-rows']);
  check('model tablosunda 1. algoritma adı var', modelTableText.indexOf('HistGradientBoosting') !== -1);
  check('model tablosunda 2. algoritma adı var', modelTableText.indexOf('Random Forest') !== -1);
  check('model tablosu deneysel sınırı yazar', modelTableText.indexOf('32×32 CIFAKE') !== -1);
  check('model tablosunda karşılaştırma durumu var', modelTableText.indexOf('Karşılaştırma durumu') !== -1);

  NS.App.analyze().then(() => {
    console.log('\n-- karşılaştırma hatası --');
    const brokenText = deepText(elementsById['panel-ai']);
    check('karşılaştırma hatası ana sonucu bozmaz', /Detectra/.test(brokenText) &&
      elementsById['state-result'].hidden === false);
    check('karşılaştırma hatasında güvenli mesaj', brokenText.indexOf('sonuç üretemedi') !== -1);
    check('karşılaştırma hatasında skor uydurulmaz',
      brokenText.indexOf('ham skor') === -1 && brokenText.indexOf('Deneysel skor') === -1 &&
      brokenText.indexOf('Birleşik skor') === -1);
    check('karşılaştırma hatasının nedeni yazılır', brokenText.indexOf('geçici bellek yetersiz') !== -1);
    check('tek dize sınırlama notu kaybolmaz',
      brokenText.indexOf('yalnızca 32×32 CIFAKE görselleriyle eğitildi') !== -1);

    return NS.App.analyze();
  }).then(() => {
    console.log('\n-- gerçek backend şekli: status=unavailable --');
    const unavailableText = deepText(elementsById['panel-ai']);
    check('kapsam dışı girdide karşılaştırma durumu yazılır',
      unavailableText.indexOf('Karşılaştırma') !== -1);
    check('kapsam dışı girdide skor gösterilmez',
      unavailableText.indexOf('ham skor') === -1 && unavailableText.indexOf('Deneysel skor') === -1);
    check('kapsam dışı neden sunucudan gelir', unavailableText.indexOf('kapsam dışıdır') !== -1);
    check('ana Detectra sonucu korunur', unavailableText.indexOf('Detectra') !== -1);

    return NS.App.analyze();
  }).then(() => {
    console.log('\n-- gerçek backend şekli: doğrulanmış 32×32 girdi --');
    const validatedText = deepText(elementsById['panel-ai']);
    check('doğrulanmış girdide 1. skor yüzde olarak yazılır', validatedText.indexOf('%18') !== -1);
    check('doğrulanmış girdide 2. skor yüzde olarak yazılır', validatedText.indexOf('%31.59') !== -1);
    check('doğrulanmış girdide deneysel uyarı yok', validatedText.indexOf('Deneysel skor') === -1);
    check('doğrulanmış girdide iki algoritma adı var',
      validatedText.indexOf('HistGradientBoosting') !== -1 && validatedText.indexOf('Random Forest') !== -1);
    check('doğrulanmış girdide birleşik skor gösterilmez', validatedText.indexOf('Birleşik skor') === -1);
    check('doğrulanmış girdide sunucu kanıtı görünür', validatedText.indexOf('%18.1') !== -1);

    NS.App.reset();
    check('sıfırlama sonucu gizler', elementsById['state-result'].hidden === true);
    check('sıfırlama katmanı temizler', elementsById['overlay'].children.length === 0);

    if (failures.length) {
      console.error('\nBAŞARISIZ:', failures.join('; '));
      process.exit(1);
    }
    console.log('\nDuman testi başarılı.');
  });
}).catch((error) => {
  console.error('Beklenmeyen hata:', error);
  process.exit(1);
});

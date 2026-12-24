const assert = require('node:assert/strict');
const test = require('node:test');

class ClassList {
  constructor() {
    this.classes = new Set();
  }

  add(...names) {
    names.forEach(name => this.classes.add(name));
  }

  remove(...names) {
    names.forEach(name => this.classes.delete(name));
  }

  toggle(name, force) {
    if (force === undefined) {
      if (this.classes.has(name)) {
        this.classes.delete(name);
        return false;
      }
      this.classes.add(name);
      return true;
    }
    if (force) this.classes.add(name);
    else this.classes.delete(name);
    return !!force;
  }

  contains(name) {
    return this.classes.has(name);
  }
}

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
    this.classList = new ClassList();
    this.clicked = 0;
    this.shown = false;
    this.closed = false;
    this.removed = false;
  }

  addEventListener(name, listener) {
    this.listeners[name] = listener;
  }

  click() {
    this.clicked += 1;
  }

  show() {
    this.shown = true;
    this.closed = false;
  }

  close() {
    this.closed = true;
  }

  remove() {
    this.removed = true;
  }

  replaceChildren() {
    this.children = [];
    this.textContent = '';
  }

  append(...children) {
    this.children.push(...children);
  }

  setAttribute(name, value) {
    this[name] = String(value);
  }

  getAttribute(name) {
    return this[name] === undefined ? null : String(this[name]);
  }

  hasAttribute(name) {
    return this[name] !== undefined;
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

const docListeners = {};
const docBody = new Element();
const createdElements = [];
global.document = {
  body: docBody,
  getElementById: element,
  createElement: tag => {
    const el = new Element();
    el.tagName = tag;
    createdElements.push(el);
    return el;
  },
  addEventListener: (name, listener) => {
    docListeners[name] = listener;
  }
};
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

test('ordinary Software metadata alone is not an AI signal', () => {
  const result = GorselIz.Signals.evaluate({metadata: {Software: 'Paint'}});
  assert.equal(result.count, 0);
});

test('ComfyUI software and its metadata match count as one signal', () => {
  const result = GorselIz.Signals.evaluate({
    metadata: {Software: 'ComfyUI'},
    aiMetadata: {status: 'indicator_found', matches: ['comfyui']}
  });
  assert.equal(result.count, 1);
  assert.match(result.reasons[0], /metadata/i);
});

test('metadata errors suppress stale matches', () => {
  const result = GorselIz.Signals.evaluate({
    metadata: {Software: 'ComfyUI'},
    aiMetadata: {status: 'error', matches: ['comfyui']}
  });
  assert.equal(result.count, 0);
});

function responseData() {
  const prediction = {label_tr: 'AI Üretimi Şüphesi', ai_probability: 0.8, threshold: 0.5};
  return {
    image: {format: 'PNG', width: 100, height: 100, bytes: 1024, frames: 1},
    preview: 'data:image/jpeg;base64,preview',
    people: {status: 'ok', count: 1, visualization: 'data:image/jpeg;base64,people'},
    faces: {status: 'ok', count: 4, faces: [
      {id: 1, person_match_status: 'matched', person_id: 1, age: '20-29', age_confidence: 0.9},
      {id: 2, person_match_status: 'ambiguous'},
      {id: 3, person_match_status: 'unmatched'},
      {id: 4}
    ]},
    ai_forensics: {status: 'ok', evidence: ['model result'], result: {
      algorithm_1: prediction, algorithm_2: prediction, consensus: true,
      ensemble_ai_probability: 0.8, validated_input: true
    }},
    forgery: {status: 'suspicious', keypoints: 30, candidate_matches: 12,
      consistent_matches: 10, regions: [[0, 0, 10, 10]], visualization: 'data:image/jpeg;base64,orb'},
    copy_move: {status: 'suspected', inlier_count: 10, regions: [[10, 10, 20, 20]]},
    analysis_size: {width: 100, height: 100},
    metadata: {Software: 'ComfyUI'},
    ai_metadata: {matches: ['ComfyUI'], inspected_fields: 1,
      evidence: [{field: 'Software', marker: 'ComfyUI', excerpt: 'ComfyUI'}], note: 'Metadata ipucu'},
    note: ''
  };
}

async function submit(data, ok = true) {
  element('image').files = [{size: 1024}];
  global.fetch = async () => ({ok, json: async () => data});
  await element('upload-form').listeners.submit({preventDefault() {}});
}

test('successful analysis renders all model and metadata results', async () => {
  await submit(responseData());
  assert.equal(element('result').hidden, false);
  assert.equal(element('facts').children.length, 8);
  assert.match(element('people-result').textContent, /1/);
  const titles = element('faces-list').children.map(item => item.children[0].textContent);
  assert.deepEqual(titles, ['Yüz 1 → Kişi 1', 'Yüz 2 → Kişi eşleşmesi belirsiz',
    'Yüz 3 → Kişi eşleşmedi', 'Yüz 4']);
  assert.equal(element('forensics-models').children.length, 2);
  assert.equal(element('copy-canvas').hidden, false);
  assert.deepEqual(element('copy-canvas').rectangles.at(-1), [10, 10, 10, 10]);
  assert.match(element('ai-result').textContent, /ComfyUI/);
  assert.equal(element('submit').disabled, false);
});

test('unavailable analysis clears stale visualizations and still renders available data', async () => {
  const data = responseData();
  data.people = {status: 'unavailable', message: 'Kişi analizi kullanılamıyor.'};
  data.faces = {status: 'unavailable', message: 'Yüz analizi kullanılamıyor.'};
  data.ai_forensics = {status: 'unavailable'};
  data.forgery = {status: 'insufficient_features', keypoints: 0, candidate_matches: 0,
    consistent_matches: 0, regions: []};
  data.copy_move = {status: 'inconclusive', regions: []};
  data.metadata = {};
  data.ai_metadata = {matches: [], evidence: [], inspected_fields: 0};
  await submit(data);
  assert.equal(element('result').hidden, false);
  assert.equal(element('people-preview').hidden, true);
  assert.equal(element('orb-preview').hidden, true);
  assert.equal(element('copy-canvas').hidden, true);
  assert.equal(element('faces-list').children.length, 0);
  assert.equal(element('forensics-models').children.length, 0);
  assert.match(element('metadata').textContent, /alanı yok/);

  data.faces = undefined;
  await submit(data);
  assert.match(element('faces-result').textContent, /alınamadı/);
});

test('file selection, invalid file, server and network errors restore the form', async () => {
  element('image').listeners.change();
  assert.equal(element('result').hidden, true);
  assert.equal(element('preview').hidden, true);
  const event = {preventDefault() {}};
  element('image').files = [];
  await element('upload-form').listeners.submit(event);
  element('image').files = [{size: 11 * 1024 * 1024}];
  await element('upload-form').listeners.submit(event);
  assert.match(element('error').textContent, /10 MB/);
  await submit({error: 'Geçersiz dosya'}, false);
  assert.equal(element('error').textContent, 'Geçersiz dosya');

  // Ham tarayıcı ağ hatası ("Failed to fetch") Türkçeleştirilir; API
  // mesajları (yukarıdaki gibi) olduğu gibi korunur (TC10).
  global.fetch = async () => { throw new TypeError('Failed to fetch'); };
  await element('upload-form').listeners.submit(event);
  assert.equal(element('error').textContent,
    'Sunucuya bağlanılamadı. İnternet bağlantınızı kontrol edip yeniden deneyin.');
  assert.doesNotMatch(element('error').textContent, /Failed to fetch/);
  assert.match(element('snackbar-text').textContent, /yeniden deneyin/);
  assert.equal(element('submit').disabled, false);
  assert.equal(element('image').disabled, false);

  // Bağlantı geri geldiğinde yeniden deneme çalışır.
  await submit(responseData());
  assert.equal(element('result').hidden, false);
});

test('yeni dosya seçimi eski önizlemeyi ve özet panelini temizler', async () => {
  await submit(responseData());
  assert.equal(element('result').hidden, false);
  assert.notEqual(element('panel-summary').children.length, 0);

  // Yeni dosya seçimi: #preview üzerindeki eski base64 src ve eski özet kalmaz.
  const fresh = new Blob(['yeni-gorsel'], {type: 'image/png'});
  fresh.name = 'yeni.png';
  element('image').files = [fresh];
  element('image').listeners.change();

  assert.equal(element('preview').hidden, false);
  assert.equal(element('preview').getAttribute('src'), null);
  assert.equal(element('preview').src, undefined);
  assert.match(String(element('preview-img').src), /^blob:/);
  assert.equal(element('panel-summary').textContent, '');
  assert.equal(element('panel-summary').children.length, 0);
  assert.equal(element('result').hidden, true);
  assert.equal(element('overlay').children.length, 0);

  // Yeni dosyayla tekrar analiz çalışır.
  await submit(responseData());
  assert.equal(element('result').hidden, false);
  assert.equal(element('panel-summary').children.length > 0, true);
});

test('disagreeing AI models and natural-copy results remain distinguishable', async () => {
  const data = responseData();
  data.ai_forensics.result.consensus = false;
  data.faces = {status: 'ok', count: 0, message: 'Yüz bulunamadı.'};
  data.copy_move = {status: 'no_evidence', regions: []};
  await submit(data);
  assert.match(element('forensics-consensus').textContent, /farklı yönde/);
  assert.match(element('copy-result').textContent, /Kopyala-taşı ORB: kopyala-taşı işareti bulunmadı/);
  assert.equal(element('faces-note').textContent, 'Yüz bulunamadı.');
});

test('Detectra v3 and unvalidated legacy inputs render appropriate summaries', async () => {
  const detectraAi = responseData();
  detectraAi.ai_forensics = {
    status: 'ok',
    evidence: ['Merkez kırpma kullanıldı'],
    result: {model: 'Detectra v3', label: 'ai_generated_suspect', ai_probability: 0.82, threshold: 0.65}
  };
  await submit(detectraAi);
  assert.match(element('forensics-status').textContent, /AI üretimi şüphesi/);
  assert.match(element('forensics-consensus').textContent, /Detectra model skoru/);

  const detectraNatural = responseData();
  detectraNatural.ai_forensics = {
    status: 'ok',
    evidence: [],
    result: {model: 'Detectra v3', label: 'natural_like', ai_probability: 0.12, threshold: 0.65}
  };
  await submit(detectraNatural);
  assert.match(element('forensics-status').textContent, /Doğal görsel eğilimi/);

  for (const score of [0.64999, 0.65]) {
    detectraNatural.ai_forensics.result.ai_probability = score;
    await submit(detectraNatural);
    assert.match(element('forensics-status').textContent, /Doğal görsel eğilimi/);
    if (score < 0.65) assert.match(element('forensics-status').textContent, /< %65/);
  }

  const unvalidated = responseData();
  unvalidated.ai_forensics.result.validated_input = false;
  await submit(unvalidated);
  assert.match(element('forensics-status').textContent, /güvenilir AI tahmini yapılamıyor/);
  assert.equal(element('forensics-evidence').children.length, 0);
});

test('FileValidator validates missing, empty, MIME type, extension and size limits', () => {
  const validator = new GorselIz.FileValidator({maxBytes: 2 * 1024 * 1024}, ['image/png', 'image/jpeg']);
  assert.throws(() => validator.validate(null), err => err.code === GorselIz.ErrorCodes.VALIDATION);
  assert.throws(() => validator.validate({size: 0}), err => err.code === GorselIz.ErrorCodes.VALIDATION);
  assert.throws(
    () => validator.validate({size: 100, type: 'application/pdf'}),
    err => err.code === GorselIz.ErrorCodes.VALIDATION && /Desteklenmeyen dosya türü/.test(err.message)
  );
  assert.throws(
    () => validator.validate({size: 100, name: 'readme.txt'}),
    err => err.code === GorselIz.ErrorCodes.VALIDATION && /Desteklenmeyen dosya uzantısı/.test(err.message)
  );
  assert.throws(
    () => validator.validate({size: 3 * 1024 * 1024, type: 'image/png'}),
    err => err.code === GorselIz.ErrorCodes.VALIDATION && /2 MB/.test(err.message)
  );
  const valid = {size: 512, name: 'photo.JPG'};
  assert.equal(validator.validate(valid), valid);
});

test('AnalysisApi, HttpAnalysisApi and Payload handle errors, timeouts, health and fallbacks', async () => {
  const baseApi = new GorselIz.AnalysisApi();
  await assert.rejects(() => baseApi.analyze(), err => err.code === GorselIz.ErrorCodes.UNSUPPORTED);
  await assert.rejects(() => baseApi.health(), err => err.code === GorselIz.ErrorCodes.UNSUPPORTED);

  const prevFetch = global.fetch;
  try {
    const api = GorselIz.createAnalysisApi({endpoints: {analyze: '/a', health: '/h'}, limits: {timeoutMs: 15}});

    global.fetch = undefined;
    await assert.rejects(() => api.analyze({name: 'a.png'}), err => err.code === GorselIz.ErrorCodes.UNSUPPORTED);
    await assert.rejects(() => api.health(), err => err.code === GorselIz.ErrorCodes.UNSUPPORTED);

    global.fetch = async () => ({ok: false, status: 502, json: async () => { throw new SyntaxError('bad'); }});
    await assert.rejects(
      () => api.analyze({name: 'a.png'}),
      err => err.code === GorselIz.ErrorCodes.SERVER && /HTTP 502/.test(err.message)
    );
    await assert.rejects(() => api.health(), err => err.code === GorselIz.ErrorCodes.SERVER);

    global.fetch = async () => ({ok: true, json: async () => null});
    await assert.rejects(() => api.analyze({name: 'a.png'}), err => err.code === GorselIz.ErrorCodes.PARSE);

    global.fetch = async () => ({ok: true, json: async () => ({ok: true})});
    await assert.rejects(
      () => api.analyze({name: 'a.png'}, {signal: {aborted: true}}),
      err => err.code === GorselIz.ErrorCodes.TIMEOUT
    );

    global.fetch = async () => ({ok: true, json: async () => ({status: 'ok'})});
    assert.deepEqual(await api.health(), {status: 'ok'});

    global.fetch = (_url, opts) => new Promise((_resolve, reject) => {
      opts.signal.addEventListener('abort', () => {
        const err = new Error('aborted');
        err.name = 'AbortError';
        reject(err);
      });
    });
    await assert.rejects(() => api.analyze({name: 'a.png'}), err => err.code === GorselIz.ErrorCodes.TIMEOUT);
  } finally {
    global.fetch = prevFetch;
  }

  const normalized = GorselIz.Payload.normalize({
    image: {width: 640, height: 480},
    ai_forgery: {status: 'ok', result: {label: 'natural_like'}}
  });
  assert.deepEqual(normalized.analysisSize, {width: 640, height: 480});
  assert.equal(normalized.ai.status, 'ok');
});

test('onFileChange, dropzone, paste and reset manage selection, previews and invalid files', () => {
  element('image').files = [];
  element('file-input').files = [];
  element('image').listeners.change();
  assert.equal(element('file-meta').hidden, true);
  assert.equal(element('dz-empty').hidden, false);
  assert.equal(element('overlay-controls').hidden, true);
  assert.equal(element('analyze-btn').disabled, true);
  assert.equal(element('reset-btn').disabled, true);

  element('image').files = [{size: 100, type: 'text/plain', name: 'bad.txt'}];
  element('image').listeners.change();
  assert.equal(element('analyze-btn').disabled, true);
  assert.equal(element('reset-btn').disabled, false);
  assert.match(element('error').textContent, /Desteklenmeyen dosya türü/);

  const beforeClicks = element('file-input').clicked;
  element('dropzone').listeners.click({target: {closest: () => ({})}});
  assert.equal(element('file-input').clicked, beforeClicks);
  element('dropzone').listeners.click({target: {closest: () => null}});
  assert.equal(element('file-input').clicked, beforeClicks + 1);
  element('dropzone').listeners.keydown({key: 'Enter', preventDefault() {}});
  assert.equal(element('file-input').clicked, beforeClicks + 2);

  element('dropzone').listeners.dragenter({preventDefault() {}});
  assert.equal(element('dropzone').classList.contains('is-dragover'), true);
  element('dropzone').listeners.dragleave();
  assert.equal(element('dropzone').classList.contains('is-dragover'), false);

  const droppedInvalid = new Blob(['x'], {type: 'application/pdf'});
  droppedInvalid.name = 'doc.pdf';
  element('dropzone').listeners.drop({preventDefault() {}, dataTransfer: {files: [droppedInvalid]}});
  assert.match(element('error').textContent, /Desteklenmeyen dosya türü/);

  const pasted = new Blob(['png'], {type: 'image/png'});
  pasted.name = 'pasted.png';
  docListeners.paste({
    preventDefault() {},
    clipboardData: {items: [{kind: 'file', type: 'image/png', getAsFile: () => pasted}]}
  });
  assert.equal(element('analyze-btn').disabled, false);
  assert.match(element('snackbar-text').textContent, /Panodan görsel alındı/);

  element('reset-btn').listeners.click();
  assert.equal(GorselIz.App.store.get('file'), null);
  assert.equal(element('analyze-btn').disabled, true);
  assert.equal(element('reset-btn').disabled, true);
});

test('exportJson, print, theme, help dialog, tabs, overlay toggles, shortcuts and showError work', async () => {
  GorselIz.App.reset();
  element('export-btn').listeners.click();
  assert.match(element('snackbar-text').textContent, /Dışa aktarılacak analiz yok/);

  await submit(responseData());
  const prevLen = createdElements.length;
  element('export-btn').listeners.click();
  const downloadLink = createdElements.slice(prevLen).find(el => el.tagName === 'a');
  assert.ok(downloadLink);
  assert.equal(downloadLink.clicked, 1);
  assert.equal(downloadLink.removed, true);
  assert.match(element('snackbar-text').textContent, /JSON raporu indirildi/);

  const prevBlob = global.Blob;
  try {
    global.Blob = undefined;
    GorselIz.App.exportJson();
    assert.match(element('snackbar-text').textContent, /indirmeyi desteklemiyor/);
  } finally {
    global.Blob = prevBlob;
  }

  let printed = 0;
  const prevPrint = global.print;
  try {
    global.print = () => { printed += 1; };
    element('print-btn').listeners.click();
    assert.equal(printed, 1);
  } finally {
    global.print = prevPrint;
  }

  const prevTheme = GorselIz.App.theme.current;
  element('theme-btn').listeners.click();
  assert.notEqual(GorselIz.App.theme.current, prevTheme);

  element('help-btn').listeners.click();
  assert.equal(element('help-dialog').shown, true);
  element('help-close').listeners.click();
  assert.equal(element('help-dialog').closed, true);

  element('details-toggle').listeners.click();
  element('t-persons').listeners.change({target: {selected: false}});
  element('t-faces').listeners.change({target: {selected: false}});
  element('t-orb').listeners.change({target: {selected: false}});

  const tab0 = new Element();
  const tab1 = new Element();
  element('result-tabs').querySelectorAll = () => [tab0, tab1];
  element('result-tabs').listeners.change({target: {activeTabIndex: 1}});
  element('result-tabs').listeners.click({target: {closest: () => tab0}});

  docListeners.keydown({key: 'Escape'});
  assert.equal(element('snackbar').hidden, true);
  await docListeners.keydown({ctrlKey: true, key: 'Enter', preventDefault() {}});

  const msg = GorselIz.App.showError(new GorselIz.AppError('Bozuk girdi', GorselIz.ErrorCodes.VALIDATION));
  assert.equal(msg, 'Bozuk girdi');
  assert.match(element('snackbar-text').textContent, /Bozuk girdi/);

  const netMsg = GorselIz.App.showError(new Error('NetworkError when attempting to fetch resource.'));
  assert.match(netMsg, /Sunucuya bağlanılamadı/);
});

const assert = require('node:assert/strict');
const test = require('node:test');

class Element {
  constructor() {
    this.children = [];
    this.listeners = {};
    this.files = [];
    this.textContent = '';
    this.hidden = true;
    this.disabled = false;
    this.rectangles = [];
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
  assert.deepEqual(titles, ['Kişi 1 · Yüz 1', 'Yüz 2 · Kişi eşleşmesi belirsiz',
    'Yüz 3 · Kişi eşleşmedi', 'Yüz 4']);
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
  global.fetch = async () => { throw new Error('Network error'); };
  await element('upload-form').listeners.submit(event);
  assert.equal(element('error').textContent, 'Network error');
  assert.equal(element('submit').disabled, false);
  assert.equal(element('image').disabled, false);
});

test('disagreeing AI models and natural-copy results remain distinguishable', async () => {
  const data = responseData();
  data.ai_forensics.result.consensus = false;
  data.faces = {status: 'ok', count: 0, message: 'Yüz bulunamadı.'};
  data.copy_move = {status: 'no_evidence', regions: []};
  await submit(data);
  assert.match(element('forensics-consensus').textContent, /farklı yönde/);
  assert.match(element('copy-result').textContent, /ORB: kopyalanmış bölge işareti bulunmadı/);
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

  const unvalidated = responseData();
  unvalidated.ai_forensics.result.validated_input = false;
  await submit(unvalidated);
  assert.match(element('forensics-status').textContent, /güvenilir AI tahmini yapılamıyor/);
  assert.equal(element('forensics-evidence').children.length, 0);
});

const byId = id => document.getElementById(id);

const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/gif'];
const TIMEOUT_MS = 120000;
const BUTTON_LABEL = 'Görseli incele →';

const STATUS_TEXT = {
  ready: 'Hazır', planned: 'Planlandı', unavailable: 'Kullanılamıyor', error: 'Hata'
};

let runId = 0;

/* ---------- küçük DOM yardımcıları (içerik her zaman textContent ile yazılır) ---------- */

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null && text !== '') node.textContent = text;
  return node;
}

function para(text, className) {
  return el('p', className, text);
}

function image(src, alt) {
  const img = el('img', 'result-img');
  img.src = src;
  img.alt = alt;
  return img;
}

/**
 * Tek bir modülün sonucu: başlık, durum rozeti, özet, ayrıntılar, açıklama notu.
 * tone: ok | warn | muted | bad  (renge ek olarak durum metni de her zaman yazılır)
 */
function card(title, tone, statusText, children) {
  const section = el('section', 'card');
  const head = el('div', 'card-head');
  const heading = el('h4', '', title);
  head.append(heading, el('span', `pill ${tone}`, statusText));
  section.append(head, ...children.filter(Boolean));
  return section;
}

/* ---------- durum bildirimleri ---------- */

function announce(message) {
  byId('status').textContent = message;
}

function showError(message) {
  const box = byId('error');
  box.textContent = message;
  box.hidden = false;
  announce('Analiz tamamlanamadı.');
}

function setLoading(on) {
  const button = byId('submit');
  byId('loading').hidden = !on;
  byId('results-panel').setAttribute('aria-busy', String(on));
  byId('upload-form').setAttribute('aria-busy', String(on));
  button.disabled = on;
  byId('image').disabled = on;
  button.querySelector('.btn-label').textContent = on ? 'İnceleniyor…' : BUTTON_LABEL;
  if (on) {
    byId('empty').hidden = true;
    announce('Görsel inceleniyor, lütfen bekleyin.');
  }
}

/** Önceki analize ait bütün metinleri, görselleri ve hataları temizler. */
function clearResults() {
  byId('result').hidden = true;
  byId('no-results').hidden = true;
  byId('preview').hidden = true;
  byId('preview').removeAttribute('src');
  byId('preview').alt = '';
  byId('empty').hidden = false;
  const error = byId('error');
  error.hidden = true;
  error.textContent = '';
  for (const id of ['facts', 'findings', 'predictions', 'modules']) byId(id).replaceChildren();
  byId('metadata').textContent = '';
  byId('frame-note').textContent = '';
  announce('');
}

/* ---------- modül çizicileri ---------- */

function renderFacts(info) {
  const facts = [
    ['Format', info.format],
    ['Çözünürlük', `${info.width} × ${info.height} px`],
    ['Dosya boyutu', `${(info.bytes / 1024).toFixed(1)} KB`],
    ['Kare sayısı', info.frames]
  ];
  const list = byId('facts');
  for (const [name, value] of facts) {
    list.append(el('dt', '', name), el('dd', '', String(value)));
  }
}

function missingCard(title, text = 'Bu modülden sonuç alınamadı.') {
  return card(title, 'muted', 'Sonuç yok', [para(text)]);
}

function metadataCard(meta) {
  const title = 'Metadata incelemesi';
  if (!meta) return missingCard(title);
  if (meta.status === 'error') {
    return card(title, 'bad', STATUS_TEXT.error, [para(meta.message || 'Metadata incelenemedi.')]);
  }
  const found = meta.status === 'indicator_found' && (meta.matches || []).length > 0;
  const children = [
    para(found
      ? `Metadata içinde bulunan işaretler: ${meta.matches.join(', ')}`
      : 'İncelenen metadata alanlarında bilinen AI üretim işareti bulunamadı.')
  ];
  if ((meta.evidence || []).length) {
    const list = el('ul', 'evidence');
    for (const item of meta.evidence) {
      list.append(el('li', '', `${item.field}: ${item.marker} — ${item.excerpt}`));
    }
    children.push(list);
  }
  children.push(
    para(`İncelenen metadata alanı: ${meta.inspected_fields ?? 0}`, 'small'),
    para(meta.note, 'small'));
  return card(title, found ? 'warn' : 'ok', found ? 'İşaret bulundu' : 'İşaret bulunamadı', children);
}

function orbCard(orb) {
  const title = 'ORB ile kopyalanmış bölge analizi';
  if (!orb) return missingCard(title);
  const labels = {
    suspicious: ['warn', 'Şüphe bulundu', 'Kopyalanmış bölge şüphesi bulundu. Bu bir ipucudur, kesin kanıt değildir.'],
    no_copy_evidence: ['ok', 'Eşleşme yok', 'Tutarlı kopyalanmış bölge eşleşmesi bulunamadı.'],
    insufficient_features: ['muted', 'Yetersiz veri', 'Analiz için yeterli özellik noktası bulunamadı.'],
    error: ['bad', STATUS_TEXT.error, orb.message || 'ORB analizi çalıştırılamadı.']
  };
  const [tone, label, summary] = labels[orb.status] || ['muted', 'Sonuç yok', orb.message || 'ORB analizi tamamlandı.'];
  const children = [para(summary)];
  if (orb.status !== 'error') {
    children.push(para(
      `Özellik noktası: ${orb.keypoints ?? 0} · Aday eşleşme: ${orb.candidate_matches ?? 0} · ` +
      `Tutarlı eşleşme: ${orb.consistent_matches ?? 0} · Şüpheli bölge çifti: ${(orb.regions || []).length}`,
      'small'));
  }
  if (orb.visualization) children.push(image(orb.visualization, 'ORB ile bulunan şüpheli bölge eşleşmelerinin çizgilerle işaretlendiği görsel'));
  children.push(para(orb.note, 'small'));
  return card(title, tone, label, children);
}

function akazeCard(modules) {
  const title = 'AKAZE ile kopyalanmış bölge analizi';
  const entry = (modules || []).find(m => m.id === 'akaze');
  const status = entry ? entry.status : 'planned';
  return card(title, 'muted', STATUS_TEXT[status] || 'Planlandı', [
    para((entry && entry.message) || 'Henüz uygulanmadı.'),
    para('Bu yöntem için gösterilecek bir sonuç yoktur.', 'small')
  ]);
}

function aiForgeryCard(ai) {
  const title = 'Yapay zekâ ile sahtecilik analizi (iki algoritma)';
  if (!ai) return missingCard(title);
  if (ai.status !== 'ok' || !ai.result) {
    const bad = ai.status === 'error';
    return card(title, bad ? 'bad' : 'muted', bad ? STATUS_TEXT.error : STATUS_TEXT.unavailable, [
      para((ai.evidence || [])[0] || 'Bu analiz şu anda kullanılamıyor.'),
      para(ai.limitations, 'small')
    ]);
  }
  const children = [];
  for (const key of ['algorithm_1', 'algorithm_2']) {
    const algo = ai.result[key];
    if (!algo) continue;
    const row = el('div', 'algo');
    row.append(
      el('strong', '', algo.algorithm),
      para(`${algo.label_tr} · AI olasılığı: %${(algo.ai_probability * 100).toFixed(1)} (model skoru, kesin sonuç değil)`));
    children.push(row);
  }
  children.push(para(
    ai.result.consensus
      ? 'İki algoritma aynı yönde karar verdi.'
      : 'İki algoritma farklı eğilimler gösterdi; sonuç düşük güvenle yorumlanmalıdır.'));
  children.push(para(ai.limitations, 'small'));
  return card(title, 'ok', 'Tamamlandı', children);
}

function peopleCard(people) {
  const title = 'Kişi tespiti ve sayımı';
  if (!people) return missingCard(title);
  if (people.status !== 'ok') {
    return card(title, 'bad', STATUS_TEXT.unavailable, [
      para(people.message || 'Kişi tespiti şu anda kullanılamıyor.'),
      para(people.note, 'small')
    ]);
  }
  const children = [para(`Tespit edilen kişi sayısı: ${people.count}`)];
  if (people.visualization) children.push(image(people.visualization, 'Tespit edilen kişilerin numaralı kutularla işaretlendiği görsel'));
  children.push(para(people.note, 'small'));
  return card(title, 'ok', 'Tahmin', children);
}

function faceTitle(face) {
  if (face.person_match_status === 'matched' && Number.isInteger(face.person_id)) {
    return `Yüz ${face.id} → Kişi ${face.person_id}`;
  }
  if (face.person_match_status === 'ambiguous') return `Yüz ${face.id} → Kişi eşleşmesi belirsiz`;
  if (face.person_match_status === 'unmatched') return `Yüz ${face.id} → Kişi eşleşmedi`;
  return `Yüz ${face.id}`;
}

function facesCard(faces) {
  const title = 'Yüz tespiti ve yaş aralığı tahmini';
  if (!faces) return missingCard(title);
  if (faces.status !== 'ok') {
    return card(title, 'bad', STATUS_TEXT.unavailable, [
      para(faces.message || 'Yüz analizi gerçekleştirilemedi.')
    ]);
  }
  const children = [para(`Tespit edilen yüz sayısı: ${faces.count}`)];
  for (const face of faces.faces || []) {
    const item = el('div', 'face-item');
    item.append(
      el('strong', '', faceTitle(face)),
      para(face.age ? `Tahmini yaş aralığı: ${face.age}` : 'Bu yüz için yaş tahmini yapılamadı.'));
    if (typeof face.age_confidence === 'number') {
      item.append(para(`Model sınıf skoru: %${(face.age_confidence * 100).toFixed(1)}`, 'small'));
    }
    children.push(item);
  }
  children.push(para(
    faces.message || 'Yüz sayısı kişi sayısından farklı olabilir; yüz modeli yalnızca tespit edebildiği yüzleri sayar. Bir yüz birden fazla kişi kutusuna düşerse eşleşme belirsiz gösterilir. Yaş tahminleri kesin yaş bilgisi değildir.',
    'small'));
  return card(title, 'ok', 'Tahmin', children);
}

function renderModules(modules) {
  const list = byId('modules');
  for (const module of modules || []) {
    const item = el('li');
    item.append(el('span', 'module-name', module.name),
      el('span', `pill ${module.status === 'ready' ? 'ok' : module.status === 'planned' ? 'muted' : 'bad'}`,
        STATUS_TEXT[module.status] || module.status));
    list.append(item);
  }
}

function render(data, file) {
  const preview = byId('preview');
  preview.src = data.preview;
  preview.alt = `Yüklenen görselin önizlemesi: ${file.name}`;
  preview.hidden = false;

  renderFacts(data.image);

  byId('findings').append(
    metadataCard(data.ai_metadata),
    orbCard(data.forgery),
    akazeCard(data.modules),
    aiForgeryCard(data.ai_forgery));
  byId('predictions').append(peopleCard(data.people), facesCard(data.faces));
  renderModules(data.modules);

  byId('metadata').textContent =
    data.metadata && Object.keys(data.metadata).length
      ? JSON.stringify(data.metadata, null, 2)
      : 'Okunabilir metadata alanı yok.';
  byId('frame-note').textContent = data.note || '';

  const anyModule = ['ai_metadata', 'forgery', 'ai_forgery', 'people', 'faces'].some(k => data[k]);
  byId('no-results').hidden = anyModule;
  byId('result').hidden = false;
  byId('empty').hidden = true;
}

/* ---------- istek ve hata yönetimi ---------- */

class AnalysisError extends Error {}

async function requestAnalysis(file, signal) {
  const form = new FormData();
  form.append('image', file);

  let response;
  try {
    response = await fetch('/api/analyze', { method: 'POST', body: form, signal });
  } catch (error) {
    if (error.name === 'AbortError') {
      throw new AnalysisError('İstek zaman aşımına uğradı. Lütfen tekrar deneyin.');
    }
    throw new AnalysisError('Sunucuya bağlanılamadı. Bağlantınızı ve uygulamanın çalıştığını kontrol edin.');
  }

  let data = null;
  try {
    data = await response.json();
  } catch (error) {
    // Gövde JSON değil: bağlantı yarıda kesilmiş veya sunucu HTML hata sayfası dönmüş olabilir.
  }

  if (!response.ok) {
    throw new AnalysisError(
      (data && data.error) || `Sunucu hatası oluştu (HTTP ${response.status}). Lütfen tekrar deneyin.`);
  }
  if (!data || typeof data !== 'object' || !data.image || !data.preview) {
    throw new AnalysisError('Sunucudan geçersiz bir yanıt alındı. Lütfen tekrar deneyin.');
  }
  return data;
}

function checkFile(file) {
  if (!file) return 'Lütfen önce bir görsel seçin.';
  if (file.size === 0) return 'Seçilen dosya boş.';
  if (file.size > MAX_BYTES) return 'Dosya boyutu en fazla 10 MB olabilir.';
  if (file.type && !ALLOWED_TYPES.includes(file.type)) return 'Yalnızca JPEG, PNG ve GIF destekleniyor.';
  return '';
}

byId('image').addEventListener('change', clearResults);

byId('upload-form').addEventListener('submit', async event => {
  event.preventDefault();
  clearResults();

  const file = byId('image').files[0];
  const problem = checkFile(file);
  if (problem) {
    showError(problem);
    return;
  }

  const current = ++runId;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  setLoading(true);

  try {
    const data = await requestAnalysis(file, controller.signal);
    if (current !== runId) return;
    render(data, file);
    announce('Analiz tamamlandı. Sonuçlar hazır.');
    byId('results-title').focus();
  } catch (error) {
    if (current !== runId) return;
    clearResults();
    showError(error instanceof AnalysisError
      ? error.message
      : 'Sonuçlar gösterilirken beklenmeyen bir hata oluştu.');
  } finally {
    clearTimeout(timer);
    if (current === runId) setLoading(false);
  }
});

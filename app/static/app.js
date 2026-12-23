const byId = id => document.getElementById(id);

function clearResults() {
  byId('result').hidden = true;
  byId('preview').hidden = true;
  byId('preview').removeAttribute('src');
  byId('empty').hidden = false;
  byId('error').hidden = true;

  byId('faces-result').textContent = '';
  byId('faces-list').replaceChildren();
  byId('faces-note').textContent = '';
}

function renderForensics(analysis) {
  byId('forensics-models').replaceChildren();
  byId('forensics-evidence').replaceChildren();
  byId('forensics-consensus').textContent = '';
  byId('forensics-note').textContent = analysis?.limitations || '';
  const result = analysis?.result;
  byId('forensics-status').textContent = analysis?.status === 'ok' && result
    ? 'İki modelin tahminleri'
    : 'Bu dosya için güvenilir AI yüzdesi verilemiyor.';
  for (const evidence of (result && result.model !== 'Detectra v3' && !result.validated_input) ? [] : (analysis?.evidence || [])) {
    const item = document.createElement('li');
    item.textContent = evidence;
    byId('forensics-evidence').append(item);
  }
  if (analysis?.status !== 'ok' || !result) return;
  if (result.model === 'Detectra v3') {
    const isAi = result.label === 'ai_generated_suspect';
    byId('forensics-status').textContent = isAi ? 'AI üretimi şüphesi' : 'Doğal görsel eğilimi';
    byId('forensics-consensus').textContent =
      'Detectra model skoru: %' + (result.ai_probability * 100).toFixed(1)
      + ' · Karar eşiği: %' + (result.threshold * 100).toFixed(0)
      + '. Bu skor kesin kaynak doğrulaması değildir.';
    return;
  }
  if (!result.validated_input) {
    byId('forensics-status').textContent = 'Bu görsel için güvenilir AI tahmini yapılamıyor.';
    byId('forensics-consensus').textContent =
      'Modeller 32×32 kaynaklı görsellerle sınandı. Bu boyutun dışındaki görsellere verdikleri yüksek skorlar doğrulanmış olasılık değildir; bu nedenle yüzde ve AI etiketi gösterilmiyor.';
    return;
  }
  for (const [name, model] of [
    ['2D-FFT · HistGradientBoosting', result.algorithm_1],
    ['Noise Residual · Random Forest', result.algorithm_2]
  ]) {
    const item = document.createElement('div');
    item.className = 'face-item';
    const title = document.createElement('strong');
    title.textContent = name;
    const label = document.createElement('p');
    label.textContent = model.label_tr;
    const score = document.createElement('p');
    score.className = 'small';
    score.textContent = 'AI model skoru: %' + (model.ai_probability * 100).toFixed(1)
      + ' · Karar eşiği: %' + (model.threshold * 100).toFixed(1);
    item.append(title, label, score);
    byId('forensics-models').append(item);
  }
  byId('forensics-consensus').textContent = (result.consensus
    ? 'Modeller aynı yönde karar verdi.'
    : 'Modeller farklı yönde karar verdi; kesin sonuç çıkarılamaz.')
    + ' Ortalama AI model skoru: %' + (result.ensemble_ai_probability * 100).toFixed(1);
}

function faceTitle(face) {
  if (face.person_match_status === 'matched' && Number.isInteger(face.person_id)) {
    return `Kişi ${face.person_id} · Yüz ${face.id}`;
  }
  if (face.person_match_status === 'ambiguous') {
    return `Yüz ${face.id} · Kişi eşleşmesi belirsiz`;
  }
  if (face.person_match_status === 'unmatched') {
    return `Yüz ${face.id} · Kişi eşleşmedi`;
  }
  return `Yüz ${face.id}`;
}

function renderFaces(faces) {
  byId('faces-list').replaceChildren();

  if (!faces) {
    byId('faces-result').textContent =
      'Yaş tahmini sonucu alınamadı.';
    byId('faces-note').textContent = '';
    return;
  }

  if (faces.status !== 'ok') {
    byId('faces-result').textContent =
      faces.message || 'Yüz analizi gerçekleştirilemedi.';
    byId('faces-note').textContent = '';
    return;
  }

  byId('faces-result').textContent =
    `Tespit edilen yüz sayısı: ${faces.count}`;

  for (const face of faces.faces || []) {
    const item = document.createElement('div');
    item.className = 'face-item';

    const title = document.createElement('strong');

    title.textContent = faceTitle(face);

    const age = document.createElement('p');
    age.textContent = face.age
      ? `Tahmini yaş aralığı: ${face.age}`
      : 'Bu yüz için yaş tahmini yapılamadı.';

    const confidence = document.createElement('p');
    confidence.className = 'small';
    confidence.textContent =
      typeof face.age_confidence === 'number'
        ? `Model sınıf skoru: %${(face.age_confidence * 100).toFixed(1)}`
        : '';

    item.append(title, age, confidence);
    byId('faces-list').append(item);
  }

  byId('faces-note').textContent =
    faces.message ||
    'Yaş tahminleri kesin yaş bilgisi değildir; modelin tahmin ettiği yaş aralıklarıdır.';
}

function renderCopyMove(data) {
  const describe = (name, result) => {
    if (result.status === 'suspected') {
      return `${name}: kopyalanmış bölge şüphesi (${result.inlier_count} tutarlı eşleşme).`;
    }
    if (result.status === 'no_evidence') {
      return `${name}: yeterli kopya bulgusu yok.`;
    }
    return `${name}: analiz için yeterli özellik yok.`;
  };
  byId('copy-result').textContent = `${describe('ORB', data.copy_move)} ${describe('AKAZE', data.akaze)}`;
  const canvas = byId('copy-canvas');
  canvas.hidden = true;
  if (!data.copy_move.regions.length && !data.akaze.regions.length) return;
  const source = new Image();
  source.onload = () => {
    canvas.width = source.naturalWidth;
    canvas.height = source.naturalHeight;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(source, 0, 0);
    ctx.lineWidth = Math.max(3, canvas.width / 200);
    for (const [result, color] of [[data.copy_move, '#e63946'], [data.akaze, '#2266ee']]) {
      ctx.strokeStyle = color;
      for (const [x1, y1, x2, y2] of result.regions) {
        const sx = canvas.width / data.analysis_size.width;
        const sy = canvas.height / data.analysis_size.height;
        ctx.strokeRect(x1 * sx, y1 * sy, (x2 - x1) * sx, (y2 - y1) * sy);
      }
    }
    canvas.hidden = false;
  };
  source.src = data.preview;
}

function renderImageDetails(data) {
  byId('preview').src = data.preview;
  byId('preview').hidden = false;

  byId('facts').replaceChildren();

  const facts = [
    ['Format', data.image.format],
    ['Boyut', `${data.image.width} × ${data.image.height} px`],
    ['Dosya', `${(data.image.bytes / 1024).toFixed(1)} KB`],
    ['Kare sayısı', data.image.frames]
  ];

  for (const [name, value] of facts) {
    const dt = document.createElement('dt');
    const dd = document.createElement('dd');

    dt.textContent = name;
    dd.textContent = value;

    byId('facts').append(dt, dd);
  }
}

function renderPeople(data) {
  const people = data.people;

  byId('people-result').textContent =
    people.status === 'ok'
      ? `Tespit edilen kişi sayısı: ${people.count}`
      : people.message;

  byId('people-note').textContent = people.note || '';

  byId('people-preview').hidden = !people.visualization;

  if (people.visualization) {
    byId('people-preview').src = people.visualization;
  } else {
    byId('people-preview').removeAttribute('src');
  }
}

function renderOrb(data) {
  const orb = data.forgery;

  const labels = {
    suspicious: 'Kopyalanmış bölge şüphesi bulundu.',
    no_copy_evidence: 'Tutarlı kopyalanmış bölge eşleşmesi bulunamadı.',
    insufficient_features: 'Analiz için yeterli özellik noktası bulunamadı.'
  };

  byId('orb-result').textContent =
    labels[orb.status] || orb.message || 'ORB analizi tamamlandı.';

  byId('orb-counts').textContent =
    `Özellik noktası: ${orb.keypoints} · Aday eşleşme: ${orb.candidate_matches} · Tutarlı eşleşme: ${orb.consistent_matches} · Şüpheli bölge çifti: ${orb.regions.length}`;

  byId('orb-note').textContent = orb.note || '';

  byId('orb-preview').hidden = !orb.visualization;

  if (orb.visualization) {
    byId('orb-preview').src = orb.visualization;
  } else {
    byId('orb-preview').removeAttribute('src');
  }
}

function renderMetadata(data) {
  byId('ai-result').textContent =
    data.ai_metadata.matches.length
      ? `Metadata içinde bulunan işaretler: ${data.ai_metadata.matches.join(', ')}`
      : 'İncelenen metadata alanlarında bilinen AI üretim işareti bulunamadı.';

  byId('ai-evidence').replaceChildren();

  for (const evidence of data.ai_metadata.evidence) {
    const item = document.createElement('li');
    item.textContent =
      `${evidence.field}: ${evidence.marker} — ${evidence.excerpt}`;
    byId('ai-evidence').append(item);
  }

  byId('ai-fields').textContent =
    `İncelenen metadata alanı: ${data.ai_metadata.inspected_fields}`;

  byId('ai-note').textContent = data.ai_metadata.note;

  byId('metadata').textContent =
    Object.keys(data.metadata).length
      ? JSON.stringify(data.metadata, null, 2)
      : 'Okunabilir metadata alanı yok.';
}

byId('image').addEventListener('change', clearResults);

byId('upload-form').addEventListener('submit', async event => {
  event.preventDefault();
  clearResults();

  const file = byId('image').files[0];
  const button = byId('submit');

  if (!file) return;

  if (file.size > 10 * 1024 * 1024) {
    byId('error').textContent =
      'Dosya boyutu en fazla 10 MB olabilir.';
    byId('error').hidden = false;
    return;
  }

  button.disabled = true;
  byId('image').disabled = true;
  button.textContent = 'İnceleniyor…';

  try {
    const form = new FormData();
    form.append('image', file);

    const response = await fetch('/api/analyze', {
      method: 'POST',
      body: form
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || 'Analiz tamamlanamadı.');
    }

    renderImageDetails(data);
    renderPeople(data);
    // Yüz tespiti, yaş tahmini ve kişi eşleştirmesi
    renderFaces(data.faces);
    renderForensics(data.ai_forensics);
    renderCopyMove(data);

    renderOrb(data);
    renderMetadata(data);

    byId('frame-note').textContent = data.note || '';

    byId('result').hidden = false;
    byId('empty').hidden = true;

  } catch (error) {
    byId('error').textContent = error.message;
    byId('error').hidden = false;

  } finally {
    button.disabled = false;
    byId('image').disabled = false;
    button.textContent = 'Görseli incele →';
  }
});

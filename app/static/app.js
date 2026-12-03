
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

function renderFaces(faces) {
  byId('faces-list').replaceChildren();

  if (!faces) {
    byId('faces-result').textContent =
      'YaÅŸ tahmini sonucu alÄ±namadÄ±.';
    byId('faces-note').textContent = '';
    return;
  }

  if (faces.status !== 'ok') {
    byId('faces-result').textContent =
      faces.message || 'YÃ¼z analizi gerÃ§ekleÅŸtirilemedi.';
    byId('faces-note').textContent = '';
    return;
  }

  byId('faces-result').textContent =
    `Tespit edilen yÃ¼z sayÄ±sÄ±: ${faces.count}`;

  for (const face of faces.faces || []) {
    const item = document.createElement('div');
    item.className = 'face-item';

    const title = document.createElement('strong');

    if (
      face.person_match_status === 'matched' &&
      Number.isInteger(face.person_id)
    ) {
      title.textContent =
        `KiÅŸi ${face.person_id} Â· YÃ¼z ${face.id}`;
    } else if (face.person_match_status === 'ambiguous') {
      title.textContent = `YÃ¼z ${face.id} Â· KiÅŸi eÅŸleÅŸmesi belirsiz`;
    } else if (face.person_match_status === 'unmatched') {
      title.textContent = `YÃ¼z ${face.id} Â· KiÅŸi eÅŸleÅŸmedi`;
    } else {
      title.textContent = `YÃ¼z ${face.id}`;
    }

    const age = document.createElement('p');
    age.textContent = face.age
      ? `Tahmini yaÅŸ aralÄ±ÄŸÄ±: ${face.age}`
      : 'Bu yÃ¼z iÃ§in yaÅŸ tahmini yapÄ±lamadÄ±.';

    const confidence = document.createElement('p');
    confidence.className = 'small';
    confidence.textContent =
      typeof face.age_confidence === 'number'
        ? `Model sÄ±nÄ±f skoru: %${(face.age_confidence * 100).toFixed(1)}`
        : '';

    item.append(title, age, confidence);
    byId('faces-list').append(item);
  }

  byId('faces-note').textContent =
    faces.message ||
    'YaÅŸ tahminleri kesin yaÅŸ bilgisi deÄŸildir; modelin tahmin ettiÄŸi yaÅŸ aralÄ±klarÄ±dÄ±r.';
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
  button.textContent = 'Ä°nceleniyorâ€¦';

  try {
    const form = new FormData();
    form.append('image', file);

    const response = await fetch('/api/analyze', {
      method: 'POST',
      body: form
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || 'Analiz tamamlanamadÄ±.');
    }

    byId('preview').src = data.preview;
    byId('preview').hidden = false;

    byId('facts').replaceChildren();

    const facts = [
      ['Format', data.image.format],
      ['Boyut', `${data.image.width} Ã— ${data.image.height} px`],
      ['Dosya', `${(data.image.bytes / 1024).toFixed(1)} KB`],
      ['Kare sayÄ±sÄ±', data.image.frames]
    ];

    for (const [name, value] of facts) {
      const dt = document.createElement('dt');
      const dd = document.createElement('dd');

      dt.textContent = name;
      dd.textContent = value;

      byId('facts').append(dt, dd);
    }

    const people = data.people;

    byId('people-result').textContent =
      people.status === 'ok'
        ? `Tespit edilen kiÅŸi sayÄ±sÄ±: ${people.count}`
        : people.message;

    byId('people-note').textContent = people.note || '';

    byId('people-preview').hidden = !people.visualization;

    if (people.visualization) {
      byId('people-preview').src = people.visualization;
    } else {
      byId('people-preview').removeAttribute('src');
    }

    // YÃ¼z tespiti, yaÅŸ tahmini ve kiÅŸi eÅŸleÅŸtirmesi
    renderFaces(data.faces);

    const orb = data.forgery;

    const labels = {
      suspicious: 'KopyalanmÄ±ÅŸ bÃ¶lge ÅŸÃ¼phesi bulundu.',
      no_copy_evidence: 'TutarlÄ± kopyalanmÄ±ÅŸ bÃ¶lge eÅŸleÅŸmesi bulunamadÄ±.',
      insufficient_features: 'Analiz iÃ§in yeterli Ã¶zellik noktasÄ± bulunamadÄ±.'
    };

    byId('orb-result').textContent =
      labels[orb.status] || orb.message || 'ORB analizi tamamlandÄ±.';

    byId('orb-counts').textContent =
      `Ã–zellik noktasÄ±: ${orb.keypoints} Â· Aday eÅŸleÅŸme: ${orb.candidate_matches} Â· TutarlÄ± eÅŸleÅŸme: ${orb.consistent_matches} Â· ÅÃ¼pheli bÃ¶lge Ã§ifti: ${orb.regions.length}`;

    byId('orb-note').textContent = orb.note || '';

    byId('orb-preview').hidden = !orb.visualization;

    if (orb.visualization) {
      byId('orb-preview').src = orb.visualization;
    } else {
      byId('orb-preview').removeAttribute('src');
    }

    byId('ai-result').textContent =
      data.ai_metadata.matches.length
        ? `Metadata iÃ§inde bulunan iÅŸaretler: ${data.ai_metadata.matches.join(', ')}`
        : 'Ä°ncelenen metadata alanlarÄ±nda bilinen AI Ã¼retim iÅŸareti bulunamadÄ±.';

    byId('ai-evidence').replaceChildren();

    for (const evidence of data.ai_metadata.evidence) {
      const item = document.createElement('li');
      item.textContent =
        `${evidence.field}: ${evidence.marker} â€” ${evidence.excerpt}`;
      byId('ai-evidence').append(item);
    }

    byId('ai-fields').textContent =
      `Ä°ncelenen metadata alanÄ±: ${data.ai_metadata.inspected_fields}`;

    byId('ai-note').textContent = data.ai_metadata.note;

    byId('metadata').textContent =
      Object.keys(data.metadata).length
        ? JSON.stringify(data.metadata, null, 2)
        : 'Okunabilir metadata alanÄ± yok.';

    byId('frame-note').textContent = data.note || '';

    byId('result').hidden = false;
    byId('empty').hidden = true;

  } catch (error) {
    byId('error').textContent = error.message;
    byId('error').hidden = false;

  } finally {
    button.disabled = false;
    byId('image').disabled = false;
    button.textContent = 'GÃ¶rseli incele â†’';
  }
});

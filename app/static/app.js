const byId = id => document.getElementById(id);
function clearResults() {
  byId('result').hidden = true;
  byId('preview').hidden = true;
  byId('preview').removeAttribute('src');
  byId('empty').hidden = false;
  byId('error').hidden = true;
}
byId('image').addEventListener('change', clearResults);
byId('upload-form').addEventListener('submit', async event => {
  event.preventDefault();
  clearResults();
  const file = byId('image').files[0];
  const button = byId('submit');
  if (!file) return;
  if (file.size > 10 * 1024 * 1024) {
    byId('error').textContent = 'Dosya boyutu en fazla 10 MB olabilir.';
    byId('error').hidden = false;
    return;
  }
  button.disabled = true;
  byId('image').disabled = true;
  button.textContent = 'İnceleniyor…';
  try {
    const form = new FormData();
    form.append('image', file);
    const response = await fetch('/api/analyze', {method: 'POST', body: form});
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Analiz tamamlanamadı.');
    byId('preview').src = data.preview;
    byId('preview').hidden = false;
    byId('facts').replaceChildren();
    const facts = [['Format', data.image.format], ['Boyut', `${data.image.width} × ${data.image.height} px`], ['Dosya', `${(data.image.bytes / 1024).toFixed(1)} KB`], ['Kare sayısı', data.image.frames]];
    for (const [name, value] of facts) {
      const dt = document.createElement('dt');
      const dd = document.createElement('dd');
      dt.textContent = name;
      dd.textContent = value;
      byId('facts').append(dt, dd);
    }
    const people = data.people;
    byId('people-result').textContent = people.status === 'ok'
      ? `Tespit edilen kişi sayısı: ${people.count}` : people.message;
    byId('people-note').textContent = people.note;
    byId('people-preview').hidden = !people.visualization;
    if (people.visualization) byId('people-preview').src = people.visualization;
    else byId('people-preview').removeAttribute('src');
    const orb = data.forgery;
    const labels = {suspicious: 'Kopyalanmış bölge şüphesi bulundu.', no_copy_evidence: 'Tutarlı kopyalanmış bölge eşleşmesi bulunamadı.', insufficient_features: 'Analiz için yeterli özellik noktası bulunamadı.'};
    byId('orb-result').textContent = labels[orb.status];
    byId('orb-counts').textContent = `Özellik noktası: ${orb.keypoints} · Aday eşleşme: ${orb.candidate_matches} · Tutarlı eşleşme: ${orb.consistent_matches} · Şüpheli bölge çifti: ${orb.regions.length}`;
    byId('orb-note').textContent = orb.note;
    byId('orb-preview').hidden = !orb.visualization;
    if (orb.visualization) byId('orb-preview').src = orb.visualization;
    else byId('orb-preview').removeAttribute('src');
    byId('ai-result').textContent = data.ai_metadata.matches.length
      ? `Metadata içinde bulunan işaretler: ${data.ai_metadata.matches.join(', ')}`
      : 'İncelenen metadata alanlarında bilinen AI üretim işareti bulunamadı.';
    byId('ai-evidence').replaceChildren();
    for (const evidence of data.ai_metadata.evidence) {
      const item = document.createElement('li');
      item.textContent = `${evidence.field}: ${evidence.marker} — ${evidence.excerpt}`;
      byId('ai-evidence').append(item);
    }
    byId('ai-fields').textContent = `İncelenen metadata alanı: ${data.ai_metadata.inspected_fields}`;
    byId('ai-note').textContent = data.ai_metadata.note;
    byId('metadata').textContent = Object.keys(data.metadata).length ? JSON.stringify(data.metadata, null, 2) : 'Okunabilir metadata alanı yok.';
    byId('frame-note').textContent = data.note;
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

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
    const cm = data.copy_move;
    const describe = (name, result) => result.status === 'suspected'
      ? `${name}: kopyalanmış bölge şüphesi (${result.inlier_count} tutarlı eşleşme).`
      : result.status === 'no_evidence' ? `${name}: yeterli kopya bulgusu yok.`
      : `${name}: analiz için yeterli özellik yok.`;
    byId('copy-result').textContent = `${describe('ORB', cm)} ${describe('AKAZE', data.akaze)} Kesin kanıt değildir.`;
    const canvas = byId('copy-canvas');
    canvas.hidden = true;
    if (cm.regions.length || data.akaze.regions.length) {
      const source = new Image();
      source.onload = () => {
        canvas.width = source.naturalWidth;
        canvas.height = source.naturalHeight;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(source, 0, 0);
        ctx.lineWidth = Math.max(3, canvas.width / 200);
        for (const [result, color] of [[cm, '#e63946'], [data.akaze, '#2266ee']]) {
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
    byId('facts').replaceChildren();
    const facts = [['Format', data.image.format], ['Boyut', `${data.image.width} × ${data.image.height} px`], ['Dosya', `${(data.image.bytes / 1024).toFixed(1)} KB`], ['Kare sayısı', data.image.frames]];
    for (const [name, value] of facts) {
      const dt = document.createElement('dt');
      const dd = document.createElement('dd');
      dt.textContent = name;
      dd.textContent = value;
      byId('facts').append(dt, dd);
    }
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

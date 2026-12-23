/*!
 * Görsel Doğrulama ve Yaş Tahmini — görünüm (View) katmanı
 *
 * Sunucunun gerçek yanıtını iki DOM sözleşmesine birlikte yazar:
 *  1. Prototip arayüzü (#panel-*, #state-*, #overlay, #analysis-details ...)
 *  2. tests/test_ui.js'in beklediği eski kimlikler (#facts, #faces-list ...)
 *
 * Tüm metinler textContent ile yazılır; HTML enjeksiyonu yok.
 */
(function (root) {
  'use strict';

  var NS = root.GorselIz;
  var Config = NS.Config;
  var Utils = NS.Utils;
  var Dom = NS.Dom;
  var Geo = NS.Geometry;

  var els = Object.create(null);

  function byId(id, refresh) {
    if (!refresh && Object.prototype.hasOwnProperty.call(els, id)) return els[id];
    els[id] = Dom.byId(id);
    return els[id];
  }

  function mk(tag, className, text) {
    return Dom.el(tag, { className: className, text: text });
  }

  function icon(name) {
    return Dom.el('md-icon', { text: name });
  }

  function textOf(value) {
    var text = Utils.trim(Utils.text(value));
    return text || '—';
  }

  /* ------------------------------------------------------------------ *
   * Görsel yardımcıları (yüz kırpmaları)
   * ------------------------------------------------------------------ */
  var Images = {
    load: function (url, callback) {
      if (!url || typeof Image !== 'function') return;
      var img = new Image();
      img.onload = function () { callback(img); };
      img.onerror = function () { callback(null); };
      img.src = url;
    },

    crop: function (img, rect, size) {
      var doc = Dom.doc();
      if (!img || !rect || !doc || typeof doc.createElement !== 'function') return '';
      var canvas = doc.createElement('canvas');
      if (!canvas || typeof canvas.getContext !== 'function') return '';
      if (typeof canvas.toDataURL !== 'function') return '';
      var edge = size || 96;
      canvas.width = edge;
      canvas.height = edge;
      var ctx = canvas.getContext('2d');
      if (!ctx) return '';
      try {
        ctx.drawImage(img, rect.x, rect.y, rect.w, rect.h, 0, 0, edge, edge);
        return canvas.toDataURL('image/jpeg', 0.82);
      } catch (error) {
        return '';
      }
    }
  };

  /* ------------------------------------------------------------------ *
   * Durum metinleri (Türkçe, tek yerden)
   * ------------------------------------------------------------------ */
  var STATUS_TR = {
    ok: 'tamam',
    ready: 'hazır',
    unavailable: 'kullanılamıyor',
    error: 'hata',
    suspicious: 'şüpheli',
    suspected: 'şüpheli',
    no_evidence: 'işaret yok',
    no_copy_evidence: 'işaret yok',
    insufficient_features: 'yetersiz özellik',
    inconclusive: 'belirsiz',
    skipped: 'atlandı'
  };

  function statusText(status) {
    var key = Utils.trim(Utils.text(status));
    if (!key) return '—';
    return STATUS_TR[key] || key;
  }

  function peopleStatusText(people) {
    if (!people) return 'Kişi analizi alınamadı.';
    if (people.status !== 'ok') {
      return Utils.trim(Utils.text(people.message)) || 'Kişi analizi kullanılamadı.';
    }
    return 'Tespit edilen kişi: ' + Utils.num(people.count, 0);
  }

  function facesStatusText(faces) {
    if (!faces) return 'Yüz analizi alınamadı.';
    if (faces.status !== 'ok') {
      return Utils.trim(Utils.text(faces.message)) || 'Yüz analizi kullanılamadı.';
    }
    return Utils.num(faces.count, 0) + ' yüz tespit edildi.';
  }

  function forgeryStatusText(forgery) {
    if (!forgery) return 'Analiz alınamadı.';
    switch (forgery.status) {
      case 'suspicious':
        return 'Kopyala-taşı şüphesi (' + Utils.num((forgery.regions || []).length, 0) + ' bölge)';
      case 'no_evidence':
      case 'no_copy_evidence':
        return 'Kopyala-taşı işareti bulunmadı.';
      case 'insufficient_features':
        return 'Yeterli özellik noktası bulunamadı.';
      case 'inconclusive':
        return 'Sonuç belirsiz; doğrulama için ek inceleme gerekir.';
      case 'error':
        return 'Özellik analizi hata verdi.';
      default:
        return textOf(Utils.firstOf(forgery.note, forgery.message, 'Durum: ' + statusText(forgery.status)));
    }
  }

  function copyStatusText(module) {
    if (!module) return 'analiz alınamadı';
    switch (module.status) {
      case 'suspected':
        var matches = Utils.firstOf(module.inlier_count, module.match_count, 0);
        return 'kopyalanmış bölge şüphesi (' + Utils.num(matches, 0) + ' eşleşme)';
      case 'no_evidence':
        return 'kopyalanmış bölge işareti bulunmadı';
      case 'insufficient_features':
        return 'yeterli özellik noktası yok';
      case 'inconclusive':
        return 'sonuç belirsiz (eşleşme eşiği aşılmadı)';
      case 'error':
        return 'analiz hatası';
      default:
        return Utils.trim(Utils.text(module.message)) || ('durum: ' + statusText(module.status));
    }
  }

  function metadataSummaryText(metadata) {
    var keys = metadata && typeof metadata === 'object' ? Object.keys(metadata) : [];
    if (!keys.length) return 'Okunabilir metadata alanı yok.';
    return keys.map(function (key) {
      var value = metadata[key];
      return key + ': ' + (typeof value === 'object' ? JSON.stringify(value) : Utils.text(value));
    }).join(' · ');
  }

  function aiProbability(ai) {
    if (!ai || ai.status !== 'ok' || !Utils.isObject(ai.result)) return null;
    return Utils.firstOf(ai.result.ensemble_ai_probability, ai.result.ai_probability);
  }

  function aiThreshold(ai) {
    if (!ai || ai.status !== 'ok' || !Utils.isObject(ai.result)) return null;
    return Utils.firstOf(ai.result.threshold, null);
  }

  function aiStatusText(ai) {
    if (!ai || !Utils.isObject(ai)) {
      return 'Yapay zekâ analizi alınamadı; güvenilir AI tahmini yapılamıyor.';
    }
    if (ai.status !== 'ok' || !Utils.isObject(ai.result)) {
      return 'Yapay zekâ analizi kullanılamıyor; güvenilir AI tahmini yapılamıyor.';
    }
    var result = ai.result;
    if (result.validated_input === false) {
      return 'Model girdisi doğrulanamadı; güvenilir AI tahmini yapılamıyor.';
    }
    var probability = aiProbability(ai);
    var threshold = Utils.num(aiThreshold(ai), 0.5);
    var model = Utils.trim(Utils.text(result.model)) || 'Model';
    if (probability === null || probability === undefined) {
      return model + ' · olasılık okunamadı.';
    }
    if (Utils.num(probability, 0) >= threshold) {
      return model + ' · AI üretimi şüphesi (' + Utils.formatPercent(probability) +
        ', eşik ' + Utils.formatPercent(threshold) + ')';
    }
    return model + ' · Doğal görsel eğilimi (' + Utils.formatPercent(probability) +
      ', eşik ' + Utils.formatPercent(threshold) + ')';
  }

  function aiConsensusText(ai) {
    if (!ai || ai.status !== 'ok' || !Utils.isObject(ai.result)) return 'Model kararı yok.';
    var result = ai.result;
    if (Utils.isObject(result.algorithm_1) && Utils.isObject(result.algorithm_2)) {
      if (result.consensus === false) {
        return 'İki model farklı yönde sonuç verdi; birleşik karar güvenilir değil.';
      }
      if (result.consensus === true) {
        return 'İki model aynı yönde sonuç verdi.';
      }
      return 'Modeller arasında karşılaştırma yapılamadı.';
    }
    var probability = Utils.firstOf(result.ai_probability, result.ensemble_ai_probability);
    var threshold = Utils.firstOf(result.threshold, null);
    var suffix = Utils.trim(Utils.text(result.model)) ? ' (' + Utils.trim(Utils.text(result.model)) + ')' : '';
    return 'Detectra model skoru: ' + Utils.formatPercent(probability) +
      (threshold === null ? '' : ' · eşik ' + Utils.formatPercent(threshold)) + suffix;
  }

  /* ------------------------------------------------------------------ *
   * Üç algoritma: Detectra ana sonucu + ayrı eğitimli HGB/RF hattı
   * Ana skor ile ikinci hat hiçbir yerde birleştirilmez; birleşik yapay
   * skor üretilmez. Skorlar sunucudan geldiği gibi gösterilir.
   * ------------------------------------------------------------------ */
  var EXPERIMENTAL_SCORE_NOTE = 'Deneysel skor · yalnızca 32×32 CIFAKE üzerinde sınandı';

  /** Detectra yanında çalışan ikinci hat; yoksa null. */
  function comparisonBlock(ai) {
    if (!Utils.isObject(ai) || !Utils.isObject(ai.comparison)) return null;
    return ai.comparison;
  }

  function algorithmLabel(model, fallback) {
    return Utils.trim(Utils.text(model && model.algorithm)) ||
      Utils.trim(Utils.text(model && model.name)) ||
      fallback;
  }

  /** Girdi 32×32 CIFAKE dağılımına uyuyorsa skorlar doğrulanmış sayılır. */
  function comparisonValidated(block) {
    return Boolean(block && Utils.isObject(block.result) && block.result.validated_input === true);
  }

  /** Doğrulanmış girdide yüzde, doğrulanmamış girdide ham 0..1 skor. */
  function scoreText(score, validated) {
    if (validated !== false) return Utils.formatPercent(score);
    var value = Utils.num(score, NaN);
    return isFinite(value) ? value.toFixed(4).replace('.', ',') + ' ham skor' : '—';
  }

  /** Sunucu bazı metinleri dizi, bazılarını tek dize olarak döndürür. */
  function textList(value) {
    if (Array.isArray(value)) {
      return value.map(function (item) { return Utils.trim(Utils.text(item)); })
        .filter(function (item) { return item !== ''; });
    }
    var single = Utils.trim(Utils.text(value));
    return single ? [single] : [];
  }

  /** İki eğitimli algoritmanın ayrı adları ve ayrı skorları. */
  function comparisonModels(block) {
    var list = [];
    if (!block || block.status !== 'ok' || !Utils.isObject(block.result)) return list;
    var result = block.result;
    [['algorithm_1', 'Algoritma 1'], ['algorithm_2', 'Algoritma 2']].forEach(function (entry) {
      var model = result[entry[0]];
      if (!Utils.isObject(model)) return;
      list.push({
        name: algorithmLabel(model, entry[1]),
        paradigm: Utils.trim(Utils.text(model.paradigm)),
        score: Utils.num(model.ai_probability, NaN),
        threshold: Utils.num(model.threshold, NaN),
        labelTr: Utils.trim(Utils.text(model.label_tr))
      });
    });
    return list;
  }

  /**
   * Doğrulanmamış girdide ham skor çubuğu: yüzde değil 0..1 ham değer
   * gösterilir ki olasılık/karar gibi okunmasın.
   */
  function experimentalScoreRow(model) {
    var row = Dom.el('div', { className: 'bar-row' });
    var head = Dom.el('div', { className: 'bar-row__head' });
    Dom.append(head,
      mk('span', '', model.name),
      mk('span', '', scoreText(model.score, false)));
    var bar = Dom.el('div', { className: 'bar' });
    var fill = Dom.el('div', { className: 'bar__fill' });
    Dom.prop(fill, 'width', Utils.clamp(Utils.num(model.score, 0) * 100, 0, 100).toFixed(1) + '%');
    Dom.prop(fill, '--bar-color', NS.Tones.warn);
    Dom.append(bar, fill);
    Dom.append(row, head, bar);
    return row;
  }

  function renderComparison(host, ai) {
    var block = comparisonBlock(ai);
    if (!block) return;

    // Ana sonuç zaten HGB+RF ikilisiyse (Detectra yok) skorlar iki kez yazılmaz.
    var main = Utils.isObject(ai.result) ? ai.result : null;
    if (main && Utils.isObject(main.algorithm_1) && Utils.isObject(main.algorithm_2)) return;

    Dom.append(host, sectionTitle('Karşılaştırma · ikinci model hattı'));
    Dom.append(host, kvTable([kvRow('Durum', statusText(block.status))]));

    if (block.status !== 'ok') {
      Dom.append(host, callout('Karşılaştırma modelleri bu görsel için sonuç üretemedi; ' +
        'ana skor yalnızca Detectra sonucudur.', true));
      // Nedeni sunucunun kendi kanıt metni söyler (sayısal skor içermez).
      textList(block.evidence).forEach(function (item) {
        Dom.append(host, callout(item, false));
      });
    } else {
      var models = comparisonModels(block);
      var validated = comparisonValidated(block);

      if (!models.length) {
        Dom.append(host, callout('Karşılaştırma sonucunda algoritma skoru yok; ' +
          'ana skor yalnızca Detectra sonucudur.', true));
      } else if (validated) {
        models.forEach(function (model) {
          Dom.append(host, barRow(model.name, model.score, isFinite(model.threshold) ? model.threshold : null));
        });
        Dom.append(host, kvTable(models.map(function (model) {
          return kvRow(model.name,
            isFinite(model.threshold) ? 'eşik ' + Utils.formatPercent(model.threshold) : 'eşik —',
            [model.paradigm, model.labelTr].filter(Boolean).join(' · '));
        })));
      } else {
        models.forEach(function (model) {
          Dom.append(host, experimentalScoreRow(model));
        });
        Dom.append(host, callout(EXPERIMENTAL_SCORE_NOTE +
          '. Bu değerler olasılık veya karar değildir; ana skora katılmaz.', true));
      }

      // Kanıt metinleri "AI olasılığı" ifadesi taşıdığı için yalnızca
      // doğrulanmış girdide gösterilir.
      var evidenceItems = validated ? textList(block.evidence) : [];
      if (evidenceItems.length) {
        Dom.append(host, sectionTitle('Karşılaştırma kanıtları'));
        var evidenceList = Dom.el('ul', { className: 'verdict__reasons' });
        evidenceItems.forEach(function (item) {
          Dom.append(evidenceList, Dom.el('li', { text: item }));
        });
        Dom.append(host, evidenceList);
      }
    }

    var limitations = textList(block.limitations);
    if (limitations.length) {
      Dom.append(host, callout(limitations.join(' '), true));
    }
  }

  function faceTitle(face, index) {
    var id = Utils.firstOf(face && face.id, index + 1);
    var status = Utils.trim(Utils.text(face && face.person_match_status));
    var personId = face && face.person_id;
    if (personId !== null && personId !== undefined && status === 'matched') {
      return 'Kişi ' + personId + ' · Yüz ' + id;
    }
    if (status === 'ambiguous') return 'Yüz ' + id + ' · Kişi eşleşmesi belirsiz';
    if (status === 'unmatched') return 'Yüz ' + id + ' · Kişi eşleşmedi';
    if (personId !== null && personId !== undefined && Utils.num(personId, 0) > 0) {
      return 'Kişi ' + personId + ' · Yüz ' + id;
    }
    return 'Yüz ' + id;
  }

  function faceMeta(face) {
    var parts = [];
    if (face && face.age !== null && face.age !== undefined) {
      parts.push('~' + Math.round(Utils.num(face.age, 0)) + ' yaş');
    }
    if (face && face.age_confidence !== null && face.age_confidence !== undefined) {
      parts.push('güven ' + Utils.formatPercent(face.age_confidence));
    }
    var status = Utils.trim(Utils.text(face && face.person_match_status));
    if (status === 'ambiguous') parts.push('kişi eşleşmesi belirsiz');
    if (status === 'unmatched') parts.push('kişi eşleşmedi');
    return parts.length ? parts.join(' · ') : 'Yaş tahmini yok';
  }

  /* ------------------------------------------------------------------ *
   * Bölge toplama (kopyala-taşı, ORB, AKAZE)
   * ------------------------------------------------------------------ */
  function regionRects(report) {
    var items = [];

    function pushRegion(region, kind, label) {
      if (!region) return;
      // forgery.py: {source_box, target_box} nesneleri
      if (Utils.isObject(region) && (region.source_box || region.target_box)) {
        var source = Geo.rect(region.source_box);
        var target = Geo.rect(region.target_box);
        if (source) items.push({ rect: source, kind: kind, label: label + ' kaynak' });
        if (target) items.push({ rect: target, kind: kind, label: label + ' hedef' });
        return;
      }
      var rect = Geo.rect(region);
      if (rect && rect.w > 0 && rect.h > 0) items.push({ rect: rect, kind: kind, label: label });
    }

    var forgery = report.forgery;
    if (forgery) {
      Utils.arr(forgery.regions).forEach(function (region) {
        pushRegion(region, 'orb', 'ORB');
      });
    }

    var copyMove = report.copyMove;
    if (copyMove && copyMove.status === 'suspected') {
      Utils.arr(copyMove.regions).forEach(function (region) {
        pushRegion(region, 'orb', 'ORB kopya');
      });
    }

    var akaze = report.akaze;
    if (akaze && akaze.status === 'suspected') {
      Utils.arr(akaze.regions).forEach(function (region) {
        pushRegion(region, 'orb', 'AKAZE kopya');
      });
    }

    return items;
  }

  /* ------------------------------------------------------------------ *
   * Katman (overlay) kutuları — yüzde tabanlı, ölçekten bağımsız
   * ------------------------------------------------------------------ */
  function overlayBox(kind, rect, size, label) {
    var percent = Geo.percent(rect, size);
    if (!percent) return null;
    var box = Dom.el('div', { className: 'box box--' + kind });
    Dom.prop(box, 'left', percent.left.toFixed(3) + '%');
    Dom.prop(box, 'top', percent.top.toFixed(3) + '%');
    Dom.prop(box, 'width', Math.max(percent.width, 0.4).toFixed(3) + '%');
    Dom.prop(box, 'height', Math.max(percent.height, 0.4).toFixed(3) + '%');
    if (label) {
      var labelEl = Dom.el('span', { className: 'box__label' });
      Dom.append(labelEl, mk('span', '', label));
      Dom.append(box, labelEl);
    }
    return box;
  }

  function renderOverlay(report) {
    var overlay = byId('overlay');
    if (!overlay) return;

    var size = report.analysisSize;
    Dom.clear(overlay);
    if (!size || !size.width || !size.height) return;

    var limit = Config.limits.maxOverlayItems;
    var nodes = [];

    var people = report.people;
    if (people && people.status === 'ok') {
      Utils.arr(people.boxes).slice(0, limit).forEach(function (box, index) {
        var rect = Geo.rect(box);
        if (!rect) return;
        var confidence = Utils.isArray(box) && box.length > 4 ? Utils.num(box[4], NaN) : NaN;
        var label = 'Kişi ' + (index + 1) + (isFinite(confidence) ? ' · ' + Utils.formatPercent(confidence) : '');
        var node = overlayBox('person', rect, size, label);
        if (node) nodes.push(node);
      });
    }

    var faces = report.faces;
    if (faces && faces.status === 'ok') {
      Utils.arr(faces.faces).slice(0, limit).forEach(function (face, index) {
        var rect = Geo.faceRect(face && face.bbox);
        if (!rect || rect.w <= 0 || rect.h <= 0) return;
        var label = 'Yüz ' + Utils.firstOf(face.id, index + 1);
        if (face.age !== null && face.age !== undefined) {
          label += ' · ~' + Math.round(Utils.num(face.age, 0)) + ' yaş';
        }
        var node = overlayBox('face', rect, size, label);
        if (node) nodes.push(node);
      });
    }

    regionRects(report).slice(0, limit).forEach(function (item) {
      var node = overlayBox('orb', item.rect, size, item.label);
      if (node) nodes.push(node);
    });

    Dom.append(overlay, nodes);
  }

  /* ------------------------------------------------------------------ *
   * Eski (test sözleşmesi) DOM yazıcıları
   * ------------------------------------------------------------------ */
  function renderFacts(report) {
    var host = byId('facts');
    if (!host) return;
    Dom.clear(host);

    var image = report.image || {};
    var sizeText = (Utils.num(image.width, 0) && Utils.num(image.height, 0))
      ? Utils.num(image.width, 0) + '×' + Utils.num(image.height, 0) + ' px'
      : '';

    var pairs = [
      ['Görsel', [Utils.trim(Utils.text(image.format)) || 'Bilinmiyor', sizeText,
        Utils.formatBytes(image.bytes)].filter(Boolean).join(' · ')],
      ['Özellik tabanlı sahtecilik', forgeryStatusText(report.forgery)],
      ['Kopyala-taşı (AKAZE)', copyStatusText(report.akaze)],
      ['Metadata işaretleri', metadataSummaryText(report.metadata)]
    ];

    pairs.forEach(function (pair) {
      Dom.append(host, Dom.el('dt', { text: pair[0] }), Dom.el('dd', { text: pair[1] }));
    });
  }

  function renderPeopleLegacy(report) {
    var people = report.people;

    Dom.text(byId('people-result'), peopleStatusText(people));

    var noteEl = byId('people-note');
    if (noteEl) Dom.text(noteEl, Utils.text(people && people.note));

    var previewEl = byId('people-preview');
    if (previewEl) {
      var visualization = people && people.status === 'ok' ? Utils.text(people.visualization) : '';
      if (visualization) {
        previewEl.src = visualization;
        Dom.attr(previewEl, 'src', visualization);
        previewEl.hidden = false;
      } else {
        Dom.attr(previewEl, 'src', null);
        previewEl.hidden = true;
      }
    }
  }

  function renderFacesLegacy(report) {
    var faces = report.faces;
    var list = byId('faces-list');
    var resultEl = byId('faces-result');
    var noteEl = byId('faces-note');

    if (list) Dom.clear(list);

    Dom.text(resultEl, facesStatusText(faces));

    if (!faces || faces.status !== 'ok') {
      if (noteEl) Dom.text(noteEl, Utils.text(faces && faces.message));
      return;
    }

    var items = Utils.arr(faces.faces);
    var message = Utils.trim(Utils.text(faces.message));
    if (noteEl) Dom.text(noteEl, message || (items.length ? '' : 'Yüz bulunamadı.'));

    if (!list) return;
    items.forEach(function (face, index) {
      var item = Dom.el('li', { className: 'face' });
      Dom.append(item,
        mk('span', 'face__title', faceTitle(face, index)),
        mk('span', 'face__meta', faceMeta(face)));
      Dom.append(list, item);
    });
  }

  function renderForensicsLegacy(report) {
    var ai = report.ai;
    var result = ai && ai.status === 'ok' && Utils.isObject(ai.result) ? ai.result : null;

    Dom.text(byId('forensics-status'), aiStatusText(ai));

    var modelsEl = legacyModelList();
    if (modelsEl) Dom.clear(modelsEl);

    var evidenceEl = byId('forensics-evidence');
    if (evidenceEl) Dom.clear(evidenceEl);

    var consensusEl = byId('forensics-consensus');
    Dom.text(consensusEl, aiConsensusText(ai));

    if (!result) return;

    if (modelsEl && Utils.isObject(result.algorithm_1) && Utils.isObject(result.algorithm_2)) {
      [result.algorithm_1, result.algorithm_2].forEach(function (model) {
        var label = Utils.trim(Utils.text(model.label_tr)) || Utils.trim(Utils.text(model.label)) || 'Model';
        var line = Dom.el('div', { className: 'forensics-model' });
        Dom.append(line,
          mk('span', 'forensics-model__label', label),
          mk('span', 'forensics-model__value',
            Utils.formatPercent(model.ai_probability) + ' · eşik ' + Utils.formatPercent(model.threshold)));
        Dom.append(modelsEl, line);
      });
    }

    // Doğrulanmamış model girdisinde kanıt gösterilmez (yanıltıcı olmasın).
    if (evidenceEl && result.validated_input !== false) {
      Utils.arr(ai.evidence).forEach(function (evidence) {
        Dom.append(evidenceEl, Dom.el('li', { text: Utils.text(evidence) }));
      });
    }
  }

  function renderCopyLegacy(report) {
    Dom.text(byId('copy-result'),
      'ORB: ' + copyStatusText(report.copyMove) + ' · AKAZE: ' + copyStatusText(report.akaze));

    var canvas = byId('copy-canvas');
    if (!canvas) return;

    var size = report.analysisSize || { width: 0, height: 0 };
    var items = regionRects(report);
    canvas.width = Utils.num(size.width, 0);
    canvas.height = Utils.num(size.height, 0);

    var ctx = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
    var sourceWidth = Utils.num(size.width, 0);
    var sourceHeight = Utils.num(size.height, 0);
    var scaleX = sourceWidth ? Utils.num(canvas.width, sourceWidth) / sourceWidth : 1;
    var scaleY = sourceHeight ? Utils.num(canvas.height, sourceHeight) / sourceHeight : 1;

    if (ctx && items.length && sourceWidth && sourceHeight) {
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#ff5252';
      items.forEach(function (item) {
        var rect = item.rect;
        ctx.strokeRect(
          rect.x * scaleX,
          rect.y * scaleY,
          Math.max(rect.w * scaleX, 1),
          Math.max(rect.h * scaleY, 1)
        );
      });
    }

    canvas.hidden = items.length === 0;
  }

  function renderOrbLegacy(report) {
    var forgery = report.forgery;
    var previewEl = byId('orb-preview');
    if (previewEl) {
      var visualization = forgery && forgery.visualization ? Utils.text(forgery.visualization) : '';
      if (visualization) {
        previewEl.src = visualization;
        Dom.attr(previewEl, 'src', visualization);
        previewEl.hidden = false;
      } else {
        Dom.attr(previewEl, 'src', null);
        previewEl.hidden = true;
      }
    }

    var countsEl = byId('orb-counts');
    if (countsEl) {
      Dom.text(countsEl, forgery
        ? 'Özellik noktası: ' + Utils.num(forgery.keypoints, 0) +
          ' · Aday eşleşme: ' + Utils.num(forgery.candidate_matches, 0) +
          ' · Tutarlı eşleşme: ' + Utils.num(forgery.consistent_matches, 0)
        : 'Özellik verisi yok.');
    }

    Dom.text(byId('orb-note'), Utils.text(forgery && forgery.note));
  }

  function renderMetadataLegacy(report) {
    Dom.text(byId('metadata'), metadataSummaryText(report.metadata));

    var aiMetadata = report.aiMetadata;
    var matches = aiMetadata ? Utils.arr(aiMetadata.matches) : [];
    Dom.text(byId('ai-result'), aiMetadata
      ? (matches.length ? matches.join(' · ') : 'Yapay zekâ üretim izi bulunmadı.')
      : 'Metadata analizi alınamadı.');

    var fieldsEl = byId('ai-fields');
    if (fieldsEl) {
      Dom.text(fieldsEl, aiMetadata
        ? Utils.num(aiMetadata.inspected_fields, 0) + ' alan incelendi.'
        : '');
    }

    Dom.text(byId('ai-note'), Utils.text(aiMetadata && aiMetadata.note));
  }

  /**
   * Geliştirme dalındaki (dev) eski arayüz kutuları: modül listesi, yaş
   * tahminleri, bulgular. index.html bu kimlikleri artık içermiyor; varsa
   * doldurulur, yoksa sessizce atlanır.
   */
  function renderDevLegacy(report) {
    var modulesEl = byId('modules');
    if (modulesEl) {
      Dom.clear(modulesEl);
      Utils.arr(report.modules).forEach(function (module) {
        var name = Utils.trim(Utils.text(module && (module.name || module.id))) || 'modül';
        Dom.append(modulesEl, Dom.el('li', { text: name + ': ' + statusText(module && module.status) }));
      });
    }

    var predictionsEl = byId('predictions');
    if (predictionsEl) {
      Dom.clear(predictionsEl);
      var faceItems = report.faces && report.faces.status === 'ok' ? Utils.arr(report.faces.faces) : [];
      faceItems.forEach(function (face, index) {
        Dom.append(predictionsEl, Dom.el('li', {
          text: faceTitle(face, index) + ' · ' + faceMeta(face)
        }));
      });
    }

    var findingsEl = byId('findings');
    if (findingsEl) {
      Dom.clear(findingsEl);
      Utils.arr(report.ai && report.ai.evidence).forEach(function (item) {
        Dom.append(findingsEl, Dom.el('li', { text: Utils.text(item) }));
      });
      [report.copyMove && report.copyMove.message, report.akaze && report.akaze.message]
        .filter(Boolean)
        .forEach(function (message) {
          Dom.append(findingsEl, Dom.el('li', { text: Utils.text(message) }));
        });
    }

    Dom.text(byId('results-title'), 'Analiz sonuçları');
    var noResults = byId('no-results');
    if (noResults) noResults.hidden = true;
    Dom.text(byId('status'), NS.Signals.evaluate(report).label);
  }

  function legacyModelList() {
    // The current results table owns its tbody. Only the old list accepts cards.
    var host = byId('forensics-models');
    return host && host.tagName !== 'TABLE' ? host : null;
  }

  function renderLegacy(report) {
    renderFacts(report);
    renderPeopleLegacy(report);
    renderFacesLegacy(report);
    renderForensicsLegacy(report);
    renderCopyLegacy(report);
    renderOrbLegacy(report);
    renderMetadataLegacy(report);
    renderDevLegacy(report);

    var frames = Utils.num((report.image || {}).frames, 1);
    Dom.text(byId('frame-note'), report.note || (frames > 1 ? frames + ' kare (animasyonlu görsel)' : ''));

    var previewEl = byId('preview');
    if (previewEl) {
      if (report.preview) {
        previewEl.src = report.preview;
        Dom.attr(previewEl, 'src', report.preview);
        previewEl.hidden = false;
      } else {
        previewEl.hidden = true;
      }
    }

    var resultEl = byId('result');
    if (resultEl) resultEl.hidden = false;

    var emptyEl = byId('empty');
    if (emptyEl) emptyEl.hidden = true;
  }

  /* ------------------------------------------------------------------ *
   * Prototip panelleri
   * ------------------------------------------------------------------ */
  function kvRow(label, value, note) {
    var row = Dom.el('tr');
    var head = Dom.el('th', { text: label });
    Dom.attr(head, 'scope', 'row');
    if (note) Dom.append(head, mk('span', 'kv__note', note));
    Dom.append(row, head, Dom.el('td', { text: value === undefined || value === null || value === '' ? '—' : String(value) }));
    return row;
  }

  function kvTable(rows) {
    var table = Dom.el('table', { className: 'kv' });
    var body = Dom.el('tbody');
    rows.forEach(function (row) {
      Dom.append(body, row);
    });
    Dom.append(table, body);
    return table;
  }

  function metric(label, iconName, value, hint) {
    var box = Dom.el('div', { className: 'metric' });
    var labelEl = Dom.el('div', { className: 'metric__label' });
    Dom.append(labelEl, icon(iconName), mk('span', '', label));
    Dom.append(box, labelEl, mk('div', { className: 'metric__value' }, value));
    if (hint) Dom.append(box, mk('div', { className: 'metric__hint' }, hint));
    return box;
  }

  function barRow(label, probability, threshold) {
    var percent = Utils.toPercentNumber(probability);
    var row = Dom.el('div', { className: 'bar-row' });
    var head = Dom.el('div', { className: 'bar-row__head' });
    Dom.append(head,
      mk('span', '', label),
      mk('span', '', Utils.formatPercent(probability)));
    var bar = Dom.el('div', { className: 'bar' });
    var fill = Dom.el('div', { className: 'bar__fill' });
    Dom.prop(fill, 'width', percent.toFixed(1) + '%');
    if (threshold !== null && threshold !== undefined) {
      Dom.prop(fill, '--bar-color', NS.Tones.info);
    }
    Dom.append(bar, fill);
    Dom.append(row, head, bar);
    return row;
  }

  function callout(text, warn) {
    return Dom.el('div', {
      className: 'callout' + (warn ? ' callout--warn' : ''),
      text: text
    });
  }

  function sectionTitle(text) {
    return mk('h4', 'section-title', text);
  }

  function renderSummaryPanel(report) {
    var host = byId('panel-summary');
    if (!host) return;
    Dom.clear(host);

    var signals = NS.Signals.evaluate(report);
    var verdict = Dom.el('div', { className: 'verdict' });

    var gauge = Dom.el('div', { className: 'gauge' });
    Dom.prop(gauge, '--value', Utils.clamp(signals.score, 0, 100));
    Dom.prop(gauge, '--gauge-color', signals.color);
    var inner = Dom.el('div', { className: 'gauge__inner' });
    Dom.append(inner, mk('span', 'gauge__value', String(signals.count)), mk('span', 'gauge__label', 'işaret'));
    Dom.append(gauge, inner);

    var right = Dom.el('div');
    Dom.append(right, mk('div', 'verdict__title', signals.label));
    var reasons = Dom.el('ul', { className: 'verdict__reasons' });
    var list = signals.reasons.length ? signals.reasons : ['Hiçbir modül sahtecilik işareti bildirmedi.'];
    list.forEach(function (reason) {
      Dom.append(reasons, Dom.el('li', { text: reason }));
    });
    Dom.append(right, reasons);

    Dom.append(verdict, gauge, right);
    Dom.append(host, verdict);

    var faces = report.faces;
    var faceItems = faces && faces.status === 'ok' ? Utils.arr(faces.faces) : [];
    var ages = faceItems
      .map(function (face) { return Utils.num(face && face.age, NaN); })
      .filter(function (age) { return isFinite(age); });

    var metrics = Dom.el('div', { className: 'metrics' });
    Dom.append(metrics,
      metric('Kişi', 'groups',
        report.people && report.people.status === 'ok' ? String(Utils.num(report.people.count, 0)) : '—',
        report.people ? Utils.trim(Utils.text(report.people.note)) : 'analiz yok'),
      metric('Yüz', 'face',
        faces && faces.status === 'ok' ? String(Utils.num(faces.count, faceItems.length)) : '—',
        faces && faces.status !== 'ok' ? 'analiz yok' : ''),
      metric('Yaş aralığı', 'cake',
        ages.length ? '~' + Math.round(Math.min.apply(null, ages)) + '–' + Math.round(Math.max.apply(null, ages)) : '—',
        ages.length ? ages.length + ' yüzden tahmin' : ''),
      metric('AI modeli', 'smart_toy',
        aiProbability(report.ai) === null ? '—' : Utils.formatPercent(aiProbability(report.ai)),
        report.ai && report.ai.status === 'ok' ? 'yapay üretim olasılığı' : 'kullanılamıyor'),
      metric('Kopya bölge', 'content_copy',
        String(regionRects(report).length),
        'ORB + AKAZE kutuları'),
      metric('Metadata izi', 'policy',
        report.aiMetadata ? String(Utils.arr(report.aiMetadata.matches).length) : '—',
        'üretim aracı eşleşmesi'));
    Dom.append(host, metrics);

    Dom.append(host, sectionTitle('Modül durumları'));
    Dom.append(host, kvTable([
      kvRow('Özellik tabanlı sahtecilik', forgeryStatusText(report.forgery), report.forgery && report.forgery.note),
      kvRow('Kopyala-taşı (ORB)', copyStatusText(report.copyMove)),
      kvRow('Kopyala-taşı (AKAZE)', copyStatusText(report.akaze)),
      kvRow('AI modelleri', aiStatusText(report.ai)),
      kvRow('Metadata', report.aiMetadata
        ? (Utils.arr(report.aiMetadata.matches).length
          ? Utils.arr(report.aiMetadata.matches).join(', ')
          : 'üretim izi bulunmadı')
        : 'analiz alınamadı')
    ]));

    Dom.append(host, callout(NS.Signals.DISCLAIMER + (report.note ? ' ' + report.note : ''), signals.level === 'high'));
  }

  function renderFilePanel(report) {
    var host = byId('panel-file');
    if (!host) return;
    Dom.clear(host);

    var image = report.image || {};
    var width = Utils.num(image.width, 0);
    var height = Utils.num(image.height, 0);
    var ratio = width && height ? (Math.round((width / height) * 100) / 100).toString() : '';
    var frames = Utils.num(image.frames, 0);

    Dom.append(host, sectionTitle('Dosya'));
    Dom.append(host, kvTable([
      kvRow('Biçim', Utils.trim(Utils.text(image.format)) || 'Bilinmiyor'),
      kvRow('Çözünürlük', width && height ? width + ' × ' + height + ' px' : '—'),
      kvRow('Dosya boyutu', Utils.formatBytes(image.bytes)),
      kvRow('Kare sayısı', frames ? String(frames) : '1'),
      kvRow('En-boy oranı', ratio ? ratio + ':1' : '—')
    ]));

    var metadata = report.metadata || {};
    var keys = Object.keys(metadata);
    Dom.append(host, sectionTitle('EXIF / metadata'));
    if (!keys.length) {
      Dom.append(host, callout('Okunabilir metadata alanı yok.'));
    } else {
      Dom.append(host, kvTable(keys.map(function (key) {
        var value = metadata[key];
        return kvRow(key, typeof value === 'object' ? JSON.stringify(value) : Utils.text(value));
      })));
    }

    var aiMetadata = report.aiMetadata;
    if (aiMetadata) {
      Dom.append(host, sectionTitle('Yapay zekâ üretim izleri'));
      var matches = Utils.arr(aiMetadata.matches);
      Dom.append(host, kvTable([
        kvRow('Eşleşen araç', matches.length ? matches.join(', ') : 'yok'),
        kvRow('İncelenen alan', String(Utils.num(aiMetadata.inspected_fields, 0)))
      ]));
      var evidence = Utils.arr(aiMetadata.evidence);
      if (evidence.length) {
        var list = Dom.el('ul', { className: 'verdict__reasons' });
        evidence.forEach(function (item) {
          var field = Utils.trim(Utils.text(item && item.field));
          var marker = Utils.trim(Utils.text(item && item.marker));
          var excerpt = Utils.trim(Utils.text(item && item.excerpt));
          Dom.append(list, Dom.el('li', {
            text: [field, marker, excerpt].filter(Boolean).join(': ')
          }));
        });
        Dom.append(host, list);
      }
      if (aiMetadata.note) Dom.append(host, callout(Utils.text(aiMetadata.note)));
    }

    if (report.note) Dom.append(host, callout(report.note, true));
  }

  function renderFacesPanel(report) {
    var host = byId('panel-faces');
    if (!host) return;
    Dom.clear(host);

    var people = report.people;
    Dom.append(host, sectionTitle('Kişi sayımı'));
    Dom.append(host, kvTable([
      kvRow('Durum', people ? statusText(people.status) : 'alınamadı'),
      kvRow('Kişi sayısı', people && people.status === 'ok' ? String(Utils.num(people.count, 0)) : '—'),
      kvRow('Motor', 'PersonDetector'),
      kvRow('Not', Utils.trim(Utils.text(people && people.note)) || '—')
    ]));

    var faces = report.faces;
    var items = faces && faces.status === 'ok' ? Utils.arr(faces.faces) : [];
    var ages = items
      .map(function (face) { return Utils.num(face && face.age, NaN); })
      .filter(function (age) { return isFinite(age); });
    var average = ages.length
      ? Math.round(ages.reduce(function (total, age) { return total + age; }, 0) / ages.length)
      : null;

    Dom.append(host, sectionTitle('Yüz ve yaş'));
    Dom.append(host, kvTable([
      kvRow('Durum', faces ? statusText(faces.status) : 'alınamadı'),
      kvRow('Yüz sayısı', faces && faces.status === 'ok' ? String(Utils.num(faces.count, items.length)) : '—'),
      kvRow('Ortalama yaş', average === null ? '—' : '~' + average),
      kvRow('En küçük / en büyük', ages.length
        ? '~' + Math.round(Math.min.apply(null, ages)) + ' / ~' + Math.round(Math.max.apply(null, ages))
        : '—'),
      kvRow('Not', Utils.trim(Utils.text(faces && faces.message)) || '—')
    ]));

    if (!items.length) {
      Dom.append(host, callout(faces && faces.message ? Utils.text(faces.message) : 'Yüz bulunamadı.'));
      return;
    }

    var list = Dom.el('div', { className: 'face-list' });
    var sourceSize = report.analysisSize;

    var previewUrl = report.preview;
    var addFaces = function (img) {
      items.forEach(function (face, index) {
        var rect = Geo.faceRect(face && face.bbox);
        var row = Dom.el('div', { className: 'face' });
        var thumb = Dom.el('div', { className: 'face__thumb' });
        if (img && rect) {
          var dataUrl = Images.crop(img, rect, 96);
          if (dataUrl) Dom.prop(thumb, 'backgroundImage', 'url("' + dataUrl + '")');
        }
        var info = Dom.el('div');
        Dom.append(info,
          mk('div', 'face__title', faceTitle(face, index)),
          mk('div', 'face__meta', faceMeta(face)));
        Dom.append(row, thumb, info);
        Dom.append(list, row);
      });
      Dom.append(host, list);
    };

    if (previewUrl && typeof Image === 'function') {
      Images.load(previewUrl, function (img) {
        addFaces(img && img.naturalWidth ? img : null);
      });
    } else {
      addFaces(null);
    }

    if (sourceSize && sourceSize.width) {
      Dom.append(host, callout('Kutular ' + sourceSize.width + ' × ' + sourceSize.height +
        ' px analiz uzayına göre ölçeklenir; önizleme boyutu değişse de konum korunur.'));
    }
  }

  function renderAiPanel(report) {
    var host = byId('panel-ai');
    if (!host) return;
    Dom.clear(host);

    var ai = report.ai;
    Dom.append(host, sectionTitle('Yapay zekâ sahtecilik analizi'));
    Dom.append(host, kvTable([
      kvRow('Durum', ai ? statusText(ai.status) : 'alınamadı'),
      kvRow('Yöntem', Utils.trim(Utils.text(ai && ai.method)) || '—'),
      kvRow('Karar', aiStatusText(ai)),
      kvRow('Uzlaşma', aiConsensusText(ai))
    ]));

    if (!ai || ai.status !== 'ok' || !Utils.isObject(ai.result)) {
      var evidence = Utils.arr(ai && ai.evidence);
      if (evidence.length) {
        var noteList = Dom.el('ul', { className: 'verdict__reasons' });
        evidence.forEach(function (item) {
          Dom.append(noteList, Dom.el('li', { text: Utils.text(item) }));
        });
        Dom.append(host, noteList);
      }
      Dom.append(host, callout('Yapay zekâ modelleri bu görsel için güvenilir tahmin üretemedi.', true));
    } else {
      var result = ai.result;
      if (Utils.isObject(result.algorithm_1) && Utils.isObject(result.algorithm_2)) {
        var pairValidated = result.validated_input !== false;
        Dom.append(host, sectionTitle('Model skorları'));
        [result.algorithm_1, result.algorithm_2].forEach(function (model) {
          if (pairValidated) {
            var label = Utils.trim(Utils.text(model.label_tr)) || Utils.trim(Utils.text(model.label)) || 'Model';
            Dom.append(host, barRow(label, model.ai_probability, model.threshold));
            return;
          }
          Dom.append(host, experimentalScoreRow({
            name: algorithmLabel(model, 'Model'),
            score: Utils.num(model.ai_probability, NaN)
          }));
        });
        if (pairValidated && result.ensemble_ai_probability !== undefined) {
          Dom.append(host, barRow('Birleşik skor', result.ensemble_ai_probability, result.threshold));
        }
        Dom.append(host, kvTable([
          kvRow('Model girdisi doğrulandı mı?', result.validated_input === false ? 'hayır' : 'evet',
            result.validated_input === false ? 'skor yanıltıcı olabilir' : ''),
          kvRow('Modeller aynı yönde mi?', result.consensus === false ? 'hayır' : (result.consensus === true ? 'evet' : '—'))
        ]));
        if (!pairValidated) {
          Dom.append(host, callout(EXPERIMENTAL_SCORE_NOTE +
            '. Bu değerler olasılık veya karar değildir; ana skora katılmaz.', true));
        }
      } else {
        Dom.append(host, sectionTitle('Model skoru'));
        Dom.append(host, barRow(Utils.trim(Utils.text(result.model)) || 'Model', result.ai_probability, result.threshold));
        Dom.append(host, kvTable([
          kvRow('Eşik', Utils.formatPercent(result.threshold)),
          kvRow('Etiket', Utils.trim(Utils.text(result.label)) || '—')
        ]));
      }

      var evidenceItems = Utils.arr(ai.evidence);
      if (evidenceItems.length) {
        Dom.append(host, sectionTitle('Kanıtlar'));
        var evidenceList = Dom.el('ul', { className: 'verdict__reasons' });
        evidenceItems.forEach(function (item) {
          Dom.append(evidenceList, Dom.el('li', { text: Utils.text(item) }));
        });
        Dom.append(host, evidenceList);
      }

      var limitations = Utils.arr(ai.limitations);
      if (limitations.length) {
        Dom.append(host, callout(limitations.join(' '), true));
      }
    }

    // Detectra ana sonucundan bağımsız ikinci hat; yoksa hiçbir şey eklenmez.
    renderComparison(host, ai);
  }

  function renderOrbPanel(report) {
    var host = byId('panel-orb');
    if (!host) return;
    Dom.clear(host);

    var forgery = report.forgery;
    Dom.append(host, sectionTitle('Özellik tabanlı sahtecilik (ORB)'));
    Dom.append(host, kvTable([
      kvRow('Durum', forgery ? statusText(forgery.status) : 'alınamadı'),
      kvRow('Özellik noktası', String(Utils.num(forgery && forgery.keypoints, 0))),
      kvRow('Aday eşleşme', String(Utils.num(forgery && forgery.candidate_matches, 0))),
      kvRow('Tutarlı eşleşme', String(Utils.num(forgery && forgery.consistent_matches, 0))),
      kvRow('Şüpheli bölge', String(Utils.arr(forgery && forgery.regions).length)),
      kvRow('Not', Utils.trim(Utils.text(forgery && forgery.note)) || '—')
    ]));

    Dom.append(host, sectionTitle('Kopyala-taşı eşleşmeleri'));
    Dom.append(host, kvTable([
      kvRow('ORB yöntemi', copyStatusText(report.copyMove)),
      kvRow('ORB tutarlı eşleşme', String(Utils.num(report.copyMove && report.copyMove.inlier_count, 0))),
      kvRow('AKAZE yöntemi', copyStatusText(report.akaze)),
      kvRow('AKAZE tutarlı eşleşme', String(Utils.num(report.akaze && report.akaze.inlier_count, 0))),
      kvRow('Toplam kutu', String(regionRects(report).length))
    ]));

    if (report.copyMove && report.copyMove.message) {
      Dom.append(host, callout(Utils.text(report.copyMove.message)));
    }
    if (report.akaze && report.akaze.message) {
      Dom.append(host, callout(Utils.text(report.akaze.message)));
    }
  }

  /* ------------------------------------------------------------------ *
   * #analysis-details
   * ------------------------------------------------------------------ */
  function fillGroup(groupId, rowsId, noteId, rows, note) {
    var rowsEl = byId(rowsId);
    var group = byId(groupId);
    var noteEl = byId(noteId);

    if (rowsEl) {
      Dom.clear(rowsEl);
      rows.forEach(function (row) {
        Dom.append(rowsEl, row);
      });
    }
    if (group) group.hidden = rows.length === 0;
    if (noteEl) {
      var value = Utils.trim(Utils.text(note));
      noteEl.textContent = value;
      noteEl.hidden = !value;
    }
    return rows.length;
  }

  function renderDetails(report) {
    var ai = report.ai;
    var result = ai && ai.status === 'ok' && Utils.isObject(ai.result) ? ai.result : null;
    var meta = report.metadata || {};
    var aiMetadata = report.aiMetadata;
    var groups = 0;

    groups += fillGroup('detail-forgery', 'detail-forgery-rows', 'detail-forgery-note', [
      kvRow('Durum', report.forgery ? statusText(report.forgery.status) : 'alınamadı'),
      kvRow('Özellik noktası', String(Utils.num(report.forgery && report.forgery.keypoints, 0))),
      kvRow('Aday eşleşme', String(Utils.num(report.forgery && report.forgery.candidate_matches, 0))),
      kvRow('Tutarlı eşleşme', String(Utils.num(report.forgery && report.forgery.consistent_matches, 0))),
      kvRow('Şüpheli bölge', String(Utils.arr(report.forgery && report.forgery.regions).length))
    ], report.forgery && report.forgery.note);

    groups += fillGroup('detail-copy-move', 'detail-copy-move-rows', 'detail-copy-move-note', [
      kvRow('ORB durumu', copyStatusText(report.copyMove)),
      kvRow('ORB eşleşme', String(Utils.num(report.copyMove && report.copyMove.inlier_count, 0))),
      kvRow('ORB bölge', String(Utils.arr(report.copyMove && report.copyMove.regions).length)),
      kvRow('AKAZE durumu', copyStatusText(report.akaze)),
      kvRow('AKAZE eşleşme', String(Utils.num(report.akaze && report.akaze.inlier_count, 0))),
      kvRow('AKAZE bölge', String(Utils.arr(report.akaze && report.akaze.regions).length)),
      kvRow('Çizilen kutu', String(regionRects(report).length), 'önizleme katmanında ölçeklenir')
    ], Utils.firstOf(report.copyMove && report.copyMove.message, report.akaze && report.akaze.message));

    var modelRows = [
      kvRow('Yöntem', Utils.trim(Utils.text(ai && ai.method)) || '—'),
      kvRow('Karar', aiStatusText(ai)),
      kvRow('Uzlaşma', aiConsensusText(ai))
    ];
    if (result) {
      if (Utils.isObject(result.algorithm_1) && Utils.isObject(result.algorithm_2)) {
        var pairValidated = result.validated_input !== false;
        [result.algorithm_1, result.algorithm_2].forEach(function (model, index) {
          modelRows.push(kvRow('Model ' + (index + 1) + ' skoru',
            scoreText(model.ai_probability, pairValidated),
            [algorithmLabel(model, 'Model ' + (index + 1)),
              pairValidated ? '' : EXPERIMENTAL_SCORE_NOTE].filter(Boolean).join(' · ')));
        });
        if (pairValidated) {
          modelRows.push(kvRow('Birleşik skor', Utils.formatPercent(result.ensemble_ai_probability)));
        }
        modelRows.push(kvRow('Girdi doğrulandı', pairValidated ? 'evet' : 'hayır',
          pairValidated ? '' : EXPERIMENTAL_SCORE_NOTE));
      } else {
        modelRows.push(kvRow('Model skoru', Utils.formatPercent(result.ai_probability)));
        modelRows.push(kvRow('Eşik', Utils.formatPercent(result.threshold)));
        modelRows.push(kvRow('Etiket', Utils.trim(Utils.text(result.label)) || '—'));
      }
    }

    // Detectra yanında çalışan ikinci hat: iki algoritma ayrı ayrı listelenir,
    // birleşik skor üretilmez ve ana skorla karıştırılmaz.
    var comparison = report.aiComparison;
    var comparisonModelsList = comparisonModels(comparison);
    var comparisonInputValid = comparisonValidated(comparison);
    if (comparison) {
      modelRows.push(kvRow('Karşılaştırma durumu', statusText(comparison.status),
        Utils.trim(Utils.text(comparison.method)) || ''));
      comparisonModelsList.forEach(function (model) {
        modelRows.push(kvRow(model.name, scoreText(model.score, comparisonInputValid),
          [model.paradigm,
            comparisonInputValid ? model.labelTr : EXPERIMENTAL_SCORE_NOTE].filter(Boolean).join(' · ')));
      });
      if (!comparisonModelsList.length) {
        modelRows.push(kvRow('Karşılaştırma algoritmaları',
          comparison.status === 'ok' ? 'skor yok' : statusText(comparison.status),
          'ana skor yalnızca Detectra sonucudur'));
      }
      if (comparisonInputValid || comparison.status !== 'ok') {
        textList(comparison.evidence).forEach(function (item, index) {
          modelRows.push(kvRow('Karşılaştırma kanıtı ' + (index + 1), item));
        });
      }
    }

    var evidenceItems = Utils.arr(ai && ai.evidence);
    groups += fillGroup('detail-ai-models', 'detail-ai-models-rows', 'detail-ai-models-note',
      modelRows.concat(evidenceItems.map(function (item, index) {
        return kvRow('Kanıt ' + (index + 1), Utils.text(item));
      })),
      textList(ai && ai.limitations).concat(textList(comparison && comparison.limitations)).join(' '));

    var people = report.people;
    groups += fillGroup('detail-people', 'detail-people-rows', 'detail-people-note', [
      kvRow('Durum', people ? statusText(people.status) : 'alınamadı'),
      kvRow('Kişi sayısı', people && people.status === 'ok' ? String(Utils.num(people.count, 0)) : '—'),
      kvRow('Kutu sayısı', String(Utils.arr(people && people.boxes).length), 'en fazla 100 kutu çizilir'),
      kvRow('Motor', 'PersonDetector')
    ], people && people.note);

    var faces = report.faces;
    var faceItems = faces && faces.status === 'ok' ? Utils.arr(faces.faces) : [];
    groups += fillGroup('detail-faces', 'detail-faces-rows', 'detail-faces-note',
      [
        kvRow('Durum', faces ? statusText(faces.status) : 'alınamadı'),
        kvRow('Yüz sayısı', faces && faces.status === 'ok' ? String(Utils.num(faces.count, faceItems.length)) : '—')
      ].concat(faceItems.slice(0, 40).map(function (face, index) {
        var value = (face.age !== null && face.age !== undefined)
          ? '~' + Math.round(Utils.num(face.age, 0)) + ' yaş'
          : 'yaş yok';
        return kvRow(faceTitle(face, index), value, faceMeta(face));
      })).concat(faceItems.length > 40 ? [kvRow('Not', 'İlk 40 yüz listelendi.')] : []),
      faces && faces.message);

    var metadataRows = Object.keys(meta).map(function (key) {
      var value = meta[key];
      return kvRow(key, typeof value === 'object' ? JSON.stringify(value) : Utils.text(value));
    });
    if (!metadataRows.length) metadataRows.push(kvRow('Metadata', 'Okunabilir metadata alanı yok.'));
    groups += fillGroup('detail-metadata', 'detail-metadata-rows', 'detail-metadata-note',
      metadataRows.concat([
        kvRow('Biçim', Utils.trim(Utils.text(report.image && report.image.format)) || 'Bilinmiyor'),
        kvRow('Çözünürlük', Utils.num(report.image && report.image.width, 0) + ' × ' +
          Utils.num(report.image && report.image.height, 0) + ' px'),
        kvRow('Dosya boyutu', Utils.formatBytes(report.image && report.image.bytes))
      ]), '');

    groups += fillGroup('detail-ai-metadata', 'detail-ai-metadata-rows', 'detail-ai-metadata-note',
      [
        kvRow('Eşleşen araç', Utils.arr(aiMetadata && aiMetadata.matches).join(', ') || 'yok'),
        kvRow('İncelenen alan', String(Utils.num(aiMetadata && aiMetadata.inspected_fields, 0)))
      ].concat(Utils.arr(aiMetadata && aiMetadata.evidence).map(function (item) {
        var parts = [
          Utils.trim(Utils.text(item && item.field)),
          Utils.trim(Utils.text(item && item.marker))
        ].filter(Boolean);
        var excerpt = Utils.trim(Utils.text(item && item.excerpt));
        return kvRow(parts.join(': ') || 'İz', excerpt || '—');
      })), aiMetadata && aiMetadata.note);

    var moduleRows = Utils.arr(report.modules).map(function (module) {
      var name = Utils.trim(Utils.text(module && (module.name || module.id))) || 'modül';
      return kvRow(name, statusText(module && module.status), Utils.trim(Utils.text(module && module.message)));
    });

    groups += fillGroup('detail-runtime', 'detail-runtime-rows', 'detail-runtime-note', [
      kvRow('Analiz uzayı', Utils.num(report.analysisSize && report.analysisSize.width, 0) + ' × ' +
        Utils.num(report.analysisSize && report.analysisSize.height, 0) + ' px',
        'kişi/yüz/bölge koordinatları bu uzayda'),
      kvRow('Katman kutusu', String(overlayBoxCount(report)), 'en fazla ' + Config.limits.maxOverlayItems + ' öğe'),
      kvRow('İstemci ölçümü', report.elapsedMs !== undefined ? Utils.formatMs(report.elapsedMs) : '—'),
      kvRow('Sunucu yanıtı', report.raw && report.raw.note ? Utils.text(report.raw.note) : 'ek not yok')
    ].concat(moduleRows), '');

    var details = byId('analysis-details');
    if (details) details.hidden = groups === 0;

    var emptyEl = byId('details-empty');
    if (emptyEl) emptyEl.hidden = groups !== 0;

    var summary = byId('details-summary');
    if (summary) {
      if (groups === 0) {
        summary.hidden = true;
      } else {
        summary.hidden = false;
        summary.textContent = groups + ' grup';
        summary.className = 'badge badge--info';
      }
    }
  }

  function overlayBoxCount(report) {
    var count = 0;
    if (report.people && report.people.status === 'ok') {
      count += Math.min(Utils.arr(report.people.boxes).length, Config.limits.maxOverlayItems);
    }
    if (report.faces && report.faces.status === 'ok') {
      count += Math.min(Utils.arr(report.faces.faces).length, Config.limits.maxOverlayItems);
    }
    count += Math.min(regionRects(report).length, Config.limits.maxOverlayItems);
    return count;
  }

  /* ------------------------------------------------------------------ *
   * Modül listeleri, durum makinesi, dosya bilgisi
   * ------------------------------------------------------------------ */
  var MODULE_ICONS = {
    file: 'image',
    forgery: 'fingerprint',
    ai: 'smart_toy',
    people: 'groups',
    faces: 'face',
    metadata: 'memory'
  };

  function moduleItem(def, statusText) {
    var item = Dom.el('li', { className: 'module' });
    var iconBox = Dom.el('span', { className: 'module__icon' });
    Dom.append(iconBox, icon(MODULE_ICONS[def.id] || 'check_circle'));
    Dom.append(item,
      iconBox,
      mk('span', 'module__title', def.title),
      mk('span', 'module__engine', def.engine + (statusText ? ' · ' + statusText : '')));
    return item;
  }

  function renderModuleList(hostId, report) {
    var host = byId(hostId);
    if (!host) return;
    Dom.clear(host);
    var nodes = Config.modules.map(function (def) {
      return moduleItem(def, report ? moduleResultText(def.id, report) : 'sırada');
    });
    Dom.append(host, nodes);
  }

  function moduleResultText(id, report) {
    switch (id) {
      case 'file':
        return 'okundu';
      case 'forgery':
        return report.forgery ? statusText(report.forgery.status) : 'alınamadı';
      case 'ai':
        return report.ai ? statusText(report.ai.status) : 'alınamadı';
      case 'people':
        return report.people ? Utils.num(report.people.count, 0) + ' kişi' : 'alınamadı';
      case 'faces':
        return report.faces ? Utils.num(report.faces.count, 0) + ' yüz' : 'alınamadı';
      case 'metadata':
        return Object.keys(report.metadata || {}).length + ' alan';
      default:
        return 'tamam';
    }
  }

  function setBadge(text, modifier) {
    var badge = byId('status-badge');
    if (!badge) return;
    badge.textContent = text;
    badge.className = 'badge badge--' + (modifier || 'neutral');
  }

  function setStep(active, done) {
    var stepper = byId('stepper');
    if (!stepper || !stepper.children) return;
    for (var i = 0; i < stepper.children.length; i += 1) {
      var item = stepper.children[i];
      if (!item) continue;
      var index = i + 1;
      Dom.cls(item, 'is-active', index === active);
      Dom.cls(item, 'is-done', index < (done === undefined ? active : done));
    }
  }

  var View = NS.View = {
    byId: byId,

    init: function () {
      renderModuleList('module-list-idle', null);
      setBadge('Görsel bekleniyor', 'neutral');
      setStep(1);
      View.setState('idle');
      return View;
    },

    setState: function (state) {
      var states = ['idle', 'loading', 'error', 'result'];
      states.forEach(function (name) {
        var el = byId('state-' + name);
        if (el) el.hidden = name !== state;
      });
      var scan = byId('scan');
      if (scan) scan.hidden = state !== 'loading';
      switch (state) {
        case 'loading':
          setBadge('İnceleniyor…', 'info');
          setStep(2);
          renderModuleList('module-list-progress', null);
          break;
        case 'error':
          setBadge('Analiz tamamlanamadı', 'danger');
          setStep(2, 2);
          break;
        case 'result':
          setBadge('Analiz tamamlandı', 'ok');
          setStep(3, 3);
          break;
        default:
          setBadge('Görsel bekleniyor', 'neutral');
          setStep(1, 1);
      }
      return View;
    },

    setBusy: function (busy) {
      Dom.enable(byId('analyze-btn'), !busy);
      Dom.enable(byId('reset-btn'), !busy);
      Dom.enable(byId('submit'), !busy);
      Dom.enable(byId('image'), !busy);
      Dom.enable(byId('file-input'), !busy);
      var changeBtn = byId('change-btn');
      if (changeBtn) changeBtn.disabled = !!busy;
      return View;
    },

    error: function (message) {
      var text = Utils.trim(Utils.text(message)) || 'Bilinmeyen hata.';
      Dom.text(byId('error-text'), text);
      Dom.text(byId('error'), text);
      View.setState('error');
      View.announce('Hata: ' + text);
      return View;
    },

    clearError: function () {
      Dom.text(byId('error-text'), '');
      Dom.text(byId('error'), '');
      return View;
    },

    announce: function (message) {
      // #live-region durum makinesini (idle/loading/error/result) kapsar;
      // bu yüzden içeriği asla temizlenmez, yalnızca ekran okuyucu metni yazılır.
      var region = byId('live-region');
      if (!region || typeof region.append !== 'function') return View;
      var announcer = byId('js-announcer');
      if (!announcer) {
        announcer = Dom.el('p', { id: 'js-announcer' });
        els['js-announcer'] = announcer;
        Dom.attr(announcer, 'aria-live', 'polite');
        Dom.prop(announcer, 'position', 'absolute');
        Dom.prop(announcer, 'width', '1px');
        Dom.prop(announcer, 'height', '1px');
        Dom.prop(announcer, 'overflow', 'hidden');
        Dom.prop(announcer, 'clip', 'rect(0 0 0 0)');
        Dom.prop(announcer, 'whiteSpace', 'nowrap');
        Dom.append(region, announcer);
      }
      Dom.text(announcer, message);
      return View;
    },

    setFileInfo: function (file) {
      var meta = byId('file-meta');
      if (meta) meta.hidden = false;

      var name = Utils.text(file && file.name) || 'Görsel';
      Dom.text(byId('file-name'), name);

      var details = [];
      if (file && file.type) details.push(Utils.text(file.type));
      if (file && file.size) details.push(Utils.formatBytes(file.size));
      Dom.text(byId('file-details'), details.join(' · ') || 'Analiz için hazır');

      var empty = byId('dz-empty');
      if (empty) empty.hidden = true;

      var controls = byId('overlay-controls');
      if (controls) controls.hidden = false;
      return View;
    },

    showPreview: function (url) {
      var preview = byId('preview');
      var image = byId('preview-img');
      if (image && url) {
        image.src = url;
        Dom.attr(image, 'src', url);
      }
      if (preview) preview.hidden = !url;
      var empty = byId('dz-empty');
      if (empty) empty.hidden = !!url;
      return View;
    },

    clearPreview: function () {
      var preview = byId('preview');
      if (preview) preview.hidden = true;
      var image = byId('preview-img');
      if (image) Dom.attr(image, 'src', null);
      var overlay = byId('overlay');
      if (overlay) Dom.clear(overlay);
      return View;
    },

    reset: function () {
      View.clearPreview();
      View.clearError();
      var meta = byId('file-meta');
      if (meta) meta.hidden = true;
      var empty = byId('dz-empty');
      if (empty) empty.hidden = false;
      var controls = byId('overlay-controls');
      if (controls) controls.hidden = true;
      var details = byId('analysis-details');
      if (details) details.hidden = true;
      ['panel-summary', 'panel-file', 'panel-faces', 'panel-ai', 'panel-orb'].forEach(function (id) {
        var panel = byId(id);
        if (panel) Dom.clear(panel);
      });
      Dom.clear(byId('overlay'));
      Dom.clear(byId('faces-list'));
      Dom.clear(legacyModelList());
      Dom.clear(byId('detail-ai-models-rows'));
      Dom.clear(byId('forensics-evidence'));
      Dom.clear(byId('facts'));
      var resultEl = byId('result');
      if (resultEl) resultEl.hidden = true;
      View.selectTab(0);
      View.setState('idle');
      View.announce('Yeni görsel bekleniyor.');
      return View;
    },

    selectTab: function (index) {
      var ids = ['panel-summary', 'panel-file', 'panel-faces', 'panel-ai', 'panel-orb'];
      var target = Utils.clamp(Utils.num(index, 0), 0, ids.length - 1);
      ids.forEach(function (id, position) {
        var panel = byId(id);
        if (panel) panel.hidden = position !== target;
      });
      var tabs = byId('result-tabs');
      if (tabs && typeof tabs.activeTabIndex === 'number' && tabs.activeTabIndex !== target) {
        tabs.activeTabIndex = target;
      }
      return View;
    },

    setOverlayVisibility: function (kind, visible) {
      var overlay = byId('overlay');
      if (!overlay) return View;
      Dom.cls(overlay, 'hide-' + kind, !visible);
      return View;
    },

    toggleDetails: function () {
      var body = byId('analysis-details-body');
      var toggle = byId('details-toggle');
      if (!body) return View;
      var next = body.hidden;
      body.hidden = !next;
      var label = next ? 'Gizle' : 'Göster';
      if (toggle) toggle.textContent = label;
      Dom.attr(toggle, 'aria-expanded', next ? 'true' : 'false');
      return View;
    },

    snackbar: function (message, kind) {
      var bar = byId('snackbar');
      if (!bar) return View;
      Dom.text(byId('snackbar-text'), message);
      var icons = { error: 'error', warn: 'warning', ok: 'check_circle', info: 'info' };
      Dom.text(byId('snackbar-icon'), icons[kind] || 'info');
      bar.hidden = false;
      bar.className = 'snackbar snackbar--' + (kind || 'info');
      if (View._snackTimer && typeof root.clearTimeout === 'function') {
        root.clearTimeout(View._snackTimer);
      }
      if (typeof root.setTimeout === 'function') {
        View._snackTimer = root.setTimeout(function () {
          bar.hidden = true;
        }, 4500);
        if (View._snackTimer && typeof View._snackTimer.unref === 'function') {
          View._snackTimer.unref();
        }
      }
      return View;
    },

    render: function (report) {
      renderSummaryPanel(report);
      renderFilePanel(report);
      renderFacesPanel(report);
      renderAiPanel(report);
      renderOrbPanel(report);
      renderOverlay(report);
      renderDetails(report);
      renderModuleList('module-list-progress', report);
      renderLegacy(report);
      View.selectTab(0);
      View.announce('Analiz tamamlandı. ' + NS.Signals.evaluate(report).label + '.');
      return View;
    }
  };

  // Önizleme görselinin ölçeklenmesi sonrası katman yüzdeleri korunur;
  // pencere yeniden boyutlandığında ek işlem gerekmez.
  NS.Images = Images;
})(typeof globalThis !== 'undefined' ? globalThis : this);

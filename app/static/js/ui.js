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
        return 'Öznitelik eşleşmesi şüphesi (' + Utils.num((forgery.regions || []).length, 0) + ' bölge çifti)';
      case 'no_evidence':
      case 'no_copy_evidence':
        return 'Öznitelik eşleşmesi bulunmadı.';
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
        return 'kopyala-taşı şüphesi (' + Utils.num(matches, 0) + ' tutarlı eşleşme)';
      case 'no_evidence':
        return 'kopyala-taşı işareti bulunmadı';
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

  /* ------------------------------------------------------------------ *
   * Metadata: "okunan içerik alanı" ile "AI üretim izi" AYRI anlatılır.
   * Sunucu ai_metadata içinde descriptive_fields (teknik JFIF hariç),
   * partial, inspected_fields, matches, evidence ve status verir. Alanlar
   * gelmezse metadata anahtarlarından güvenli bir yedek hesaplanır.
   * ------------------------------------------------------------------ */
  var TECHNICAL_METADATA_KEYS = ['dpi', 'density', 'resolution', 'xresolution', 'yresolution',
    'x_resolution', 'y_resolution', 'bits', 'bits_per_sample', 'compression', 'icc_profile', 'exif_offset'];

  function isTechnicalMetadataKey(key) {
    var normalized = Utils.trim(Utils.text(key)).toLowerCase().replace(/[\s-]+/g, '_');
    var compact = normalized.replace(/_/g, '');
    if (compact.indexOf('jfif') !== -1) return true;
    for (var i = 0; i < TECHNICAL_METADATA_KEYS.length; i += 1) {
      if (compact === TECHNICAL_METADATA_KEYS[i].replace(/_/g, '')) return true;
    }
    return false;
  }

  function metadataFieldCount(aiMetadata, metadata) {
    if (Utils.isObject(aiMetadata) && aiMetadata.descriptive_fields !== undefined && aiMetadata.descriptive_fields !== null) {
      var declared = Utils.num(aiMetadata.descriptive_fields, NaN);
      if (isFinite(declared) && declared >= 0) return declared;
    }
    var source = Utils.isObject(metadata) ? metadata : {};
    return Object.keys(source).filter(function (key) {
      return !isTechnicalMetadataKey(key);
    }).length;
  }

  /** Kişi ve yüz sayıları ayrı modüllerden gelir; asla biri diğerinden türetilmez. */
  function peopleFacesText(peopleCount, faceCount) {
    if (peopleCount === null && faceCount === null) return 'Kişi ve yüz analizi alınamadı.';
    var text = (peopleCount === null ? 'kişi: analiz yok' : peopleCount + ' kişi') + ' · ' +
      (faceCount === null ? 'yüz: analiz yok' : faceCount + ' yüz');
    if (peopleCount !== null && faceCount !== null && peopleCount !== faceCount) {
      text += ' · ayrı modüller, sayılar eşit olmak zorunda değil';
    }
    return text;
  }

  /** Metadata durumunu tek yerden, ayrıştırılmış biçimde döndürür. */
  function metadataBrief(aiMetadata, metadata) {
    var hasAiMetadata = Utils.isObject(aiMetadata);
    var fields = metadataFieldCount(aiMetadata, metadata);
    var matches = hasAiMetadata ? Utils.arr(aiMetadata.matches) : [];
    var evidence = hasAiMetadata ? Utils.arr(aiMetadata.evidence) : [];
    var inspectedRaw = hasAiMetadata ? Utils.num(aiMetadata.inspected_fields, NaN) : NaN;
    var inspected = isFinite(inspectedRaw) ? inspectedRaw : null;
    var partial = !!(hasAiMetadata && aiMetadata.partial === true);
    var state = 'unavailable';
    if (hasAiMetadata && aiMetadata.status !== 'unavailable') {
      if (aiMetadata.status === 'error') state = 'error';
      else if (matches.length) state = 'matched';
      else if (!fields) state = partial ? 'partial' : 'empty';
      else if (partial) state = 'partial';
      else state = 'clean';
    }

    var readText = fields ? fields + ' içerik alanı' : 'içerik alanı okunamadı';
    var traceText = matches.length ? matches.length + ' AI izi' : 'AI izi yok';
    var texts = {
      unavailable: 'Metadata analizi alınamadı.',
      error: 'Metadata okunamadı' + (inspected ? ' (' + inspected + ' alan denendi)' : ' (okuma hatası)') + '.',
      empty: 'Okunabilir içerik alanı yok (teknik JFIF hariç) · ' + traceText + '.',
      partial: fields
        ? fields + ' içerik alanı okundu (kısmi; teknik JFIF hariç) · ' + traceText + '.'
        : 'Okuma kısmi, içerik alanı alınamadı · ' + traceText + '.',
      clean: readText + ' okundu (teknik JFIF hariç) · ' + traceText + '.',
      matched: readText + (partial ? ' okundu (kısmi) · ' : ' okundu · ') + traceText + ': ' + matches.join(', ') + '.'
    };

    return {
      state: state,
      fields: fields,
      inspected: inspected,
      partial: partial,
      matches: matches,
      evidence: evidence,
      matchesCount: matches.length,
      readText: readText,
      traceText: traceText,
      text: texts[state] || texts.unavailable
    };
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
    if (Utils.aiSuspect(result, probability, threshold)) {
      return model + ' · AI üretimi şüphesi (' + Utils.aiPercent(probability, threshold) +
        ', eşik ' + Utils.formatPercent(threshold) + ')';
    }
    return model + ' · Doğal görsel eğilimi (' + Utils.aiPercent(probability, threshold) +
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
    return 'Detectra model skoru: ' + Utils.aiPercent(probability, threshold) +
      (threshold === null ? '' : ' · eşik ' + Utils.formatPercent(threshold)) + suffix;
  }

  /* ------------------------------------------------------------------ *
   * Üç algoritma: Detectra ana sonucu + ayrı eğitimli HGB/RF hattı
   * Ana skor ile ikinci hat hiçbir yerde birleştirilmez; birleşik yapay
   * skor üretilmez. Skorlar sunucudan geldiği gibi gösterilir.
   * ------------------------------------------------------------------ */
  var EXPERIMENTAL_SCORE_NOTE = 'Deneysel skor · yalnızca 32×32 CIFAKE ile eğitildi';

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
      return 'Yüz ' + id + ' → Kişi ' + personId;
    }
    if (status === 'ambiguous') return 'Yüz ' + id + ' → Kişi eşleşmesi belirsiz';
    if (status === 'unmatched') return 'Yüz ' + id + ' → Kişi eşleşmedi';
    if (personId !== null && personId !== undefined && Utils.num(personId, 0) > 0) {
      return 'Yüz ' + id + ' → Kişi ' + personId;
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
   * ORB bölgeleri — iki ayrı yöntem, tek türetme
   *
   * Backend iki bağımsız ORB hattı döndürür ve ikisi karıştırılmamalıdır:
   *   forgery  → öznitelik eşleşmesi. regions[] içindeki her giriş
   *              {source_box, target_box} çiftidir; yalnız
   *              status='suspicious' iken bölge üretir.
   *   copyMove → kopyala-taşı eşleşmesi. regions[] düz koordinat
   *              listesidir ([kaynak, hedef]); yalnız
   *              status='suspected' iken bölge üretir.
   * Çizim, sayaçlar, özet ve ayrıntılar bu tek planı kullanır; kişi ve
   * yüz kutuları hiçbir zaman ORB sayaçlarına karışmaz.
   * ------------------------------------------------------------------ */
  var ORB_METHODS = [
    {
      key: 'forgery',
      status: 'suspicious',
      name: 'Öznitelik ORB',
      title: 'Öznitelik eşleşmesi (ORB)',
      candidateField: 'candidate_matches',
      consistentField: 'consistent_matches',
      sourceLabel: 'kaynak kutu',
      targetLabel: 'hedef kutu'
    },
    {
      key: 'copyMove',
      status: 'suspected',
      name: 'Kopyala-taşı ORB',
      title: 'Kopyala-taşı eşleşmesi (ORB)',
      candidateField: 'match_count',
      consistentField: 'inlier_count',
      sourceLabel: 'kaynak bölge',
      targetLabel: 'hedef bölge'
    }
  ];

  function positiveRect(rect) {
    return !!rect && isFinite(rect.x) && isFinite(rect.y) &&
      isFinite(rect.w) && isFinite(rect.h) && rect.w > 0 && rect.h > 0;
  }

  function orbRegionBoxes(boxes, region, method, index) {
    if (!region) return 0;
    // forgery: {source_box, target_box}
    if (Utils.isObject(region) && (region.source_box || region.target_box)) {
      var source = Geo.rect(region.source_box);
      var target = Geo.rect(region.target_box);
      var pushed = 0;
      if (positiveRect(source)) {
        boxes.push({ rect: source, kind: 'orb', label: method.name + ' · ' + method.sourceLabel });
        pushed += 1;
      }
      if (positiveRect(target)) {
        boxes.push({ rect: target, kind: 'orb', label: method.name + ' · ' + method.targetLabel });
        pushed += 1;
      }
      return pushed;
    }
    // copy_move: düz koordinatlar ([kaynak, hedef])
    var rect = Geo.rect(region);
    if (!positiveRect(rect)) return 0;
    var role = index === 0 ? method.sourceLabel : (index === 1 ? method.targetLabel : 'bölge');
    boxes.push({ rect: rect, kind: 'orb', label: method.name + ' · ' + role });
    return 1;
  }

  function orbMethodPlan(report, method) {
    var data = report || {};
    var payload = Utils.isObject(data[method.key]) ? data[method.key] : null;
    var active = !!payload && payload.status === method.status;
    var regions = active ? Utils.arr(payload.regions) : [];
    var boxes = [];
    var skipped = 0;

    regions.forEach(function (region, index) {
      if (orbRegionBoxes(boxes, region, method, index) === 0) skipped += 1;
    });

    return {
      method: method,
      payload: payload,
      active: active,
      status: payload ? statusText(payload.status) : 'alınamadı',
      pairs: Math.floor(boxes.length / 2),
      boxes: boxes.length,
      incomplete: boxes.length % 2,
      skipped: skipped,
      candidate: active ? Utils.num(payload[method.candidateField], 0) : 0,
      consistent: active ? Utils.num(payload[method.consistentField], 0) : 0,
      rects: boxes
    };
  }

  function orbPlan(report) {
    var methods = ORB_METHODS.map(function (method) {
      return orbMethodPlan(report, method);
    });
    var rects = [];
    var totalBoxes = 0;
    var totalPairs = 0;
    methods.forEach(function (item) {
      rects = rects.concat(item.rects);
      totalBoxes += item.boxes;
      totalPairs += item.pairs;
    });
    return { methods: methods, rects: rects, totalBoxes: totalBoxes, totalPairs: totalPairs };
  }

  // Tek türetme: çizim, sayaçlar, özet ve ayrıntılar buradan beslenir.
  function regionRects(report) {
    return orbPlan(report).rects;
  }

  /* ------------------------------------------------------------------ *
   * Katman (overlay) kutuları — yüzde tabanlı, ölçekten bağımsız
   * ------------------------------------------------------------------ */
  function overlayBox(kind, rect, size, label, index) {
    var percent = Geo.percent(rect, size);
    if (!percent) return null;
    var box = Dom.el('div', { className: 'box box--' + kind });
    Dom.prop(box, 'left', percent.left.toFixed(3) + '%');
    Dom.prop(box, 'top', percent.top.toFixed(3) + '%');
    Dom.prop(box, 'width', Math.max(percent.width, 0.4).toFixed(3) + '%');
    Dom.prop(box, 'height', Math.max(percent.height, 0.4).toFixed(3) + '%');
    if (label) {
      var number = String(Utils.num(index, 0) + 1);
      var labelEl = Dom.el('span', {
        className: 'box__label',
        attrs: { 'data-kind': kind, 'data-index': number, title: label }
      });
      Dom.append(labelEl,
        mk('span', 'box__label__num', number),
        mk('span', 'box__label__full', label));
      Dom.append(box, labelEl);
      Dom.attr(box, 'aria-label', label);
    }
    return box;
  }

  /* ------------------------------------------------------------------ *
   * Etiket yerleşimi: kutular ASLA kaydırılmaz. Her etiket kutunun
   * çevresindeki aday konumlara sığdırılır; hiçbiri çakışmıyorsa tam
   * etiket, dar/çakışık alanda yalnızca sıra numarası gösterilir.
   * Tam etiket title/aria-label'da ve Kişi & yaş / ayrıntı listelerinde kalır.
   * ------------------------------------------------------------------ */
  var OVERLAY_HIDE_CLASS = { person: 'hide-person', face: 'hide-face', orb: 'hide-orb' };
  var overlayLayoutSchedule = null;
  var overlayLayoutTries = 0;
  var OVERLAY_LAYOUT_MAX_TRIES = 24;

  function overlayHasClass(overlay, name) {
    if (!overlay || !name) return false;
    if (overlay.classList && typeof overlay.classList.contains === 'function') {
      return overlay.classList.contains(name);
    }
    return (' ' + Utils.text(overlay.className) + ' ').indexOf(' ' + name + ' ') !== -1;
  }

  function overlayKindVisible(overlay, kind) {
    var hide = OVERLAY_HIDE_CLASS[kind];
    return hide ? !overlayHasClass(overlay, hide) : true;
  }

  function overlayLabels(overlay) {
    if (!overlay || typeof overlay.querySelectorAll !== 'function') return [];
    var result = [];
    /* Utils.arr yalnızca gerçek dizileri kabul eder; NodeList'i elle geziyoruz. */
    var nodes = overlay.querySelectorAll('.box');
    for (var index = 0; index < nodes.length; index += 1) {
      var box = nodes[index];
      var label = typeof box.querySelector === 'function' ? box.querySelector('.box__label') : null;
      if (label) result.push({ box: box, label: label });
    }
    return result;
  }

  function rectOverlap(a, b) {
    var width = Math.min(a.right, b.right) - Math.max(a.left, b.left);
    var height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    return width > 0 && height > 0 ? width * height : 0;
  }

  function labelCandidates(rect, size, gap) {
    var width = size.width;
    var height = size.height;
    return [
      { left: rect.left, top: rect.top - height - gap },
      { left: rect.right - width, top: rect.top - height - gap },
      { left: rect.left + (rect.right - rect.left) / 2 - width / 2, top: rect.top - height - gap },
      { left: rect.left + gap, top: rect.top + gap },
      { left: rect.right - width - gap, top: rect.top + gap },
      { left: rect.left, top: rect.bottom + gap },
      { left: rect.right - width, top: rect.bottom + gap },
      { left: rect.left + gap, top: rect.bottom - height - gap },
      { left: rect.right + gap, top: rect.top },
      { left: rect.left - width - gap, top: rect.top }
    ];
  }

  function pickLabelSpot(bounds, placed, boxes, own, rect, size, gap) {
    var candidates = labelCandidates(rect, size, gap);
    var best = null;
    candidates.forEach(function (candidate) {
      var left = Math.min(Math.max(candidate.left, 0), Math.max(bounds.width - size.width, 0));
      var top = Math.min(Math.max(candidate.top, 0), Math.max(bounds.height - size.height, 0));
      var area = { left: left, top: top, right: left + size.width, bottom: top + size.height };
      var labelOverlap = placed.reduce(function (total, item) {
        return total + rectOverlap(area, item);
      }, 0);
      var boxOverlap = boxes.reduce(function (total, item) {
        return item === own ? total : total + rectOverlap(area, item);
      }, 0);
      var score = labelOverlap * 1000 + boxOverlap;
      if (!best || score < best.score) best = { left: left, top: top, score: score, labelOverlap: labelOverlap };
    });
    return best;
  }

  function labelGridSpot(bounds, placed, rect, size) {
    /* Kutu çevresindeki adaylar doluysa tüm katmanı tarayıp en yakın boş yeri bul. */
    var stepX = Math.max(6, Math.round(size.width / 2));
    var stepY = Math.max(6, Math.round(size.height));
    var best = null;
    for (var top = 0; top <= bounds.height - size.height; top += stepY) {
      for (var left = 0; left <= bounds.width - size.width; left += stepX) {
        var area = { left: left, top: top, right: left + size.width, bottom: top + size.height };
        var overlap = placed.reduce(function (total, item) {
          return total + rectOverlap(area, item);
        }, 0);
        var dx = Math.max(0, Math.max(rect.left - area.right, area.left - rect.right));
        var dy = Math.max(0, Math.max(rect.top - area.bottom, area.top - rect.bottom));
        var score = overlap * 1000 + dx + dy;
        if (!best || score < best.score) best = { left: left, top: top, score: score, labelOverlap: overlap };
        if (!overlap && !dx && !dy) return best;
      }
    }
    return best;
  }

  function overlayLabelLayout(overlay) {
    if (!overlay || typeof overlay.getBoundingClientRect !== 'function') return;
    var overlayRect = overlay.getBoundingClientRect();
    if (!overlayRect.width || !overlayRect.height) {
      /* Görsel henüz yerleşmediyse (yükleniyor / panel kapalı) birkaç kez dene. */
      retryOverlayLayout(overlay);
      return;
    }
    overlayLayoutTries = 0;

    var entries = overlayLabels(overlay).filter(function (entry) {
      return overlayKindVisible(overlay, entry.label.getAttribute('data-kind'));
    });
    if (!entries.length) return;

    var boxes = entries.map(function (entry) {
      var boxRect = entry.box.getBoundingClientRect();
      var rect = {
        left: boxRect.left - overlayRect.left,
        top: boxRect.top - overlayRect.top,
        right: boxRect.right - overlayRect.left,
        bottom: boxRect.bottom - overlayRect.top
      };
      return { entry: entry, rect: rect, boxRect: boxRect };
    });
    var bounds = { width: overlayRect.width, height: overlayRect.height };
    var gap = 2;
    var placed = [];
    /* Çok dar katmanda tam etiket hiç denenmez, doğrudan numara kullanılır. */
    var tiny = bounds.width < 72 || bounds.height < 44;

    boxes.forEach(function (item) {
      var label = item.entry.label;
      label.classList.remove('box__label--compact');
      Dom.prop(label, 'maxWidth', 'none');
      Dom.prop(label, 'left', '0px');
      Dom.prop(label, 'top', '0px');
      var size = { width: label.offsetWidth || 0, height: label.offsetHeight || 0 };
      if (!size.width || !size.height) return;

      var boxRects = boxes.map(function (one) { return one.rect; });
      var choice = null;
      /* 1) Tam etiket yalnız kutunun hemen çevresinde boş yer varsa yazılır. */
      if (!tiny && size.width <= bounds.width) {
        choice = pickLabelSpot(bounds, placed, boxRects, item.rect, item.rect, size, gap);
        if (choice && choice.labelOverlap > 0) choice = null;
      }
      /* 2) Yer yoksa yalnızca sıra numarası: önce kutu çevresi, sonra katman taraması. */
      if (!choice) {
        label.classList.add('box__label--compact');
        size = { width: label.offsetWidth || 0, height: label.offsetHeight || 0 };
        if (!size.width || !size.height) return;
        choice = pickLabelSpot(bounds, placed, boxRects, item.rect, item.rect, size, gap);
        if (!choice || choice.labelOverlap > 0) {
          var grid = labelGridSpot(bounds, placed, item.rect, size);
          /* Uzağa düşen numara kutusuyla eşleşmeyi kaybettirir; makul mesafede kal. */
          if (grid && grid.labelOverlap === 0) {
            var centerX = (grid.left + size.width / 2) - (item.rect.left + item.rect.right) / 2;
            var centerY = (grid.top + size.height / 2) - (item.rect.top + item.rect.bottom) / 2;
            var reach = Math.max(80, Math.min(bounds.width, bounds.height) * 0.55);
            if (Math.sqrt(centerX * centerX + centerY * centerY) <= reach) choice = grid;
          }
        }
      }
      if (!choice) return;

      var borderLeft = item.entry.box.clientLeft || 0;
      var borderTop = item.entry.box.clientTop || 0;
      Dom.prop(label, 'left', Math.round(choice.left - item.rect.left - borderLeft) + 'px');
      Dom.prop(label, 'top', Math.round(choice.top - item.rect.top - borderTop) + 'px');
      /* Etiket katmandan taşmasın: kalan genişlik yazıyı üç noktayla kısaltır. */
      var room = Math.max(bounds.width - choice.left, 0);
      if (room < size.width) Dom.prop(label, 'maxWidth', Math.floor(room) + 'px');
      placed.push({
        /* 1px pay: piksel yuvarlaması komşu etiketleri üst üste bindirmesin. */
        left: choice.left - 1, top: choice.top - 1,
        right: Math.min(choice.left + size.width + 1, bounds.width),
        bottom: Math.min(choice.top + size.height + 1, bounds.height)
      });
    });
  }

  function retryOverlayLayout(overlay) {
    if (overlayLayoutTries >= OVERLAY_LAYOUT_MAX_TRIES) return;
    overlayLayoutTries += 1;
    setTimeout(function () { overlayLabelLayout(overlay); }, 60);
  }

  function scheduleOverlayLayout(overlay) {
    if (overlayLayoutSchedule) {
      overlayLayoutSchedule();
      return;
    }
    overlayLabelLayout(overlay);
  }

  function bindOverlayResize() {
    if (overlayLayoutSchedule || typeof window === 'undefined') return;
    var raf = window.requestAnimationFrame
      ? window.requestAnimationFrame.bind(window)
      : function (fn) { return setTimeout(fn, 16); };
    var pending = false;
    var run = function () {
      pending = false;
      var overlay = byId('overlay');
      if (overlay) overlayLabelLayout(overlay);
    };
    overlayLayoutSchedule = function () {
      if (pending) return;
      pending = true;
      raf(run);
    };
    window.addEventListener('resize', overlayLayoutSchedule);
    window.addEventListener('orientationchange', overlayLayoutSchedule);
    if (typeof window.ResizeObserver === 'function') {
      try {
        var overlay = byId('overlay');
        if (overlay) {
          new window.ResizeObserver(overlayLayoutSchedule).observe(overlay);
          /* Kutuların giriş animasyonu transform ile ölçüyü kaydırdığı için
             animasyon bittiğinde yerleşimi bir kez daha tazele. */
          overlay.addEventListener('animationend', overlayLayoutSchedule);
        }
      } catch (error) {
        /* ResizeObserver desteklenmiyorsa resize dinleyicisi yeterli */
      }
    }
  }

  function previewLayoutSignal() {
    var overlay = byId('overlay');
    if (!overlay) return;
    overlayLayoutTries = 0;
    scheduleOverlayLayout(overlay);
  }

  function bindOverlayPreviewLoad() {
    var image = byId('preview-img');
    if (!image || typeof image.addEventListener !== 'function') return;
    /* Aynı dinleyici tekrar eklenmez; görsel yüklenince yerleşim tazelenir. */
    image.addEventListener('load', previewLayoutSignal);
    image.addEventListener('error', previewLayoutSignal);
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
        var node = overlayBox('person', rect, size, label, index);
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
        var node = overlayBox('face', rect, size, label, index);
        if (node) nodes.push(node);
      });
    }

    regionRects(report).slice(0, limit).forEach(function (item, index) {
      var node = overlayBox('orb', item.rect, size, item.label, index);
      if (node) nodes.push(node);
    });

    Dom.append(overlay, nodes);
    bindOverlayResize();
    bindOverlayPreviewLoad();
    scheduleOverlayLayout(overlay);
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
      ['Öznitelik eşleşmesi (ORB)', forgeryStatusText(report.forgery)],
      ['Kopyala-taşı eşleşmesi (ORB)', copyStatusText(report.copyMove)],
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
    if (noteEl) Dom.text(noteEl, message || (items.length ? 'Yüz ve kişi sayıları farklı olabilir. Birden fazla kişiyle eşleşebilen yüzler belirsiz gösterilir.' : 'Yüz bulunamadı.'));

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
      'Kopyala-taşı ORB: ' + copyStatusText(report.copyMove));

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
      [report.copyMove && report.copyMove.message]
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
      /* Base64 önizleme yalnız #preview-img üzerinde tutulur; kapsayıcı
       * elemanda eski src kalmaz (TC08). */
      Dom.attr(previewEl, 'src', null);
      previewEl.hidden = !report.preview;
    }

    var previewImageEl = byId('preview-img');
    if (previewImageEl && report.preview &&
        typeof previewImageEl.hasAttribute === 'function' &&
        !previewImageEl.hasAttribute('src')) {
      previewImageEl.src = report.preview;
      Dom.attr(previewImageEl, 'src', report.preview);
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
    Dom.append(box, labelEl, mk('div', 'metric__value', value));
    if (hint) Dom.append(box, mk('div', 'metric__hint', hint));
    return box;
  }

  function barRow(label, probability, threshold) {
    var percent = Utils.toPercentNumber(probability);
    var row = Dom.el('div', { className: 'bar-row' });
    var head = Dom.el('div', { className: 'bar-row__head' });
    Dom.append(head,
      mk('span', '', label),
      mk('span', '', Utils.aiPercent(probability, threshold)));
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

    var metaBrief = metadataBrief(report.aiMetadata, report.metadata);
    var peopleOk = !!(report.people && report.people.status === 'ok');
    var peopleCount = peopleOk ? Utils.num(report.people.count, 0) : null;
    var facesOk = !!(faces && faces.status === 'ok');
    var faceCount = facesOk ? Utils.num(faces.count, faceItems.length) : null;
    var orb = orbPlan(report);

    var metrics = Dom.el('div', { className: 'metrics' });
    Dom.append(metrics,
      metric('Kişi', 'groups',
        peopleCount === null ? '—' : String(peopleCount),
        peopleCount === null ? 'analiz yok' : 'tespit edilen kişi'),
      metric('Yüz', 'face',
        faceCount === null ? '—' : String(faceCount),
        faceCount === null ? 'analiz yok' : 'tespit edilen yüz'),
      metric('Yaş aralığı', 'cake',
        ages.length ? '~' + Math.round(Math.min.apply(null, ages)) + '–' + Math.round(Math.max.apply(null, ages)) : '—',
        ages.length ? ages.length + ' yüzden tahmin' : ''),
      metric('AI modeli', 'smart_toy',
        aiProbability(report.ai) === null ? '—' : Utils.aiPercent(aiProbability(report.ai), aiThreshold(report.ai)),
        report.ai && report.ai.status === 'ok' ? 'model skoru' : 'kullanılamıyor'),
      metric('ORB kutu', 'content_copy',
        String(orb.totalBoxes),
        'iki yöntemin toplamı · ' + orb.methods[0].boxes + '+' + orb.methods[1].boxes),
      metric('Okunan alan', 'description',
        metaBrief.state === 'unavailable' || metaBrief.state === 'error' ? '—' : String(metaBrief.fields),
        metaBrief.state === 'error' ? 'okuma hatası'
          : (metaBrief.state === 'unavailable' ? 'analiz yok' : 'metadata · teknik JFIF hariç')),
      metric('AI izi', 'policy',
        metaBrief.state === 'unavailable' || metaBrief.state === 'error' ? '—' : String(metaBrief.matchesCount),
        metaBrief.state === 'error' ? 'okuma hatası'
          : (metaBrief.state === 'unavailable' ? 'analiz yok' : 'üretim aracı eşleşmesi')));
    Dom.append(host, metrics);

    Dom.append(host, sectionTitle('Modül durumları'));
    Dom.append(host, kvTable([
      kvRow('Öznitelik eşleşmesi (ORB)', forgeryStatusText(report.forgery), report.forgery && report.forgery.note),
      kvRow('Kopyala-taşı eşleşmesi (ORB)', copyStatusText(report.copyMove)),
      kvRow('AI modelleri', aiStatusText(report.ai)),
      kvRow('Kişi ve yüz sayısı', peopleFacesText(peopleCount, faceCount),
        'Kişi sayısı yüzlerden türetilmez: bir kişide birden çok yüz olabilir ya da yüz tespit edilemeyebilir.'),
      kvRow('Metadata', metaBrief.text)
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
    var metaBrief = metadataBrief(report.aiMetadata, metadata);
    Dom.append(host, sectionTitle('EXIF / metadata'));
    Dom.append(host, kvTable([
      kvRow('Okunan içerik alanı', metaBrief.state === 'error' || metaBrief.state === 'unavailable'
        ? '—' : String(metaBrief.fields),
        'Teknik JFIF alanları (sürüm, yoğunluk, birim) bu sayıya dahil değildir.'),
      kvRow('Kısmi okuma', metaBrief.state === 'unavailable' ? '—' : (metaBrief.partial ? 'evet' : 'hayır'),
        metaBrief.partial ? 'Bazı alanlar okunamadı; sonuç eksik olabilir.' : ''),
      kvRow('İncelenen alan', metaBrief.inspected === null ? '—' : String(metaBrief.inspected), 'metadata tarayıcısının baktığı alan'),
      kvRow('AI izi', metaBrief.state === 'unavailable' ? '—'
        : (metaBrief.state === 'error' ? 'okuma hatası' : metaBrief.traceText),
        metaBrief.matchesCount ? metaBrief.matches.join(', ') : 'üretim aracı eşleşmesi yok')
    ]));
    if (!keys.length) {
      Dom.append(host, callout(metaBrief.state === 'error'
        ? 'Metadata okunamadı; dosya sağlam olsa da etiketler erişilemiyor olabilir.'
        : 'Okunabilir metadata alanı yok (etiketsiz dosya).'));
    } else {
      Dom.append(host, kvTable(keys.map(function (key) {
        var value = metadata[key];
        return kvRow(key, typeof value === 'object' ? JSON.stringify(value) : Utils.text(value));
      })));
    }

    var aiMetadata = report.aiMetadata;
    if (aiMetadata) {
      Dom.append(host, sectionTitle('Yapay zekâ üretim izleri'));
      var evidence = metaBrief.evidence;
      Dom.append(host, kvTable([
        kvRow('Eşleşen araç', metaBrief.matchesCount ? metaBrief.matches.join(', ') : 'yok'),
        kvRow('İz sayısı', String(metaBrief.matchesCount)),
        kvRow('Durum', metaBrief.state === 'error' ? 'okuma hatası'
          : (metaBrief.matchesCount ? 'işaretli' : (metaBrief.partial ? 'kısmi · iz yok' : 'iz yok')))
      ]));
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
    } else {
      Dom.append(host, callout('Yapay zekâ izi analizi alınamadı.'));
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
      kvRow('Kişi sayısı', people && people.status === 'ok' ? String(Utils.num(people.count, 0)) : '—',
        'Yüz sayısından türetilmez.'),
      kvRow('Motor', 'PersonDetector'),
      kvRow('Not', Utils.trim(Utils.text(people && people.note)) || '—')
    ]));

    /* Görseldeki kompakt numaraların tam etiket karşılığı burada durur. */
    var personBoxes = people && people.status === 'ok' ? Utils.arr(people.boxes) : [];
    Dom.append(host, sectionTitle('Kişi kutuları'));
    if (!personBoxes.length) {
      Dom.append(host, callout(people && people.status === 'ok'
        ? 'Kişi kutusu bulunamadı.'
        : 'Kişi analizi alınamadı.'));
    } else {
      Dom.append(host, kvTable(personBoxes.slice(0, Config.limits.maxOverlayItems).map(function (box, index) {
        var confidence = Utils.isArray(box) && box.length > 4 ? Utils.num(box[4], NaN) : NaN;
        return kvRow('Kişi ' + (index + 1),
          isFinite(confidence) ? Utils.formatPercent(confidence) + ' güven' : 'kutu',
          'Görseldeki ' + (index + 1) + ' numaralı kutu.');
      })));
    }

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
      kvRow('Kişi / yüz farkı', personBoxes.length && items.length
        ? (personBoxes.length === items.length
          ? 'aynı (' + items.length + ')'
          : personBoxes.length + ' kişi · ' + items.length + ' yüz')
        : '—',
        'İki sayı ayrı modüllerden gelir; bir kişide birden çok yüz olabilir, yüz tespit edilemeyen kişi bulunabilir.'),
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

    var plan = orbPlan(report);
    var forgeryPlan = plan.methods[0];
    var copyPlan = plan.methods[1];

    plan.methods.forEach(function (item) {
      Dom.append(host, sectionTitle(item.method.title));

      var rows = [kvRow('Durum', item.status)];
      if (item.method.key === 'forgery') {
        rows.push(kvRow('Özellik noktası', String(Utils.num(item.payload && item.payload.keypoints, 0))));
      }
      rows.push(kvRow('Aday eşleşme', String(item.candidate)));
      rows.push(kvRow('Tutarlı eşleşme', String(item.consistent)));
      rows.push(kvRow('Bölge çifti', String(item.pairs)));
      rows.push(kvRow('Çizilen kutu', String(item.boxes)));
      Dom.append(host, kvTable(rows));

      var note = Utils.trim(Utils.text(item.payload && (item.payload.note || item.payload.message)));
      if (note) Dom.append(host, callout(note));
      if (item.skipped) {
        Dom.append(host, callout(item.skipped + ' bölge geçersiz koordinatlar nedeniyle çizilmedi.'));
      }
      if (item.incomplete) {
        Dom.append(host, callout(item.incomplete + ' kutu kaynak/hedef çiftini tamamlamadığı için çift sayılmadı.'));
      }
    });

    Dom.append(host, sectionTitle('Toplam (iki yöntemin toplamı)'));
    Dom.append(host, kvTable([
      kvRow('Öznitelik ORB kutusu', String(forgeryPlan.boxes)),
      kvRow('Kopyala-taşı ORB kutusu', String(copyPlan.boxes)),
      kvRow('Toplam bölge çifti', String(plan.totalPairs)),
      kvRow('Toplam çizilen kutu', String(plan.totalBoxes))
    ]));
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
    return group && !group.hidden ? 1 : 0;
  }

  function renderDetails(report) {
    var ai = report.ai;
    var result = ai && ai.status === 'ok' && Utils.isObject(ai.result) ? ai.result : null;
    var meta = report.metadata || {};
    var aiMetadata = report.aiMetadata;
    var orb = orbPlan(report);
    var groups = 0;

    groups += fillGroup('detail-forgery', 'detail-forgery-rows', 'detail-forgery-note', [
      kvRow('Durum', orb.methods[0].status),
      kvRow('Özellik noktası', String(Utils.num(report.forgery && report.forgery.keypoints, 0))),
      kvRow('Aday eşleşme', String(orb.methods[0].candidate)),
      kvRow('Tutarlı eşleşme', String(orb.methods[0].consistent)),
      kvRow('Bölge çifti', String(orb.methods[0].pairs)),
      kvRow('Çizilen kutu', String(orb.methods[0].boxes))
    ], report.forgery && report.forgery.note);

    groups += fillGroup('detail-copy-move', 'detail-copy-move-rows', 'detail-copy-move-note', [
      kvRow('Durum', orb.methods[1].status),
      kvRow('Aday eşleşme', String(orb.methods[1].candidate)),
      kvRow('Tutarlı eşleşme', String(orb.methods[1].consistent)),
      kvRow('Bölge çifti', String(orb.methods[1].pairs)),
      kvRow('Çizilen kutu', String(orb.methods[1].boxes), 'önizleme katmanında ölçeklenir')
    ], report.copyMove && report.copyMove.message);

    var orbTotalRows = !(report.forgery || report.copyMove) ? [] : [
      kvRow('Öznitelik ORB kutusu', String(orb.methods[0].boxes)),
      kvRow('Kopyala-taşı ORB kutusu', String(orb.methods[1].boxes)),
      kvRow('Toplam bölge çifti', String(orb.totalPairs)),
      kvRow('Toplam çizilen kutu', String(orb.totalBoxes))
    ];
    groups += fillGroup('detail-orb-total', 'detail-orb-total-rows', 'detail-orb-total-note', orbTotalRows,
      orbTotalRows.length ? 'Kişi ve yüz kutuları bu toplama dahil değildir.' : '');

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
        modelRows.push(kvRow('Model skoru', Utils.aiPercent(result.ai_probability, result.threshold)));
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
    var personBoxes = people && people.status === 'ok' ? Utils.arr(people.boxes) : [];
    groups += fillGroup('detail-people', 'detail-people-rows', 'detail-people-note', [
      kvRow('Durum', people ? statusText(people.status) : 'alınamadı'),
      kvRow('Kişi sayısı', people && people.status === 'ok' ? String(Utils.num(people.count, 0)) : '—',
        'yüz sayısından türetilmez'),
      kvRow('Kutu sayısı', String(personBoxes.length), 'en fazla ' + Config.limits.maxOverlayItems + ' kutu çizilir'),
      kvRow('Motor', 'PersonDetector')
    ].concat(personBoxes.slice(0, 40).map(function (box, index) {
      var confidence = Utils.isArray(box) && box.length > 4 ? Utils.num(box[4], NaN) : NaN;
      return kvRow('Kişi ' + (index + 1),
        isFinite(confidence) ? Utils.formatPercent(confidence) + ' güven' : 'kutu',
        'görseldeki ' + (index + 1) + ' numaralı etiket');
    })), people && people.note);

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

    var metaBrief = metadataBrief(aiMetadata, meta);
    var metadataRows = Object.keys(meta).map(function (key) {
      var value = meta[key];
      return kvRow(key, typeof value === 'object' ? JSON.stringify(value) : Utils.text(value));
    });
    groups += fillGroup('detail-metadata', 'detail-metadata-rows', 'detail-metadata-note',
      [
        kvRow('Okunan içerik alanı', metaBrief.state === 'error' || metaBrief.state === 'unavailable'
          ? '—' : String(metaBrief.fields), 'teknik JFIF alanları sayılmaz'),
        kvRow('Kısmi okuma', metaBrief.state === 'unavailable' ? '—' : (metaBrief.partial ? 'evet' : 'hayır')),
        kvRow('İncelenen alan', metaBrief.inspected === null ? '—' : String(metaBrief.inspected)),
        kvRow('AI izi', metaBrief.state === 'unavailable'
          ? '—' : (metaBrief.state === 'error' ? 'okuma hatası'
            : (metaBrief.matchesCount ? metaBrief.matchesCount + ' iz: ' + metaBrief.matches.join(', ') : 'yok')))
      ].concat(metadataRows.length ? metadataRows
        : (metaBrief.state === 'error' || metaBrief.state === 'unavailable' ? []
          : [kvRow('Metadata', 'Okunabilir metadata alanı yok.')])).concat([
        kvRow('Biçim', Utils.trim(Utils.text(report.image && report.image.format)) || 'Bilinmiyor'),
        kvRow('Çözünürlük', Utils.num(report.image && report.image.width, 0) + ' × ' +
          Utils.num(report.image && report.image.height, 0) + ' px'),
        kvRow('Dosya boyutu', Utils.formatBytes(report.image && report.image.bytes))
      ]), metaBrief.state === 'unavailable' ? 'Metadata analizi alınamadı.'
        : (metaBrief.state === 'error' ? 'Metadata okunamadı.'
          : (metaBrief.state === 'empty' ? 'Okunabilir içerik alanı yok; teknik JFIF alanları sayılmaz.'
            : (metaBrief.partial ? 'Okuma kısmi; bazı alanlar eksik olabilir.' : ''))));

    groups += fillGroup('detail-ai-metadata', 'detail-ai-metadata-rows', 'detail-ai-metadata-note',
      [
        kvRow('Durum', metaBrief.state === 'unavailable' ? 'analiz yok'
          : (metaBrief.state === 'error' ? 'okuma hatası'
            : (metaBrief.matchesCount ? 'işaretli' : (metaBrief.partial ? 'kısmi · iz yok' : 'iz yok')))),
        kvRow('Eşleşen araç', metaBrief.state === 'unavailable' || metaBrief.state === 'error' ? '—'
          : (metaBrief.matches.length ? metaBrief.matches.join(', ') : 'yok')),
        kvRow('İz sayısı', metaBrief.state === 'unavailable' || metaBrief.state === 'error'
          ? '—' : String(metaBrief.matchesCount)),
        kvRow('İncelenen alan', metaBrief.inspected === null ? '—' : String(metaBrief.inspected))
      ].concat(metaBrief.evidence.map(function (item) {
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
      if (preview) {
        /* Kapsayıcıda eski base64 src kalmamalı (TC08). */
        Dom.attr(preview, 'src', null);
        preview.hidden = !url;
      }
      var empty = byId('dz-empty');
      if (empty) empty.hidden = !!url;
      return View;
    },

    clearPreview: function () {
      var preview = byId('preview');
      if (preview) {
        Dom.attr(preview, 'src', null);
        preview.hidden = true;
      }
      var image = byId('preview-img');
      if (image) Dom.attr(image, 'src', null);
      var overlay = byId('overlay');
      if (overlay) Dom.clear(overlay);
      return View;
    },

    /* Son analizden kalan tüm sonuç yüzeylerini temizler (TC08). */
    clearResults: function () {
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
      View.clearResults();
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
      /* Katman aç/kapandığında etiketler kalan alana yeniden yerleşir. */
      scheduleOverlayLayout(overlay);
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

/*!
 * Görsel Doğrulama ve Yaş Tahmini — denetleyici (Controller)
 * Tüm olay bağlantıları, gerçek API akışı, tema, katman anahtarları,
 * klavye kısayolları, dışa aktarma ve sağlık kontrolü.
 */
(function (root) {
  'use strict';

  var NS = root.GorselIz;
  if (!NS) return;

  var Config = NS.Config;
  var Utils = NS.Utils;
  var Dom = NS.Dom;
  var View = NS.View;

  /* ------------------------------------------------------------------ *
   * Yapılandırmayı HTML'den oku (Flask url_for / MAX_UPLOAD_BYTES)
   * ------------------------------------------------------------------ */
  function readConfig() {
    var overrides = { endpoints: {}, limits: {} };
    var doc = Dom.doc();
    var body = doc && doc.body;
    if (!body || typeof body.getAttribute !== 'function') return overrides;

    var analyzeUrl = body.getAttribute('data-analyze-url');
    var healthUrl = body.getAttribute('data-health-url');
    var maxUpload = body.getAttribute('data-max-upload');

    if (analyzeUrl) overrides.endpoints.analyze = analyzeUrl;
    if (healthUrl) overrides.endpoints.health = healthUrl;
    if (maxUpload) {
      var bytes = Utils.num(maxUpload, 0);
      if (bytes > 0) overrides.limits.maxBytes = bytes;
    }
    return overrides;
  }

  var overrides = readConfig();
  var limits = Object.assign({}, Config.limits, overrides.limits);
  var endpoints = Object.assign({}, Config.endpoints, overrides.endpoints);

  /* ------------------------------------------------------------------ *
   * Bağımlılıklar
   * ------------------------------------------------------------------ */
  var bus = new NS.EventBus();
  var store = new NS.Store({
    file: null,
    report: null,
    status: 'idle',
    error: null,
    startedAt: 0
  });
  var validator = new NS.FileValidator(limits, Config.acceptedTypes);
  var api = NS.createAnalysisApi({ endpoints: endpoints, limits: limits });
  var objectUrl = null;

  var theme = new NS.ThemeManager({
    onChange: function (value) {
      Dom.text(View.byId('theme-icon'), value === 'dark' ? 'light_mode' : 'dark_mode');
      var button = View.byId('theme-btn');
      if (button) button.setAttribute && button.setAttribute('aria-pressed', value === 'dark' ? 'true' : 'false');
    }
  });

  /* ------------------------------------------------------------------ *
   * Yardımcılar
   * ------------------------------------------------------------------ */
  function bind(target, type, handler, options) {
    if (!target || typeof target.addEventListener !== 'function') return;
    target.addEventListener(type, handler, options);
  }

  function firstFile() {
    var inputs = [View.byId('file-input'), View.byId('image')];
    for (var i = 0; i < inputs.length; i += 1) {
      var input = inputs[i];
      if (input && input.files && input.files.length) return input.files[0];
    }
    return null;
  }

  function currentFile() {
    return firstFile() || store.get('file');
  }

  function releasePreview() {
    if (objectUrl && root.URL && typeof root.URL.revokeObjectURL === 'function') {
      root.URL.revokeObjectURL(objectUrl);
    }
    objectUrl = null;
  }

  /** Yalnızca gerçek Blob/File nesneleri için nesne URL'i üretir. */
  function createPreviewUrl(file) {
    if (!file || !root.URL || typeof root.URL.createObjectURL !== 'function') return null;
    if (typeof root.Blob !== 'function' || !(file instanceof root.Blob)) return null;
    try {
      return root.URL.createObjectURL(file);
    } catch (error) {
      return null;
    }
  }

  function setAnalyzeEnabled(enabled) {
    Dom.enable(View.byId('analyze-btn'), !!enabled);
  }

  function syncAnalyzeButton() {
    var file = currentFile();
    var loading = store.get('status') === 'loading';
    setAnalyzeEnabled(!!file && !loading);
    Dom.enable(View.byId('reset-btn'), !!file);
  }

  function openPicker() {
    var input = View.byId('file-input');
    if (input && typeof input.click === 'function') input.click();
  }

  /* ------------------------------------------------------------------ *
   * Hata gösterimi
   * ------------------------------------------------------------------ */
  function showError(error) {
    var message = Utils.trim(Utils.text(error && error.message)) || 'Bilinmeyen hata.';
    // Ham tarayıcı ağ hatası hiçbir katmanda kullanıcıya gösterilmez (TC10).
    if (/failed to fetch|networkerror|network error|load failed|fetch failed/i.test(message)) {
      message = 'Sunucuya bağlanılamadı. İnternet bağlantınızı kontrol edip yeniden deneyin.';
    }
    store.set({ status: 'error', error: message });
    View.error(message);
    var resultEl = View.byId('result');
    if (resultEl) resultEl.hidden = true;
    if (error && error.code === NS.ErrorCodes.VALIDATION) {
      View.snackbar(message, 'warn');
    } else if (error && error.code === NS.ErrorCodes.NETWORK) {
      View.snackbar(message, 'error');
    }
    return message;
  }

  /* ------------------------------------------------------------------ *
   * Dosya seçimi
   * ------------------------------------------------------------------ */
  /** Geçersiz dosyada hata ekranını (state-error) kalıcı olarak gösterir. */
  function showInvalidFileState(error) {
    var message = Utils.text(error && error.message) || 'Geçersiz dosya.';
    store.set({ status: 'error', error: message });
    View.clearPreview();
    var meta = View.byId('file-meta');
    if (meta) meta.hidden = true;
    var empty = View.byId('dz-empty');
    if (empty) empty.hidden = false;
    var controls = View.byId('overlay-controls');
    if (controls) controls.hidden = true;
    View.error(message);
    View.snackbar(message, 'warn');
    setAnalyzeEnabled(false);
    Dom.enable(View.byId('reset-btn'), true);
    return null;
  }

  function onFileChange() {
    var file = firstFile();
    store.set({ file: file, report: null, status: 'idle', error: null });
    View.clearError();
    View.setState('idle');
    releasePreview();
    // Önceki analizin önizlemesi, katmanı ve panel içerikleri yeni dosya
    // seçilince temizlenir; böylece tekrar analiz temiz yüzeyde çalışır (TC08).
    View.clearPreview();
    View.clearResults();

    if (!file) {
      View.clearPreview();
      var meta = View.byId('file-meta');
      if (meta) meta.hidden = true;
      var empty = View.byId('dz-empty');
      if (empty) empty.hidden = false;
      var controls = View.byId('overlay-controls');
      if (controls) controls.hidden = true;
      syncAnalyzeButton();
      return;
    }

    // Dosya seçildiği anda doğrulanır: hata ekranı anında görünür.
    try {
      validator.validate(file);
    } catch (error) {
      showInvalidFileState(error);
      return;
    }

    View.setFileInfo(file);
    var url = createPreviewUrl(file);
    if (url) {
      objectUrl = url;
      View.showPreview(url);
    }
    syncAnalyzeButton();
    View.announce('Dosya seçildi: ' + (Utils.text(file.name) || 'görsel'));
    bus.emit('file:selected', file);
  }

  function applyDroppedFile(file) {
    if (!file) return;
    store.set({ file: file, report: null, status: 'idle', error: null });
    View.clearError();
    View.setState('idle');

    try {
      validator.validate(file);
    } catch (error) {
      showInvalidFileState(error);
      return;
    }

    View.setFileInfo(file);
    releasePreview();
    View.clearResults();
    var url = createPreviewUrl(file);
    if (url) {
      objectUrl = url;
      View.showPreview(url);
    }
    syncAnalyzeButton();
    bus.emit('file:selected', file);
  }

  /* ------------------------------------------------------------------ *
   * Analiz akışı
   * ------------------------------------------------------------------ */
  async function runAnalysis(file) {
    View.setBusy(true);
    View.clearError();
    View.setState('loading');
    store.set({ status: 'loading', startedAt: Date.now(), error: null });
    bus.emit('analysis:start', file);

    try {
      var raw = await api.analyze(file);
      var report = NS.Payload.normalize(raw);
      report.elapsedMs = Date.now() - Utils.num(store.get('startedAt'), Date.now());
      store.set({ report: report, status: 'result', error: null });
      View.render(report);
      View.setState('result');
      bus.emit('analysis:success', report);
      return report;
    } catch (error) {
      showError(error);
      bus.emit('analysis:error', error);
      return null;
    } finally {
      View.setBusy(false);
      syncAnalyzeButton();
    }
  }

  async function analyzeCurrent(event) {
    if (event && typeof event.preventDefault === 'function') event.preventDefault();
    if (store.get('status') === 'loading') return null;

    var file = currentFile();
    if (!file) return null;

    try {
      validator.validate(file);
    } catch (error) {
      onFileSelectedWithInvalid(error);
      return null;
    }
    return runAnalysis(file);
  }

  function onFileSelectedWithInvalid(error) {
    return showInvalidFileState(error);
  }

  /* ------------------------------------------------------------------ *
   * Sıfırlama
   * ------------------------------------------------------------------ */
  function resetAll() {
    releasePreview();
    store.set({ file: null, report: null, status: 'idle', error: null, startedAt: 0 });
    View.reset();
    setAnalyzeEnabled(false);
    Dom.enable(View.byId('reset-btn'), false);
    var inputs = [View.byId('file-input'), View.byId('image')];
    inputs.forEach(function (input) {
      if (input) {
        try { input.value = ''; } catch (error) { /* yoksay */ }
      }
    });
    bus.emit('analysis:reset', null);
  }

  /* ------------------------------------------------------------------ *
   * Dışa aktarma / yazdırma
   * ------------------------------------------------------------------ */
  function exportJson() {
    var report = store.get('report');
    if (!report) {
      View.snackbar('Dışa aktarılacak analiz yok.', 'warn');
      return;
    }
    var json = JSON.stringify(report.raw || {}, null, 2);
    var doc = Dom.doc();
    var canDownload = root.Blob && root.URL && typeof root.URL.createObjectURL === 'function' &&
      doc && typeof doc.createElement === 'function' && doc.body;
    if (!canDownload) {
      View.snackbar('Bu tarayıcı dosya indirmeyi desteklemiyor.', 'error');
      return;
    }
    var blob = new root.Blob([json], { type: 'application/json' });
    var url = root.URL.createObjectURL(blob);
    var link = doc.createElement('a');
    link.href = url;
    link.download = 'gorsel-analizi-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json';
    doc.body.append(link);
    if (typeof link.click === 'function') link.click();
    if (typeof link.remove === 'function') link.remove();
    root.setTimeout(function () { root.URL.revokeObjectURL(url); }, 2000);
    View.snackbar('JSON raporu indirildi.', 'ok');
  }

  function printReport() {
    if (typeof root.print === 'function') root.print();
  }

  /* ------------------------------------------------------------------ *
   * Sağlık kontrolü
   * ------------------------------------------------------------------ */
  function checkHealth() {
    var location = root.location;
    if (!location || typeof location.protocol !== 'string' || location.protocol.indexOf('http') !== 0) return;
    api.health().then(function (payload) {
      var status = Utils.trim(Utils.text(payload && payload.status)) || 'ok';
      bus.emit('health:ok', payload);
      if (status !== 'ok') View.snackbar('Sunucu durumu: ' + status, 'warn');
    }).catch(function () {
      View.snackbar('Sunucuya ulaşılamıyor. Analiz çalışmayabilir.', 'error');
      bus.emit('health:error', null);
    });
  }

  /* ------------------------------------------------------------------ *
   * Olay bağlantıları
   * ------------------------------------------------------------------ */
  function bindDropzone() {
    var zone = View.byId('dropzone');
    if (!zone) return;

    bind(zone, 'click', function (event) {
      if (event && event.target && event.target.closest &&
        event.target.closest('button, md-text-button')) return;
      openPicker();
    });

    bind(zone, 'keydown', function (event) {
      var key = event && (event.key || event.code);
      if (key === 'Enter' || key === ' ' || key === 'Spacebar') {
        if (event.preventDefault) event.preventDefault();
        openPicker();
      }
    });

    ['dragenter', 'dragover'].forEach(function (type) {
      bind(zone, type, function (event) {
        if (event.preventDefault) event.preventDefault();
        Dom.cls(zone, 'is-dragover', true);
      });
    });

    ['dragleave', 'dragend'].forEach(function (type) {
      bind(zone, type, function () {
        Dom.cls(zone, 'is-dragover', false);
      });
    });

    bind(zone, 'drop', function (event) {
      if (event.preventDefault) event.preventDefault();
      Dom.cls(zone, 'is-dragover', false);
      var dt = event && event.dataTransfer;
      var file = dt && dt.files && dt.files.length ? dt.files[0] : null;
      if (file) applyDroppedFile(file);
    });
  }

  function bindPaste() {
    var doc = Dom.doc();
    if (!doc) return;
    bind(doc, 'paste', function (event) {
      var items = event && event.clipboardData && event.clipboardData.items;
      if (!items) return;
      for (var i = 0; i < items.length; i += 1) {
        var item = items[i];
        if (item && item.kind === 'file' && typeof item.type === 'string' && item.type.indexOf('image/') === 0) {
          var file = typeof item.getAsFile === 'function' ? item.getAsFile() : null;
          if (file) {
            if (event.preventDefault) event.preventDefault();
            applyDroppedFile(file);
            View.snackbar('Panodan görsel alındı.', 'ok');
          }
          return;
        }
      }
    });
  }

  function bindShortcuts() {
    var doc = Dom.doc();
    if (!doc) return;
    bind(doc, 'keydown', function (event) {
      if (!event) return;
      var key = event.key;
      if ((event.ctrlKey || event.metaKey) && key === 'Enter') {
        if (event.preventDefault) event.preventDefault();
        analyzeCurrent(event);
      } else if (key === 'Escape') {
        var dialog = View.byId('help-dialog');
        if (dialog && typeof dialog.close === 'function') dialog.close();
        var bar = View.byId('snackbar');
        if (bar) bar.hidden = true;
      }
    });
  }

  function tabIndexFromEvent(tabs, event) {
    var target = event && event.target;
    if (target && typeof target.activeTabIndex === 'number') return target.activeTabIndex;
    if (tabs && typeof tabs.activeTabIndex === 'number') return tabs.activeTabIndex;
    if (target && typeof target.closest === 'function') {
      var tab = target.closest('md-primary-tab');
      if (tab && tabs && typeof tabs.querySelectorAll === 'function') {
        var list = Array.prototype.slice.call(tabs.querySelectorAll('md-primary-tab'));
        var index = list.indexOf(tab);
        if (index !== -1) return index;
      }
    }
    return null;
  }

  function bindTabs() {
    var tabs = View.byId('result-tabs');
    if (!tabs || typeof tabs.addEventListener !== 'function') return;

    bind(tabs, 'change', function (event) {
      var index = tabIndexFromEvent(tabs, event);
      View.selectTab(index === null ? 0 : Utils.num(index, 0));
    });

    // md-tabs 'change' olayı yayınlamazsa tıklama ile aynı davranış korunur.
    bind(tabs, 'click', function (event) {
      var target = event && event.target;
      if (!target || typeof target.closest !== 'function') return;
      var tab = target.closest('md-primary-tab');
      if (!tab || typeof tabs.querySelectorAll !== 'function') return;
      var list = Array.prototype.slice.call(tabs.querySelectorAll('md-primary-tab'));
      var index = list.indexOf(tab);
      if (index !== -1) View.selectTab(index);
    });
  }

  function bindOverlayToggles() {
    var map = { 't-persons': 'person', 't-faces': 'face', 't-orb': 'orb' };
    Object.keys(map).forEach(function (id) {
      var toggle = View.byId(id);
      bind(toggle, 'change', function (event) {
        var selected = event && event.target && typeof event.target.selected === 'boolean'
          ? event.target.selected
          : !(toggle.selected);
        View.setOverlayVisibility(map[id], selected);
      });
    });
  }

  function bindAll() {
    bind(View.byId('file-input'), 'change', onFileChange);
    bind(View.byId('image'), 'change', onFileChange); // eski arayüz sözleşmesi
    bind(View.byId('upload-form'), 'submit', analyzeCurrent); // eski arayüz sözleşmesi

    bind(View.byId('analyze-btn'), 'click', analyzeCurrent);
    bind(View.byId('retry-btn'), 'click', analyzeCurrent);
    bind(View.byId('reset-btn'), 'click', resetAll);
    bind(View.byId('change-btn'), 'click', openPicker);

    bind(View.byId('theme-btn'), 'click', function () { theme.toggle(); });
    bind(View.byId('help-btn'), 'click', function () {
      var dialog = View.byId('help-dialog');
      if (dialog && typeof dialog.show === 'function') dialog.show();
    });
    bind(View.byId('help-close'), 'click', function () {
      var dialog = View.byId('help-dialog');
      if (dialog && typeof dialog.close === 'function') dialog.close();
    });

    bind(View.byId('export-btn'), 'click', exportJson);
    bind(View.byId('print-btn'), 'click', printReport);
    bind(View.byId('details-toggle'), 'click', function () { View.toggleDetails(); });

    bindDropzone();
    bindPaste();
    bindShortcuts();
    bindTabs();
    bindOverlayToggles();
  }

  /* ------------------------------------------------------------------ *
   * Önyükleme
   * ------------------------------------------------------------------ */
  function boot() {
    if (NS.__booted) return NS.App;
    NS.__booted = true;

    View.init();
    theme.init();
    bindAll();
    syncAnalyzeButton();

    var app = {
      bus: bus,
      store: store,
      api: api,
      view: View,
      theme: theme,
      analyze: analyzeCurrent,
      reset: resetAll,
      exportJson: exportJson,
      showError: showError,
      config: { endpoints: endpoints, limits: limits }
    };
    NS.App = app;

    checkHealth();

    bus.on('analysis:success', function (report) {
      var signals = NS.Signals.evaluate(report);
      if (signals.level === 'high') {
        View.snackbar('Birden fazla bağımsız bulgu sahtecilik işareti veriyor.', 'warn');
      } else if (signals.level === 'none') {
        View.snackbar('Belirgin sahtecilik işareti bulunmadı.', 'ok');
      }
    });

    return app;
  }

  NS.boot = boot;

  var doc = Dom.doc();
  if (doc && doc.readyState === 'loading') {
    bind(doc, 'DOMContentLoaded', boot);
  } else {
    boot();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);

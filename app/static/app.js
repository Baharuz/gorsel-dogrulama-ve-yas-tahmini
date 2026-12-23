/*!
 * Görsel Doğrulama ve Yaş Tahmini — uyumluluk girişi
 *
 * Arayüz artık katmanlı dosyaları yükler (index.html):
 *   js/core.js -> js/services.js -> js/ui.js -> js/main.js
 *
 * Bu dosya yalnızca geriye dönük uyumluluk için durur: Node tabanlı
 * testler (tests/test_ui.js) doğrudan app.js'i require ettiğinde katmanları
 * sırayla yükler ve denetleyiciyi başlatır. Tarayıcıda yeni index.html
 * bu dosyayı kullanmaz.
 */
(function (root) {
  'use strict';

  var isCommonJs = typeof module !== 'undefined' && module.exports &&
    typeof require === 'function';

  if (isCommonJs) {
    require('./js/core.js');
    require('./js/services.js');
    require('./js/ui.js');
    require('./js/main.js');
    if (module.exports && root.GorselIz) module.exports = root.GorselIz;
    return;
  }

  // Tarayıcıda app.js tek başına yüklenirse katmanlar eksik olur; sessizce
  // bozulmak yerine geliştiriciyi uyar.
  var NS = root.GorselIz;
  if (!NS || !NS.View || !NS.createAnalysisApi) {
    if (root.console && typeof root.console.error === 'function') {
      root.console.error(
        'GorselIz katmanları yüklenmedi. index.html içinde js/core.js, ' +
        'js/services.js, js/ui.js ve js/main.js dosyalarını bu sırayla yükleyin.'
      );
    }
    return;
  }

  if (!NS.__booted && typeof NS.boot === 'function') NS.boot();
})(typeof globalThis !== 'undefined' ? globalThis : this);

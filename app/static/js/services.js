/*!
 * Görsel Doğrulama ve Yaş Tahmini — servis katmanı
 * Doğrulama, gerçek HTTP istemcisi (mock yok), sağlık kontrolü ve
 * sunucu yanıtının normalize edilmesi.
 */
(function (root) {
  'use strict';

  var NS = root.GorselIz = root.GorselIz || {};
  var Utils = NS.Utils;
  var Config = NS.Config;

  /* ------------------------------------------------------------------ *
   * Hatalar
   * ------------------------------------------------------------------ */
  var ErrorCodes = Object.freeze({
    VALIDATION: 'validation',
    NETWORK: 'network',
    SERVER: 'server',
    PARSE: 'parse',
    TIMEOUT: 'timeout',
    UNSUPPORTED: 'unsupported'
  });

  class AppError extends Error {
    constructor(message, code, detail) {
      super(message);
      this.name = 'AppError';
      this.code = code || 'app_error';
      this.detail = detail === undefined ? null : detail;
    }
  }

  NS.ErrorCodes = ErrorCodes;
  NS.AppError = AppError;

  /* ------------------------------------------------------------------ *
   * FileValidator
   * ------------------------------------------------------------------ */
  class FileValidator {
    constructor(limits, acceptedTypes) {
      var config = limits || Config.limits;
      this.maxBytes = Utils.num(config.maxBytes, 10 * 1024 * 1024);
      this.acceptedTypes = (acceptedTypes || Config.acceptedTypes || []).slice();
    }

    /** Geçerliyse dosyayı döndürür, değilse AppError fırlatır. */
    validate(file) {
      if (!file) {
        throw new AppError('Dosya seçilmedi.', ErrorCodes.VALIDATION);
      }

      var size = Utils.num(file.size, 0);
      if (size > this.maxBytes) {
        throw new AppError(
          'Dosya çok büyük. En fazla ' + this._maxLabel() + ' yükleyebilirsin.',
          ErrorCodes.VALIDATION
        );
      }
      if (size === 0) {
        throw new AppError('Dosya boş görünüyor.', ErrorCodes.VALIDATION);
      }

      var type = Utils.trim(Utils.text(file.type)).toLowerCase();
      if (type && this.acceptedTypes.length && this.acceptedTypes.indexOf(type) === -1) {
        throw new AppError(
          'Desteklenmeyen dosya türü: ' + type + '. JPEG, PNG veya GIF yükle.',
          ErrorCodes.VALIDATION
        );
      }

      var name = Utils.text(file.name);
      if (!type && name) {
        var extension = name.split('.').pop().toLowerCase();
        var allowed = ['jpg', 'jpeg', 'png', 'gif'];
        if (allowed.indexOf(extension) === -1) {
          throw new AppError(
            'Desteklenmeyen dosya uzantısı: .' + extension + ' (JPEG, PNG veya GIF olmalı).',
            ErrorCodes.VALIDATION
          );
        }
      }

      return file;
    }

    _maxLabel() {
      var mb = this.maxBytes / (1024 * 1024);
      return (Math.round(mb * 10) / 10).toString() + ' MB';
    }
  }

  NS.FileValidator = FileValidator;

  /* ------------------------------------------------------------------ *
   * AnalysisApi — soyut arayüz + gerçek HTTP uygulaması
   * ------------------------------------------------------------------ */
  class AnalysisApi {
    /** @returns {Promise<object>} sunucunun ham yanıtı */
    analyze() {
      return Promise.reject(new AppError('Analiz servisi tanımlı değil.', ErrorCodes.UNSUPPORTED));
    }

    health() {
      return Promise.reject(new AppError('Sağlık kontrolü tanımlı değil.', ErrorCodes.UNSUPPORTED));
    }
  }

  class HttpAnalysisApi extends AnalysisApi {
    constructor(config) {
      super();
      var cfg = config || Config;
      this.endpoints = Object.assign({}, Config.endpoints, cfg.endpoints || {});
      this.timeoutMs = Utils.num((cfg.limits || {}).timeoutMs, Config.limits.timeoutMs);
    }

    _fetch() {
      if (typeof root.fetch === 'function') return root.fetch;
      if (typeof fetch === 'function') return fetch; // eslint-disable-line no-undef
      return null;
    }

    async analyze(file, options) {
      var opts = options || {};
      var fetcher = this._fetch();
      if (!fetcher) {
        throw new AppError('Bu tarayıcı fetch API desteklemiyor.', ErrorCodes.UNSUPPORTED);
      }

      var form = new FormData();
      var name = Utils.firstOf(file && file.name, 'gorsel') || 'gorsel';
      form.append('image', file, name);

      var controller = null;
      var timer = null;
      if (typeof root.AbortController === 'function') {
        controller = new root.AbortController();
      }

      var requestOptions = {
        method: 'POST',
        body: form,
        headers: { Accept: 'application/json' }
      };
      if (controller) requestOptions.signal = controller.signal;

      if (this.timeoutMs > 0 && typeof root.setTimeout === 'function') {
        timer = root.setTimeout(function () {
          if (controller) controller.abort();
        }, this.timeoutMs);
        if (timer && typeof timer.unref === 'function') timer.unref();
      }

      var response;
      try {
        response = await fetcher(this.endpoints.analyze, requestOptions);
      } catch (error) {
        if (error && error.name === 'AbortError') {
          throw new AppError('Analiz zaman aşımına uğradı. Daha küçük bir görsel dene.', ErrorCodes.TIMEOUT);
        }
        if (error instanceof AppError) throw error;
        // Tarayıcının ham ağ hatası ("Failed to fetch", "NetworkError...")
        // kullanıcıya gösterilmez; tek ve yeniden denemeyi öneren Türkçe
        // mesaja dönüştürülür. HTTP hata gövdeleri (payload.error) etkilenmez.
        throw new AppError(
          'Sunucuya bağlanılamadı. İnternet bağlantınızı kontrol edip yeniden deneyin.',
          ErrorCodes.NETWORK
        );
      } finally {
        if (timer !== null && typeof root.clearTimeout === 'function') root.clearTimeout(timer);
      }

      var payload = null;
      if (response && typeof response.json === 'function') {
        try {
          payload = await response.json();
        } catch (error) {
          payload = null;
        }
      }

      if (!response || response.ok !== true) {
        var message = payload && Utils.trim(Utils.text(payload.error));
        if (!message) {
          message = 'Analiz başarısız oldu (HTTP ' + Utils.text(response && response.status) + ').';
        }
        throw new AppError(message, ErrorCodes.SERVER, payload);
      }

      if (!payload || typeof payload !== 'object') {
        throw new AppError('Sunucu geçersiz bir yanıt döndürdü.', ErrorCodes.PARSE);
      }

      if (opts.signal && opts.signal.aborted) {
        throw new AppError('Analiz iptal edildi.', ErrorCodes.TIMEOUT);
      }

      return payload;
    }

    async health() {
      var fetcher = this._fetch();
      if (!fetcher) throw new AppError('fetch yok.', ErrorCodes.UNSUPPORTED);
      var response = await fetcher(this.endpoints.health, {
        method: 'GET',
        headers: { Accept: 'application/json' }
      });
      var payload = null;
      if (response && typeof response.json === 'function') {
        try { payload = await response.json(); } catch (error) { payload = null; }
      }
      if (!response || response.ok !== true) {
        throw new AppError('Sağlık kontrolü başarısız.', ErrorCodes.SERVER, payload);
      }
      return payload || {};
    }
  }

  NS.AnalysisApi = AnalysisApi;
  NS.HttpAnalysisApi = HttpAnalysisApi;

  /** Fabrika: ileride farklı taşıma katmanları eklenebilsin diye. */
  NS.createAnalysisApi = function (config) {
    return new HttpAnalysisApi(config);
  };

  /* ------------------------------------------------------------------ *
   * PayloadNormalizer — sunucu sözleşmesini tek yerde toplar
   * ------------------------------------------------------------------ */
  var Payload = NS.Payload = {
    normalize: function (raw) {
      var data = Utils.isObject(raw) ? raw : {};

      // Geliştirme dalındaki eski ad ("ai_forgery") de desteklenir.
      var ai = data.ai_forensics || data.ai_forgery || null;

      var image = Utils.isObject(data.image) ? data.image : {};
      var analysisSize = NS.Geometry.size(data.analysis_size);
      if (!analysisSize.width || !analysisSize.height) {
        analysisSize = {
          width: Utils.num(image.width, 0),
          height: Utils.num(image.height, 0)
        };
      }

      return {
        raw: data,
        image: image,
        preview: Utils.text(data.preview),
        analysisSize: analysisSize,
        people: Utils.isObject(data.people) ? data.people : null,
        faces: Utils.isObject(data.faces) ? data.faces : null,
        ai: Utils.isObject(ai) ? ai : null,
        // Detectra ana sonucu korunur; ikinci hat kendi {status,result,...}
        // objesinde taşınır ve ana skora hiçbir zaman karıştırılmaz.
        aiComparison: Utils.isObject(ai) && Utils.isObject(ai.comparison) ? ai.comparison : null,
        forgery: Utils.isObject(data.forgery) ? data.forgery : null,
        copyMove: Utils.isObject(data.copy_move) ? data.copy_move : null,
        metadata: Utils.isObject(data.metadata) ? data.metadata : {},
        aiMetadata: Utils.isObject(data.ai_metadata) ? data.ai_metadata : null,
        modules: Utils.arr(data.modules),
        note: Utils.trim(Utils.text(data.note)),
        receivedAt: Date.now()
      };
    }
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);

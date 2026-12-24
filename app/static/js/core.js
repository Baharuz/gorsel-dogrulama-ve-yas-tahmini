/*!
 * Görsel Doğrulama ve Yaş Tahmini — çekirdek katman
 * EventBus, Store, ThemeManager, güvenli DOM yardımcıları, geometri ve
 * işaret (risk) düzeyi hesaplayıcısı.
 *
 * Bu dosya tarayıcıda <script> ile, Node testlerinde ise require() ile
 * yüklenebilecek şekilde global bir ad alanına yazar.
 */
(function (root) {
  'use strict';

  var NS = root.GorselIz = root.GorselIz || {};

  /* ------------------------------------------------------------------ *
   * Yapılandırma
   * ------------------------------------------------------------------ */
  NS.Config = Object.freeze({
    endpoints: Object.freeze({
      analyze: '/api/analyze',
      health: '/api/health'
    }),
    limits: Object.freeze({
      maxBytes: 10 * 1024 * 1024,
      maxOverlayItems: 100,
      timeoutMs: 180000
    }),
    // Sunucu yalnızca JPEG, PNG ve GIF kabul eder (bkz. app/__init__.py).
    acceptedTypes: Object.freeze([
      'image/jpeg',
      'image/png',
      'image/gif'
    ]),
    themeKey: 'gorsel-iz:theme',
    // Sunucudaki modüllerin (app/analysis.py -> modules) istemci karşılıkları.
    modules: Object.freeze([
      Object.freeze({ id: 'file', title: 'Dosya ve önizleme', engine: 'Pillow' }),
      Object.freeze({ id: 'forgery', title: 'Özellik tabanlı sahtecilik', engine: 'ORB' }),
      Object.freeze({ id: 'ai', title: 'Yapay zekâ sahtecilik modelleri', engine: 'Detectra / CIFAKE' }),
      Object.freeze({ id: 'people', title: 'Kişi sayımı', engine: 'PersonDetector' }),
      Object.freeze({ id: 'faces', title: 'Yüz ve yaş tahmini', engine: 'InsightFace + FairFace' }),
      Object.freeze({ id: 'metadata', title: 'Metadata işaretleri', engine: 'EXIF + üretim izleri' })
    ])
  });

  NS.Tones = Object.freeze({
    ok: 'var(--color-ok)',
    warn: 'var(--color-warn)',
    danger: 'var(--color-danger)',
    info: 'var(--md-sys-color-primary)'
  });

  /* ------------------------------------------------------------------ *
   * Utils
   * ------------------------------------------------------------------ */
  var Utils = NS.Utils = {
    isObject: function (value) {
      return !!value && typeof value === 'object' && !Array.isArray(value);
    },

    isArray: function (value) {
      return Object.prototype.toString.call(value) === '[object Array]';
    },

    arr: function (value) {
      return Utils.isArray(value) ? value : [];
    },

    /** Sayıya çevirir; geçersizse fallback döner. */
    num: function (value, fallback) {
      var n = typeof value === 'number' ? value : parseFloat(value);
      return isFinite(n) ? n : (fallback === undefined ? 0 : fallback);
    },

    /** Boş/geçersiz değerlerde '' döner; her zaman string üretir. */
    text: function (value) {
      if (value === null || value === undefined) return '';
      if (typeof value === 'string') return value;
      if (typeof value === 'number' || typeof value === 'boolean') return String(value);
      return '';
    },

    trim: function (value) {
      return Utils.text(value).replace(/^\s+|\s+$/g, '');
    },

    firstOf: function () {
      for (var i = 0; i < arguments.length; i += 1) {
        var value = arguments[i];
        if (value !== null && value !== undefined && value !== '') return value;
      }
      return null;
    },

    clamp: function (value, min, max) {
      return Math.min(Math.max(value, min), max);
    },

    /** 1024 -> "1 KB" */
    formatBytes: function (bytes) {
      var size = Utils.num(bytes, 0);
      if (size <= 0) return '0 B';
      var units = ['B', 'KB', 'MB', 'GB'];
      var index = Math.min(Math.floor(Math.log(size) / Math.log(1024)), units.length - 1);
      var value = size / Math.pow(1024, index);
      return (index === 0 ? String(Math.round(value)) : (Math.round(value * 10) / 10).toString()) + ' ' + units[index];
    },

    /**
     * 0..1 aralığındaki değerleri yüzdeye çevirir; 1'den büyük değerler
     * zaten yüzde kabul edilir. Böylece hem 0.8 hem 80 doğru gösterilir.
     */
    formatPercent: function (value, digits) {
      var n = Utils.num(value, NaN);
      if (!isFinite(n)) return '—';
      var percent = n <= 1 ? n * 100 : n;
      var fix = digits === undefined ? 0 : digits;
      return '%' + (Math.round(percent * Math.pow(10, fix)) / Math.pow(10, fix)).toFixed(fix);
    },

    aiSuspect: function (result, probability, threshold) {
      if (result.label === 'natural_like') return false;
      if (result.label === 'ai_generated_suspect') return true;
      return Utils.num(probability, 0) >= Utils.num(threshold, 0.5);
    },

    aiPercent: function (value, threshold) {
      var score = Utils.num(value, NaN);
      if (threshold != null && score < threshold && Utils.formatPercent(score, 2) === Utils.formatPercent(threshold, 2)) {
        return '< ' + Utils.formatPercent(threshold);
      }
      return Utils.formatPercent(score, 2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1');
    },

    /** Doğrudan 0..1 olasılık -> 0..100 sayı (gauge/bar genişliği için). */
    toPercentNumber: function (value) {
      var n = Utils.num(value, NaN);
      if (!isFinite(n)) return 0;
      return Utils.clamp(n <= 1 ? n * 100 : n, 0, 100);
    },

    formatMs: function (ms) {
      var value = Utils.num(ms, 0);
      if (value < 1000) return Math.round(value) + ' ms';
      return (Math.round(value / 100) / 10).toString() + ' sn';
    }
  };

  /* ------------------------------------------------------------------ *
   * Dom — testlerde de çalışan, istisna atmayan güvenli sarmalayıcılar
   * ------------------------------------------------------------------ */
  var Dom = NS.Dom = {
    doc: function () {
      return typeof document !== 'undefined' && document ? document : null;
    },

    byId: function (id) {
      var doc = Dom.doc();
      if (!doc || typeof doc.getElementById !== 'function') return null;
      return doc.getElementById(id);
    },

    /** createElement + güvenli özellik atama. Metin her zaman textContent ile yazılır. */
    el: function (tag, options) {
      var doc = Dom.doc();
      if (!doc || typeof doc.createElement !== 'function') return null;
      var element = doc.createElement(tag);
      var opts = options || {};
      if (opts.className) element.className = opts.className;
      if (opts.id) element.id = opts.id;
      if (opts.text !== undefined && opts.text !== null) element.textContent = String(opts.text);
      if (opts.hidden) element.hidden = true;
      if (opts.attrs) Dom.attrs(element, opts.attrs);
      if (opts.style) {
        Object.keys(opts.style).forEach(function (name) {
          Dom.prop(element, name, opts.style[name]);
        });
      }
      if (opts.children) Dom.append(element, opts.children);
      return element;
    },

    /** Kısayol: Dom.el(tag, {className, text}) */
    node: function (tag, className, text) {
      return Dom.el(tag, { className: className, text: text });
    },

    text: function (element, value) {
      if (!element) return;
      element.textContent = value === null || value === undefined ? '' : String(value);
    },

    clear: function (element) {
      if (!element) return;
      if (typeof element.replaceChildren === 'function') {
        element.replaceChildren();
        return;
      }
      if (typeof element.removeChild === 'function') {
        while (element.firstChild) element.removeChild(element.firstChild);
      }
    },

    append: function (parent) {
      if (!parent || typeof parent.append !== 'function') return parent;
      for (var i = 1; i < arguments.length; i += 1) {
        var child = arguments[i];
        if (!child) continue;
        if (Utils.isArray(child)) {
          for (var j = 0; j < child.length; j += 1) {
            if (child[j]) parent.append(child[j]);
          }
        } else {
          parent.append(child);
        }
      }
      return parent;
    },

    /** classList varsa kullanır, yoksa className metnini günceller. */
    cls: function (element, name, enabled) {
      if (!element || !name) return;
      if (element.classList && typeof element.classList.toggle === 'function') {
        element.classList.toggle(name, !!enabled);
        return;
      }
      var parts = Utils.text(element.className).split(/\s+/).filter(Boolean);
      var index = parts.indexOf(name);
      if (enabled && index === -1) parts.push(name);
      if (!enabled && index !== -1) parts.splice(index, 1);
      element.className = parts.join(' ');
    },

    /** CSS değişkenleri için setProperty, normal özellikler için atama. */
    prop: function (element, name, value) {
      if (!element || !element.style) return;
      if (name.indexOf('--') === 0 && typeof element.style.setProperty === 'function') {
        element.style.setProperty(name, String(value));
      } else {
        element.style[name] = value;
      }
    },

    attrs: function (element, map) {
      if (!element || !map) return;
      Object.keys(map).forEach(function (name) {
        var value = map[name];
        if (value === null || value === undefined || value === false) return;
        if (typeof element.setAttribute === 'function') {
          element.setAttribute(name, value === true ? '' : String(value));
        }
      });
    },

    attr: function (element, name, value) {
      if (!element || !name) return;
      if (value === null || value === undefined) {
        if (typeof element.removeAttribute === 'function') element.removeAttribute(name);
        return;
      }
      if (typeof element.setAttribute === 'function') {
        element.setAttribute(name, value === true ? '' : String(value));
      }
    },

    show: function (element, visible) {
      if (element) element.hidden = !visible;
    },

    enable: function (element, enabled) {
      if (!element) return;
      element.disabled = !enabled;
    }
  };

  /* ------------------------------------------------------------------ *
   * EventBus
   * ------------------------------------------------------------------ */
  function EventBus() {
    this._handlers = Object.create(null);
  }

  EventBus.prototype.on = function (name, handler) {
    if (!name || typeof handler !== 'function') return function () {};
    var list = this._handlers[name] || (this._handlers[name] = []);
    list.push(handler);
    var self = this;
    return function () { self.off(name, handler); };
  };

  EventBus.prototype.once = function (name, handler) {
    var off = this.on(name, function (payload) {
      off();
      handler(payload);
    });
    return off;
  };

  EventBus.prototype.off = function (name, handler) {
    var list = this._handlers[name];
    if (!list) return;
    var index = list.indexOf(handler);
    if (index !== -1) list.splice(index, 1);
  };

  EventBus.prototype.emit = function (name, payload) {
    var list = this._handlers[name];
    if (!list || !list.length) return;
    list.slice().forEach(function (handler) {
      try {
        handler(payload);
      } catch (error) {
        if (root.console && typeof root.console.error === 'function') {
          root.console.error('[EventBus] "' + name + '" dinleyicisi hata verdi:', error);
        }
      }
    });
  };

  EventBus.prototype.clear = function () {
    this._handlers = Object.create(null);
  };

  NS.EventBus = EventBus;

  /* ------------------------------------------------------------------ *
   * Store — tek yönlü durum kabı
   * ------------------------------------------------------------------ */
  function Store(initialState) {
    this._state = Object.assign({}, initialState || {});
    this._listeners = [];
  }

  Store.prototype.get = function (key) {
    if (key === undefined) return this._state;
    return this._state[key];
  };

  Store.prototype.set = function (patch) {
    if (!patch) return this._state;
    this._state = Object.assign({}, this._state, patch);
    var snapshot = this._state;
    this._listeners.slice().forEach(function (listener) {
      try {
        listener(snapshot, patch);
      } catch (error) {
        if (root.console && typeof root.console.error === 'function') {
          root.console.error('[Store] abone hata verdi:', error);
        }
      }
    });
    return this._state;
  };

  Store.prototype.subscribe = function (listener) {
    if (typeof listener !== 'function') return function () {};
    var self = this;
    this._listeners.push(listener);
    return function () {
      var index = self._listeners.indexOf(listener);
      if (index !== -1) self._listeners.splice(index, 1);
    };
  };

  Store.prototype.reset = function (initialState) {
    this._state = Object.assign({}, initialState || {});
    this._listeners.slice().forEach(function (listener) {
      try { listener(this._state, this._state); } catch (error) { /* sessiz */ }
    }, this);
    return this._state;
  };

  NS.Store = Store;

  /* ------------------------------------------------------------------ *
   * ThemeManager — kalıcı, sistem tercihine saygılı tema
   * ------------------------------------------------------------------ */
  function ThemeManager(options) {
    var opts = options || {};
    this.key = opts.key || NS.Config.themeKey;
    this.onChange = typeof opts.onChange === 'function' ? opts.onChange : null;
    this.current = null;
  }

  ThemeManager.prototype._storage = function () {
    try {
      return root.localStorage || null;
    } catch (error) {
      return null;
    }
  };

  ThemeManager.prototype._media = function () {
    if (typeof root.matchMedia !== 'function') return null;
    try {
      return root.matchMedia('(prefers-color-scheme: dark)');
    } catch (error) {
      return null;
    }
  };

  ThemeManager.prototype.read = function () {
    var storage = this._storage();
    if (!storage || typeof storage.getItem !== 'function') return null;
    try {
      var value = storage.getItem(this.key);
      return value === 'dark' || value === 'light' ? value : null;
    } catch (error) {
      return null;
    }
  };

  ThemeManager.prototype.prefer = function () {
    var media = this._media();
    return media && media.matches ? 'dark' : 'light';
  };

  ThemeManager.prototype.apply = function (theme, persist) {
    var next = theme === 'dark' ? 'dark' : 'light';
    this.current = next;
    var doc = Dom.doc();
    if (doc && doc.documentElement) {
      if (typeof doc.documentElement.setAttribute === 'function') {
        doc.documentElement.setAttribute('data-theme', next);
      } else if (doc.documentElement.dataset) {
        doc.documentElement.dataset.theme = next;
      }
    }
    if (persist !== false) {
      var storage = this._storage();
      if (storage && typeof storage.setItem === 'function') {
        try { storage.setItem(this.key, next); } catch (error) { /* kota dolu */ }
      }
    }
    if (this.onChange) this.onChange(next);
    return next;
  };

  ThemeManager.prototype.init = function () {
    return this.apply(this.read() || this.prefer(), false);
  };

  ThemeManager.prototype.toggle = function () {
    return this.apply(this.current === 'dark' ? 'light' : 'dark');
  };

  NS.ThemeManager = ThemeManager;

  /* ------------------------------------------------------------------ *
   * Geometry — koordinat ölçekleme (piksel ve yüzde)
   * ------------------------------------------------------------------ */

  /** [x1, y1, x2, y2] veya [x1, y1, x2, y2, güven] dizisini {x, y, w, h} yapar. */
  function rectFromPoints(box) {
    if (!Utils.isArray(box) || box.length < 4) return null;
    var x1 = Utils.num(box[0], NaN);
    var y1 = Utils.num(box[1], NaN);
    var x2 = Utils.num(box[2], NaN);
    var y2 = Utils.num(box[3], NaN);
    if (!isFinite(x1) || !isFinite(y1) || !isFinite(x2) || !isFinite(y2)) return null;
    return {
      x: Math.min(x1, x2),
      y: Math.min(y1, y2),
      w: Math.abs(x2 - x1),
      h: Math.abs(y2 - y1)
    };
  }

  /** {x, y, width, height} veya {x1, y1, x2, y2} nesnesini {x, y, w, h} yapar. */
  function rectFromObject(box) {
    if (!Utils.isObject(box)) return null;
    if (box.x1 !== undefined && box.x2 !== undefined) return rectFromPoints([box.x1, box.y1, box.x2, box.y2]);
    if (box.x !== undefined && box.w !== undefined) {
      return { x: Utils.num(box.x), y: Utils.num(box.y), w: Utils.num(box.w), h: Utils.num(box.h) };
    }
    if (box.x !== undefined && box.width !== undefined) {
      return { x: Utils.num(box.x), y: Utils.num(box.y), w: Utils.num(box.width), h: Utils.num(box.height) };
    }
    if (box.left !== undefined && box.width !== undefined) {
      return { x: Utils.num(box.left), y: Utils.num(box.top), w: Utils.num(box.width), h: Utils.num(box.height) };
    }
    return null;
  }

  var Geometry = NS.Geometry = {
    rectFromPoints: rectFromPoints,
    rectFromObject: rectFromObject,

    /**
     * API'deki köşe çiftleri [x1, y1, x2, y2] (kopyala-taşı bölgeleri,
     * kişi kutuları) için güvenli dönüşüm.
     */
    rect: function (box) {
      var rect = rectFromPoints(box);
      if (rect) return rect;
      return rectFromObject(box);
    },

    /** Yüzler [x, y, w, h] biçiminde gelir. */
    faceRect: function (box) {
      if (Utils.isArray(box) && box.length >= 4 && Utils.num(box[2], 0) > 0 && Utils.num(box[3], 0) > 0) {
        return { x: Utils.num(box[0]), y: Utils.num(box[1]), w: Utils.num(box[2]), h: Utils.num(box[3]) };
      }
      return rectFromObject(box);
    },

    /**
     * Piksel koordinatlarını kaynak boyuta oranlayıp yüzde kutusuna çevirir.
     * Yüzde tabanlı katman, önizleme her boyutta ölçeklense de doğru kalır.
     */
    percent: function (rect, source) {
      var width = Utils.num(source && source.width, 0);
      var height = Utils.num(source && source.height, 0);
      if (!rect || !width || !height) return null;
      return {
        left: (rect.x / width) * 100,
        top: (rect.y / height) * 100,
        width: (rect.w / width) * 100,
        height: (rect.h / height) * 100
      };
    },

    /** Kaynak boyutunu {width, height} olarak normalize eder (dizi de olabilir). */
    size: function (value) {
      if (Utils.isArray(value) && value.length >= 2) {
        return { width: Utils.num(value[0], 0), height: Utils.num(value[1], 0) };
      }
      if (Utils.isObject(value)) {
        return {
          width: Utils.num(Utils.firstOf(value.width, value.w), 0),
          height: Utils.num(Utils.firstOf(value.height, value.h), 0)
        };
      }
      return { width: 0, height: 0 };
    }
  };

  /* ------------------------------------------------------------------ *
   * Signals — "risk" yerine gerçek işaret düzeyi (olasılık DEĞİL)
   * ------------------------------------------------------------------ */
  var Signals = NS.Signals = {
    DISCLAIMER: 'Bu gösterge bir olasılık değildir; kaç bağımsız bulgunun ' +
      'işaret verdiğini sayar.',

    /** Rapordaki modül durumlarından deterministik işaret listesi üretir. */
    evaluate: function (report) {
      var data = report || {};
      var reasons = [];

      var ai = data.ai;
      if (ai && ai.status === 'ok' && Utils.isObject(ai.result)) {
        var result = ai.result;
        var validated = result.validated_input !== false;
        var probability = Utils.firstOf(result.ensemble_ai_probability, result.ai_probability);
        var threshold = Utils.firstOf(result.threshold, 0.5);
        if (validated && Utils.aiSuspect(result, probability, threshold)) {
          reasons.push('Yapay zekâ modeli üretim şüphesi bildirdi (' +
            Utils.aiPercent(probability, threshold) + ' ≥ eşik ' + Utils.formatPercent(threshold) + ').');
        }
        if (result.consensus === false) {
          reasons.push('İki model farklı yönde sonuç verdi.');
        }
      }

      var forgery = data.forgery;
      if (forgery && forgery.status === 'suspicious') {
        reasons.push('Özellik tabanlı analiz kopyala-taşı şüphesi buldu.');
      }

      var copyMove = data.copyMove;
      if (copyMove && copyMove.status === 'suspected') {
        reasons.push('ORB kopya analizi şüpheli bölge bildirdi.');
      }

      var aiMetadata = data.aiMetadata;
      if (aiMetadata && aiMetadata.status !== 'error' && aiMetadata.status !== 'unavailable'
          && Utils.arr(aiMetadata.matches).length) {
        reasons.push('Metadata içinde AI üretimine ilişkin bir işaret bulundu.');
      }

      var count = reasons.length;
      var level = count === 0 ? 'none' : (count <= 2 ? 'medium' : 'high');
      var tone = level === 'none' ? 'ok' : (level === 'medium' ? 'warn' : 'danger');
      var label = level === 'none'
        ? 'Belirgin sahtecilik işareti yok'
        : (level === 'medium' ? 'Orta düzey işaret' : 'Yüksek düzey işaret');

      return {
        count: count,
        score: Math.round((count / 5) * 100),
        level: level,
        tone: tone,
        label: label,
        color: NS.Tones[tone] || NS.Tones.info,
        reasons: reasons
      };
    }
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);

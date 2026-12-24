# Material Web (yerelleştirilmiş ESM paketi)

Bu klasör, `@material/web` bileşen kitaplığının **tek dosyalık, kendi kendine
yeten** (self-contained) ESM derlemesini içerir. Uygulama çalışırken hiçbir ağ
importu yapmaz; `node_modules` veya ek çalışma zamanı bağımlılığı gerekmez.

| Alan | Değer |
| --- | --- |
| Paket | `@material/web` |
| Sürüm | **2.5.0** (jsDelivr `latest` etiketi ve `cdn.jsdelivr.net/npm/@material/web@2.5.0/all.js/+esm` ile doğrulandı) |
| Dosya | `material-web.esm.js` |
| Boyut | 479.131 bayt (gzip ~84 KB) |
| SHA-256 | `0d6d7091b007d68aa565143a63ac8eb7b1d77a79b81ca2894c075e602931e759` |
| Biçim | ESM, tarayıcı hedefi `es2020`, minify edilmiş, lisans yorumları dosya sonunda |
| Derleyici | esbuild 0.28.2 (yerel, geçici klasörde) |
| Üretim tarihi | 2026-12-24 |

## Neden yerelleştirildi?

1. Çevrimdışı/kapalı ağda çalışabilmesi ve CDN kesintisine bağlı kalmaması.
2. jsDelivr'ın hazır paketi **bozuk**: `cdn.jsdelivr.net/npm/@material/web@2.5.0/all.js/+esm`
   çıktısında `customElements` referansı **hiç yok** (Rollup yan etkileri
   budamış), yani bileşenler kayıt edilmiyor. Bu dosya ise 44 bileşeni
   `customElements.define` ile kaydeder.
3. Tek istek, sürüm sabit, içerik denetlenebilir (aşağıdaki SHA-256).

## Bağlama (şablon tarafı)

`index.html` içindeki `importmap` bloğu ve `@material/web/all.js` importu
kaldırılır; yerine tek bir modül betiği kalır:

```html
<script type="module">
  import "{{ url_for('static', filename='vendor/material-web/material-web.esm.js') }}";
</script>
```

Dosya yalnızca yan etki (bileşen kaydı) içindir, dışa aktarımı yoktur; bir kez
yüklenmesi yeterlidir. `js/core.js → services.js → ui.js → main.js` sırası
değişmez, bu betik onlardan önce yüklenmelidir.

## Kayıtlı bileşenler (44)

`md-assist-chip, md-branded-fab, md-checkbox, md-chip-set, md-circular-progress,
md-dialog, md-divider, md-elevated-button, md-fab, md-filled-button,
md-filled-icon-button, md-filled-select, md-filled-text-field,
md-filled-tonal-button, md-filled-tonal-icon-button, md-filter-chip, md-icon,
md-icon-button, md-input-chip, md-item, md-linear-progress, md-list,
md-list-item, md-menu, md-menu-item, md-outlined-button, md-outlined-icon-button,
md-outlined-select, md-outlined-text-field, md-primary-tab, md-radio, md-ripple,
md-secondary-tab, md-select-option, md-slider, md-sub-menu, md-suggestion-chip,
md-switch, md-tab, md-tabs, md-text-button` (+ iç yardımcı öğeler: `md-focus-ring`,
`md-elevation`, `md-filled-field`, `md-outlined-field`, `md-menu-hidden`)

Not: `@material/web` paketinde bulunan `md-badge`, `md-*-card`, `md-navigation-*`
ve `md-outlined-segmented-button*` bileşenleri upstream `all.js` dosyasında
**yer almaz**; bu paket `all.js` eşdeğeri olduğu için onlar da yoktur. Şablonda
kullanılan 12 etiketin tamamı (`md-filled-button`, `md-text-button`,
`md-outlined-button`, `md-filled-tonal-button`, `md-icon-button`, `md-icon`,
`md-tabs`, `md-primary-tab`, `md-dialog`, `md-switch`, `md-ripple`,
`md-circular-progress`) pakette mevcuttur.

## Yeniden üretim

Proje kökünde `node_modules` **oluşturulmaz**; tüm işlem geçici klasörde yapılır.

```powershell
$dir = Join-Path $env:TEMP "mw-build"
Remove-Item -Recurse -Force $dir -ErrorAction SilentlyContinue
New-Item -ItemType Directory $dir | Out-Null
Set-Location $dir
npm init -y
npm install --no-audit --no-fund "@material/web@2.5.0" esbuild@0.28.2

# Giriş dosyası: yalnızca all.js yan etkileri
'import "@material/web/all.js";' | Set-Content -Encoding UTF8 entry-all.js

node node_modules/esbuild/bin/esbuild entry-all.js `
  --bundle --format=esm --platform=browser --target=es2020 `
  --minify --charset=utf8 --legal-comments=eof `
  --outfile=material-web.esm.js
```

Çıktı `app/static/vendor/material-web/material-web.esm.js` üzerine kopyalanır.
Sürüm yükseltilirken bu README'deki sürüm, boyut ve SHA-256 alanları güncellenir.

## Lisanslar

- `@material/web` 2.5.0 — Apache-2.0 (`licenses/material-web-LICENSE.txt`)
- `lit` 3.3.3, `lit-html` 3.3.3, `lit-element` 4.2.2,
  `@lit/reactive-element` 2.1.2, `@lit/context` 1.1.6 — BSD-3-Clause
  (`licenses/lit*-LICENSE.txt`)
- `tslib` 2.9.1 — 0BSD (`licenses/tslib-LICENSE.txt`)

Paketlenmiş dosyanın sonunda her modülün `@license` / SPDX başlıkları
(`--legal-comments=eof`) korunmuştur.

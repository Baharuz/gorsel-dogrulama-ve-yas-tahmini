# Snake Game — Uçtan Uca (E2E) Testler

Bu klasör, `odevler/snake-game` (VB.NET WinForms) uygulamasını gerçek pencere üzerinden süren
PowerShell tabanlı uçtan uca test betiklerini içerir. Testler önce kusurları ortaya çıkardı
(27/39), ardından kusurlar oyun kodunda düzeltildi ve betikler düzeltilmiş derlemeye göre
güncellendi — son durum **39/39 PASS**.

## Dosyalar

| Dosya | Görev |
|---|---|
| `snake_ui.ps1` | Win32 API (User32/GDI) yardımcıları: pencere bulma, öne alma, tuş gönderme (`Press-Key`, `PressFast`), istemci alanını yakalama, piksel/renk okuma |
| `check_snake_e2e.ps1` | Senaryo koşucusu; STD maddelerini sırayla uygular ve JSON rapor üretir |

## Gereksinimler

- Windows + Windows PowerShell 5.1 (ek modül gerekmez)
- Derlenmiş uygulama: `1-Odev-Snake_Game\Snake_Game\bin\Debug\Snake_Game.exe`
- Ekran görüntüsü/kanıt klasörü yazılabilir olmalı

## Çalıştırma

```powershell
cd odevler\snake-game
powershell -NoProfile -ExecutionPolicy Bypass -File tests\check_snake_e2e.ps1
```

İsteğe bağlı ortam değişkenleri:

- `SNAKE_EXE` — farklı bir exe yolu
- `SNAKE_EVIDENCE` — rapor/kanıt klasörü (varsayılan `odevler/snake-game/docs/evidence`)

Tek bir senaryo grubu için hedef adı verilebilir: `... check_snake_e2e.ps1 tc03`
(`tc01`…`tc06`).

Rapor: `docs/evidence/snake-report.json` (toplam/geçen/kalan ve senaryo bazında beklenen–gerçek),
senaryo bazlı ara çıktılar `docs/evidence/results-tc0N.json`, ekran görüntüleri aynı klasörde.

## Derleme

Bu ortamda MSBuild (Windows SDK / `resgen`) bulunmadığı için exe, projenin kendi derleyicisiyle
(`vbc` 3.5) doğrudan derlenir:

```powershell
$vbc = 'C:\Windows\Microsoft.NET\Framework64\v3.5\vbc.exe'
cd odevler\snake-game\1-Odev-Snake_Game\Snake_Game
& $vbc /target:winexe /out:bin\Debug\Snake_Game.exe /main:Snake_Game.Program /rootnamespace:Snake_Game `
    /optionexplicit+ /optionstrict- /optioninfer+ `
    /imports:Microsoft.VisualBasic,System,System.Collections,System.Collections.Generic,System.Data,System.Drawing,System.Diagnostics,System.Windows.Forms,System.Linq,System.Xml.Linq `
    /r:System.dll /r:System.Data.dll /r:System.Drawing.dll /r:System.Windows.Forms.dll /r:System.Xml.dll /r:System.Core.dll /r:System.Xml.Linq.dll `
    Form1.vb Form1.Designer.vb "My Project\AssemblyInfo.vb" <giris-noktasi.vb>
```

`<giris-noktasi.vb>`, `My Project\Application.Designer.vb` yerine kullanılan 8 satırlık modüldür
(`<STAThread>` + `Application.Run(New Form1())`). `bin/Debug/Snake_Game.exe` bu komutla üretildi
(sha256 `FB7F3EDE…F61F7A`); zip'teki eski derleme `AF320EAF…B73628` idi.

## Test yaklaşımı

- Uygulama `Start-Process` ile açılır, `EnumWindows` ile penceresi bulunur ve öne alınır.
- Tuşlar `keybd_event` ile gönderilir (yön: `w/a/s/d`). Zaman kritik manevralarda beklemesiz
  `PressFast` kullanılır (normal `Press-Key` 95 ms beklediği için bir tick'i kaçırır).
- Yılanın konumu, yem ve duvar çarpışması istemci alanı ekran görüntüsünden piksel/renk analiziyle izlenir.
- Oyun tick'i ~62 ms, yılan her tick'te 10 px ilerler. Dönüş kontrolü için tick gözlenir: baş bir hücre
  ilerledikten hemen sonra yeni yön basılır (ölçülen adım 10 px = tam 1 hücre).
- Sonuçlar `SNAKE_GAME_STD.docx` (ve `STD_YilanOyunu.docx`) maddelerine göre değerlendirilir.

## Son koşu özeti (24 Aralık 2026, düzeltme sonrası)

39 kontrolün **39**'u geçti, **0** kaldı, **0** çalıştırılamadı. Ayrıntılı rapor:
`../docs/TEST-RAPORU.md`, makine okunur özet: `../docs/evidence/snake-report.json`.

| Senaryo | STD | Kontrol | Sonuç |
|---|---|---|---|
| TC-1 Hareket ve yön kontrolü | 3.1 | 9 | 9/9 PASS |
| TC-2 Yem yeme ve büyüme | 3.2 | 4 | 4/4 PASS |
| TC-3 Kendine/gövdeye çarpma | 3.3 | 2 | 2/2 PASS |
| TC-4 Duvarlar ve oyun sonu | 3.4 | 17 | 17/17 PASS |
| TC-5 Ters yön koruması | 3.5 | 4 | 4/4 PASS |
| TC-6 Skor görüntüleme | 3.6 | 3 | 3/3 PASS |

## Düzeltilen kusurlar

| # | STD | Yer | Kusur | Doğrulama |
|---|---|---|---|---|
| D1 | 3.1/3.3 | `Form1.vb` | Oyun bittikten sonra tuşlar yön değiştiriyor, yılan ölmeye devam ediyordu (oyun sonu kilidi yok) | TC-04/4, TC-04/5 (`hareket=False`) |
| D2 | 3.5 | `Form1.vb` | Ters yön (180°) tuşu kabul ediliyordu; yılan kendi gövdesine giriyordu | TC-05 4/4 |
| D3 | 3.6 | `Form1.Designer.vb`, `Form1.vb` | Formda skor etiketi, skor değişkeni ve güncelleme yoktu | TC-06/1, TC-06/2 |
| D4 | 3.3 | `Form1.vb` | Kendine çarpma mesajı "You Lost Lose" (şartname: "You Lost") | TC-03/1 |
| D5 | 3.2 | `Form1.vb` | Ok tuşları da yön değiştiriyordu (şartname yalnız `w/a/s/d`) | TC-01/6 |
| D6 | 3.6 | `Form1.vb` | Yeni gövde hücresi `Controls.Add` ile yanlış indekse ekleniyordu | TC-02/1–4, TC-06/2 |
| D7 | 3.3 | `Form1.vb` | Oyun sonu mesajında toplam skor yoktu; mesaj birden fazla kez açılabiliyordu | TC-06/3 |

## Kendine çarpma nasıl üretiliyor?

Oyun gövdeyi kaydırdıktan **sonra** baş konumunu kontrol eder ve kuyruk hücresini hariç tutar
(`For i = 1 To lenght_of_Snake - 1`). Bu nedenle kendine çarpma, ancak 1 hücrelik (10 px) kapalı
karenin dört hücresini de gövde kapladığında oluşur: giriş hücresi gövdenin 4. halkası olmalıdır,
yani yılan en az **6 segment** (5 yem) olmalıdır. Test bu yüzden yılanı 5 yemle büyütür, sahnenin
ortasına sürer ve `d→s→a→w` karesini tick'e senkron basar.

Ters yön uygulamada yok sayıldığı için yılanın kendi gövdesine girmesinin başka yolu yoktur.
Kapanın kendine çarpma olduğu iki kanıtla gösterilir: (a) baş daha önce bulunduğu konuma döner,
(b) ölüm anında baş duvara en az 30 px uzaktadır (ölçülen: 195 px) — duvar çarpışması imkânsızdır.
Rapor notunda ikisi de yazılır.

## Notlar

- Betikler yalnız `Snake_Game` sürecini kapatır; başka süreçlere dokunmaz.
- Pencere otomasyonu nedeniyle testler etkileşimli masaüstü oturumu gerektirir (headless CI için uygun değildir).
- Yem konumu rastgele olduğu için yem sürüşü otomatik tekrarlanır; yılan sürüş sırasında ölürse test
  bunu ürün kusuru saymaz, `NOT_RUN` olarak işaretler (bu koşuda hiç oluşmadı).

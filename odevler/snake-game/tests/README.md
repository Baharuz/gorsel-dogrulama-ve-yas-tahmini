# Snake Game — Uçtan Uca (E2E) Testler

Bu klasör, `odevler/snake-game` (VB.NET WinForms) uygulamasını gerçek pencere üzerinden süren
PowerShell tabanlı uçtan uca test betiklerini içerir. Oyun kodunda değişiklik yapılmamıştır.

## Dosyalar

| Dosya | Görev |
|---|---|
| `snake_ui.ps1` | Win32 API (User32/GDI) yardımcıları: pencere bulma, öne alma, tuş gönderme, istemci alanını yakalama, piksel/renk okuma |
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

Rapor: `snake-report.json` (toplam/geçen/kalan ve senaryo bazında beklenen–gerçek).

## Test yaklaşımı

- Uygulama `Start-Process` ile açılır, `EnumWindows` ile penceresi bulunur ve öne alınır.
- Tuşlar `keybd_event` ile gönderilir (yön: `w/a/s/d`).
- Yılanın konumu, yem ve duvar çarpışması istemci alanı ekran görüntüsünden piksel/renk analiziyle izlenir.
- Sonuçlar `SNAKE_GAME_STD.docx` (ve `STD_YilanOyunu.docx`) maddelerine göre değerlendirilir.

## Son koşu özeti (24 Aralık 2026)

39 kontrolün **27**'si geçti, **10**'u kaldı, **2**'si çalıştırılamadı. Ayrıntılı rapor: `../docs/TEST-RAPORU.md`.
Kalan maddeler üç başlıkta toplanıyor:

1. **Skor göstergesi yok (TC-06/1–3, 3 kontrol).** `Form1.vb` ve `Form1.Designer.vb` içinde skor değişkeni,
   etiketi veya çizimi bulunmuyor; başlangıçta 0, yem yendikçe artan ve oyun sonunda toplam skor gösterilemiyor.
2. **Ters yön kilidi yok (TC-05, 2 kaldı + 2 çalıştırılamadı).** `Form1_KeyPress` gelen tuşu doğrudan uygular;
   sağa giderken `a`, sola giderken `d` basıldığında yılan kendi gövdesine girip oyunu bitiriyor. `w→s` ve
   `s→w` yönleri için otomasyon yeterli segment büyüyemediğinden koşulamadı.
3. **Oyun sonu kilidi yok (TC-04/4 × 4 duvar, 4 kontrol).** Duvara çarpıp "You Lost" kapatıldıktan sonra
   herhangi bir tuşa basmak `tm_SnakeMover.Start()` çağrısıyla hareketi yeniden başlatıyor.

Kalan 1 kontrol, dört duvar senaryosunun birlikte değerlendirilmesidir (TC-04/5, yukarıdaki 3. maddeyle ilişkili).

Ayrıca raporda belgelenen küçük farklar (D4–D6): kendine çarpma mesajı "You Lost Lose" (duvarda "You Lost"),
ok tuşlarının yön değiştirmemesi, yeni segmentin bir sonraki yeme kadar görünmemesi.

Geçen başlıklar: form açılışı ve boyutu, oyun alanı ve yılanın oluşması, `w/a/s/d` ile hareket, yem yeme ve
yılanın uzaması, dört duvarda çarpışma ve "You Lost" mesajı.

## Notlar

- Betikler yalnız `Snake_Game` sürecini kapatır; başka süreçlere dokunmaz.
- Pencere otomasyonu nedeniyle testler etkileşimli masaüstü oturumu gerektirir (headless CI için uygun değildir).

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

39 kontrolün **27**'si geçti, **12**'si kaldı. Ayrıntılı rapor: `../docs/TEST-RAPORU.md`.
Kalan maddeler üç başlıkta toplanıyor:

1. **Skor göstergesi yok (rapor: TC-5).** `Form1.vb` ve `Form1.Designer.vb` içinde skor değişkeni, etiketi
   veya çizimi bulunmuyor; bu nedenle başlangıçta 0, yem yendikçe artan ve oyun sonunda toplam skor
   gösterilemiyor. (3 kontrol)
2. **Ters yön kilidi yok (rapor: TC-4).** `Form1_KeyPress` gelen tuşu doğrudan uygular; sağa giderken `a`,
   sola giderken `d` basıldığında yılan kendi gövdesine girer ve oyun "You Lost Lose" ile biter. Beklenen
   davranış ters yönün yok sayılmasıdır. (4 kontrol)
3. **Oyun sonu kilidi yok (rapor: TC-3/3.6).** Duvara çarpıp "You Lost" kapatıldıktan sonra herhangi bir tuşa
   basmak `tm_SnakeMover.Start()` çağrısıyla hareketi yeniden başlatıyor; oyun bitmiş sayılmıyor. (4 kontrol)

Kalan 1 kontrol, dört duvar senaryosunun tamamının birlikte değerlendirilmesidir (yukarıdaki maddelerle ilişkili).

Ayrıca raporda belgelenen küçük farklar: kendine çarpma mesajı "You Lost Lose" (duvarda "You Lost"), ok
tuşlarının yön değiştirmemesi, yeni segmentin bir sonraki yeme kadar görünmemesi.

Geçen başlıklar: form açılışı ve boyutu, oyun alanı ve yılanın oluşması, `w/a/s/d` ile hareket, yem yeme ve
yılanın uzaması, dört duvarda çarpışma ve "You Lost" mesajı.

## Notlar

- Betikler yalnız `Snake_Game` sürecini kapatır; başka süreçlere dokunmaz.
- Pencere otomasyonu nedeniyle testler etkileşimli masaüstü oturumu gerektirir (headless CI için uygun değildir).

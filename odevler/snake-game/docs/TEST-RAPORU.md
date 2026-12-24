# Snake Game — Uçtan Uca Test Raporu

**Uygulama:** `1-Odev-Snake_Game/Snake_Game` (VB.NET WinForms, .NET Framework)
**Çalıştırılan dosya:** `Snake_Game/bin/Debug/Snake_Game.exe`
**Şartname:** `SNAKE_GAME_STD.docx` (bölüm 3.1–3.6) ve `../STD_YilanOyunu.docx`
**Test biçimi:** Gerçek exe çalıştırıldı; PowerShell + Win32 P/Invoke ile pencere/çocuk kontrolleri okundu,
`keybd_event` ile gerçek tuş gönderildi. Ekran görüntüleri `PrintWindow` ile alındı.

## Düzeltme sonrası doğrulama (24 Aralık 2026) → 39/39 GEÇTİ

İlk koşunun bulduğu kusurlar `Form1.vb` / `Form1.Designer.vb` içinde düzeltildi, exe kaynaklardan
yeniden derlendi (sha256 `FB7F3EDE…F61F7A`) ve aynı betikler düzeltilmiş derlemeye karşı tekrar
koşturuldu.

| Test | Senaryo | Sonuç | Kontrol |
|------|---------|-------|---------|
| TC-1 | Hareket ve yön kontrolü (3.1) | **GEÇTİ** | 9/9 |
| TC-2 | Yem yeme ve büyüme (3.2) | **GEÇTİ** | 4/4 |
| TC-3 | Kendine/gövdeye çarpma (3.3) | **GEÇTİ** | 2/2 |
| TC-4 | Duvarlar ve oyun sonu (3.4) | **GEÇTİ** | 17/17 |
| TC-5 | Ters yön koruması (3.5) | **GEÇTİ** | 4/4 |
| TC-6 | Skor görüntüleme (3.6) | **GEÇTİ** | 3/3 |

**Toplam 39 kontrolün 39'u geçti, 0 kaldı, 0 çalıştırılamadı.** Makine okunur özet:
`evidence/snake-report.json`; senaryo bazlı çıktılar `evidence/results-tc0N.json`.

| # | Düzeltme | Doğrulayan kontrol |
|---|---|---|
| D1 | Oyun sonu kilidi: oyun bittikten sonra tuşlar yok sayılır, skor korunur | TC-04/4, TC-04/5 |
| D2 | Ters yön (180°) koruması (`ters_yon_mu`) | TC-05 4/4 |
| D3 | `lbl_Skor` etiketi + skor değişkeni + `skoru_guncelle()` | TC-06/1, TC-06/2 |
| D4 | Kendine çarpma mesajı "You Lost" (şartnamedeki metin) | TC-03/1 |
| D5 | Yalnız `w/a/s/d`; ok tuşları yön değiştirmez | TC-01/6 |
| D6 | Yeni gövde hücresi doğru indekse eklenir (`Controls.Add`) | TC-02/1–4 |
| D7 | Oyun sonu mesajında toplam skor; mesaj tekrarı engellendi | TC-06/3 |

TC-3 için şartnamenin istediği kosul artık sağlanıyor: 5 yemle 6 segmente büyütülen yılan 1 hücrelik
kapalı karede kendi gövdesine giriyor, "You Lost" çıkıyor ve oyun duruyor (ölüm anında baş duvardan
195 px uzakta → duvar çarpışması imkânsız). Testin nasıl kurulduğu `../tests/README.md` içinde.

> Aşağıdaki bölümlerdeki **KALDI** sonuçları düzeltme öncesi derlemeye aittir; güncel durum
> yukarıdaki tablodur. Bölümler, kusurların ilk koşuda nasıl tespit edildiğini belgelemek için
> olduğu gibi bırakılmıştır.

## İlk koşu özeti (düzeltme öncesi derleme)

| Test | Senaryo | Sonuç |
|------|---------|-------|
| TC-1 | Hareket ve yön kontrolü (a/d/w/s) | **GEÇTİ** |
| TC-2 | Yem yeme, yeniden doğma ve boy uzama | **GEÇTİ** |
| TC-3 | Çarpışma ve oyun sonu davranışı | **KALDI** |
| TC-4 | Ters yön engeli | **KALDI** |
| TC-5 | Skor gösterimi | **KALDI** |

**5 testin 3'ü kaldı.** Altta her testin alt kontrolleri ayrıntılıdır (toplam 39 kontrol: 27 geçti, 12 kaldı).

## TC-1 — Hareket ve yön kontrolü → GEÇTİ

| # | Beklenen | Gerçek | Sonuç |
|---|----------|--------|-------|
| 1.1 | Pencere başlığı "Snake Game" | Başlık "Snake Game" | GEÇTİ |
| 1.2 | Oyun alanı 644×482 istemci alanı | 644×482 | GEÇTİ |
| 1.3 | Yılan alanın ortasında başlar | Kafa (322, 243) | GEÇTİ |
| 1.4 | Yem oyun alanı içinde doğar | Yem alan içinde (12,16)–(632,470) | GEÇTİ |
| 1.5 | Tuşa basılana kadar hareket yok | 700 ms beklemede konum değişmedi | GEÇTİ |
| 1.6-1.9 | d/a/w/s doğru eksende hareket | 4 yönde de doğru (≥20 px ilgili eksende, diğer eksende ≤10 px) | GEÇTİ |
| 1.10 | Ok tuşları | Ok tuşu yönü değiştirmiyor (bkz. D5) | bilgi |

## TC-2 — Yem yeme ve büyüme → GEÇTİ

| # | Beklenen | Gerçek | Sonuç |
|---|----------|--------|-------|
| 2.1 | Yem yenen yerden kalkar | Eski konumda yem yok | GEÇTİ |
| 2.2 | Yeni yem alan içinde doğar | Alan içinde | GEÇTİ |
| 2.3 | Yılanın boyu 1 kare uzar | Segment sayısı 1 → 2 | GEÇTİ |
| 2.4 | Art arda yemede tekrar uzar | 2 → 3 → 4 segment (3 yem) | GEÇTİ |

## TC-3 — Çarpışma ve oyun sonu → KALDI

| # | Beklenen | Gerçek | Sonuç |
|---|----------|--------|-------|
| 3.1 | Kendine çarpınca oyun durur + "You Lost" | Oyun durdu, mesaj **"You Lost Lose"** | KALDI (D4) |
| 3.2 | Gövdenin yanından geçerken oyun bitmez | Bitmedi, komşu gövde hücresi gözlendi | GEÇTİ |
| 3.3 | Duvara çarpınca "You Lost" | 4/4 duvarda "You Lost" | GEÇTİ |
| 3.4 | Çarpışınca hareket durur | Mesaj açıkken konum sabit | GEÇTİ |
| 3.5 | Mesaj açıkken kendi kendine hareket etmez | Hareket yok | GEÇTİ |
| 3.6 | Mesaj kapatıldıktan sonra tuşa basınca **devam etmemeli** | 4/4 duvarda 10 px ilerledi ve yeniden "You Lost" verdi | KALDI (D1) |

## TC-4 — Ters yön engeli → KALDI

| # | Beklenen | Gerçek | Sonuç |
|---|----------|--------|-------|
| 4.1 | Sağa giderken "a" yönü değiştirmez | Yön değişti, oyun "You Lost Lose" ile bitti | KALDI |
| 4.2 | Sola giderken "d" yönü değiştirmez | Yön değişti ve/veya oyun bitti | KALDI |
| 4.3 | Yukarı giderken "s" yönü değiştirmez | Yön değişti ve/veya oyun bitti | KALDI |
| 4.4 | Aşağı giderken "w" yön değiştirmez | Yön değişti ve/veya oyun bitti | KALDI |

> 2+ segment büyümüş yılanda ters tuş, kafayı gövde hücresine soktuğu için oyunu bitiriyor.
> Yani ters yön sadece engellenmiyor, oyuncuyu doğrudan kaybettiriyor.

## TC-5 — Skor → KALDI

| # | Beklenen | Gerçek | Sonuç |
|---|----------|--------|-------|
| 5.1 | Başlangıçta skor 0 görünür | Formda hiç `Label`/`Static` yok (yalnız pencere başlığı) | KALDI |
| 5.2 | Yem yendikçe skor artar | Skor göstergesi olmadığı için artış gözlenemiyor | KALDI |
| 5.3 | Oyun sonunda toplam skor gösterilir | Mesaj kutusunda yalnız "You Lost", skor yok | KALDI |

## Bulunan kusurlar (kaynak kod satırı ile)

| # | Şartname | Kaynak | Kusur |
|---|----------|--------|-------|
| D1 | 3.4/4 | `Form1.vb:40` | `KeyPress` işleyicisinin ilk satırı `tm_SnakeMover.Start()`. Oyun sonu mesajı kapatıldıktan sonra herhangi bir tuşa basmak zamanlayıcıyı yeniden başlatıyor; yılan kaldığı yerden devam ediyor ve duvarda tekrar ölüyor. |
| D2 | 3.5 | `Form1.vb:41-54` | Ters yön koruması yok. `Case "a"` doğrudan `left_right_mover = -10` yapıyor; mevcut yön kontrol edilmiyor. 3+ segmentte kafa gövde hücresine girip oyunu bitiriyor. |
| D3 | 3.6 | `Form1.Designer.vb` | Skor alanı hiç tasarlanmamış (formda yalnız `Text` özelliği var). Skor değişkeni, etiket ve güncelleme kodu yok. |
| D4 | 3.3 | `Form1.vb:105` | Kendine çarpma mesajı `MsgBox("You Lost Lose")`; duvar mesajı `"You Lost"`. Şartname ikisinde de "You Lost" diyor. |
| D5 | 3.1 | `Form1.vb:39-54` | Yalnız `a/d/w/s` karakterleri işleniyor; ok tuşları yön değiştirmiyor. |
| D6 | 3.2 | `Form1.vb:36` | `lenght_Snake()` yeni segment yerine `snake(lenght_of_Snake - 1)` ekliyor; en yeni segment bir sonraki yeme kadar görünmüyor (görsel gecikme). |

## Çalıştırılamayan / sınırlı senaryo

- **TC-3/1'in şartnamedeki `d,s,a,w` karesi:** Şartname bu senaryo için 4-5 yem (5+ segment) istiyor.
  Yem konumu rastgele olduğu için otomasyon 4 yemi üst üste toplayamadı (6 oturum denendi, en iyi 4 segment).
  Bu yüzden **aynı çarpışma koşulu** (kafa gövde hücresine girer) 3 segmentte 180° dönüşle üretildi;
  çarpışma tespiti ve oyunun durması doğrulandı. Kare manevrasının kendisi çalıştırılamadı.

> **Düzeltme sonrası:** Bu sınır aşıldı. Test betiği yılanı 5 yemle 6 segmente büyütüp şartnamedeki
> 1 hücrelik `d→s→a→w` karesini tick'e senkron basıyor; TC-3/1 artık şartnamedeki yöntemle koşuyor ve
> geçiyor (TC-3 = 2/2 PASS). Ayrıntı: `../tests/README.md`.

## Kanıtlar

`docs/evidence/` altında (düzeltme sonrası koşu):

- `snake-report.json` — tüm kontrollerin makine okunur özeti, kusur ve düzeltme listesi
- `results-tc01…tc06.json` — test bazlı ham sonuçlar
- `tc01-start.png`, `tc01-after-keys.png`
- `tc02-after-eat-2.png`, `tc02-after-eat-3.png`
- `tc03-self-collision-dialog.png`, `tc03-pass-beside.png`
- `tc04-*-wall.png` (4 duvar)
- `tc05-soldan-saga.png`, `tc05-sagdan-sola.png`, `tc05-ustten-alta.png`, `tc05-alttan-uste.png`
- `tc06-initial.png` (Skor: 0), `tc06-after-eat.png` (Skor artmış), `tc06-gameover-dialog.png` (toplam skor)

## Nasıl çalıştırılır

```powershell
cd odevler\snake-game
powershell -NoProfile -ExecutionPolicy Bypass -File tests\check_snake_e2e.ps1          # tümü
powershell -NoProfile -ExecutionPolicy Bypass -File tests\check_snake_e2e.ps1 tc04     # tek test
```

Test bitince başlattığı oyun süreçlerini kapatır. Farklı bir exe denemek için:

```powershell
$env:SNAKE_EXE = 'C:\yol\Snake_Game.exe'
```

## Teknik notlar

- Oyun alanı, 10×10 boyutunda **çocuk pencerelerden** (PictureBox) oluşur. Bu yüzden kafa/yem konumu
  ekran görüntüsü ayrıştırmadan, `EnumChildWindows` + `GetWindowRect` ile doğrudan okunur.
- Girdi `KeyPress` + `e.KeyChar` ile işlendiğinden yalnız karakter tuşları çalışır; `keybd_event` ile
  a/d/w/s gönderilir.
- Oyun penceresi arka planda olduğunda tuşlar etkisiz kalıyordu; `AttachThreadInput` +
  `BringWindowToTop` + `SetForegroundWindow` + `SetFocus` ile ön plana alındı.
- Ekran görüntüsü `CopyFromScreen` ile boş geliyordu; `PrintWindow(hwnd, hdc, 3)` kullanıldı.

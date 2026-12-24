# Amiral Battı — Uçtan Uca (E2E) Testler

Bu klasör, `odevler/amiral-batti` uygulamasının **gerçek Tkinter arayüzü** üzerinden çalıştırılan uçtan uca testlerini içerir.
Oyun kodunda hiçbir değişiklik yapılmamıştır; testler yalnızca arayüzü sürer ve sonuçları JSON olarak yazar.

## Gereksinimler

- Windows + Python 3 (Tkinter standart kütüphane ile birlikte gelir)
- Ek paket gerekmez (`unittest` kullanılmaz, testler bağımsız betiklerdir)
- Repo kökündeki `.venv` kullanılabilir

## Çalıştırma

```powershell
cd odevler\amiral-batti
..\..\.venv\Scripts\python.exe tests\e2e_bilgisayara_karsi.py
..\..\.venv\Scripts\python.exe tests\e2e_network.py
```

Sonuçlar:

- `%TEMP%\e2e_bilgisayara_karsi.json` → 28 kontrol
- `%TEMP%\e2e_network.json` → 16 kontrol

Her iki betik de konsola `total` ve `passed` değerlerini yazar; 0'dan farklı çıkış kodu hata anlamına gelir.

## Test yaklaşımı

- `tkinter.Tk.mainloop` devre dışı bırakılır, `runpy.run_path("main.py")` ile gerçek uygulama başlatılır.
- Butonlar `widget.invoke()` ile gerçekten tıklanır; tahta hücreleri `grid_info()` ile (satır/kolon − 1) eşlenir.
- `tkinter.messagebox` fonksiyonları kayıt altına alınır, böylece pencere metinleri doğrulanabilir.
- `after` çağrıları hızlandırılır (uzun gecikmeler kısaltılır), olay döngüsü `root.update()` ile pompalanır.
- Bilgisayara karşı modda `random.choice` yönlendirilerek isabet/batırma ve oyun sonu yolları deterministik biçimde sınanır.
- Network modunda iki gerçek pencere açılır ve **5057** portu kullanılır; makinede çalışan diğer sunuculara dokunulmaz.

## Kapsam — Bilgisayara karşı (28/28 geçti)

| Alan | Doğrulananlar |
|---|---|
| Arayüz | Ana menü, "Bilgisayara Karşı Oyna", 10x10 tahta, A–J / 1–10 etiketleri, durum ve log satırları |
| Yerleşim | Manuel yerleşim, sınır dışı reddi, çakışma, gemi kaldırma, yatay/dikey, "Yerleşimi Temizle", "Otomatik Yerleşim", "Yeni Yerleşim", 5 gemi / 14 kare |
| Oyun akışı | "Oyunu Başlat" öncesi eksik filo uyarısı, ilk atış, isabet/ıska/batırma metinleri, bilgisayarın otomatik hamlesi |
| Tekrar atış | "Bu kareye daha önce saldırdın!" uyarısı, sıranın değişmemesi |
| Radar | 3 hak, 4x4 alan, kenarda alanın içeri kayması (J10 → G–J / 7–10), sonuç penceresi, sıranın oyuncuda kalması, 0 hakta butonun pasifleşmesi |
| Torpido | 2 hak, 3x3 = 9 kare, köşede 8 kare, tekrar alan reddi, sıranın karşıya geçmesi, 0 hakta pasifleşme |
| Oyun sonu | Oyuncu kazanır / bilgisayar kazanır mesajları, butonların kilitlenmesi, ana menüye dönüş |

## Kapsam — Network (16/16 geçti)

| Alan | Doğrulananlar |
|---|---|
| Oda | "Oyun Odası Kur", "Oyuncu bekleniyor...", boş IP için "Sunucu IP adresini gir." |
| Katılım | "Oyuna Katıl", iki tarafta 10x10 tahta, "SENİN TAHTAN" / "RAKİBİN TAHTASI", rakip tahtasının pasif başlaması |
| Hazır akışı | Tek taraflı hazırda "Rakibin hazır olması bekleniyor..." ve "Rakip hazır! ...", iki taraf hazır olunca sıranın sunucuya geçmesi |
| Sıra koruması | Sırası olmayan oyuncunun atışının işlenmemesi, ağa mesaj gitmemesi |
| Hamle yayılımı | Her iki yönde X/O işaretleri, kendi gemilerin "G" olarak görünmesi |
| Yetenekler | "Radar (3)" (sıra kalır), "Torpido (2)" (9 kare, sıra geçer) |
| Oyun sonu | "Oyun Bitti" penceresi, "Tebrikler! Bütün rakip gemilerini batırdın!" / "Rakibin bütün gemilerini batırdı.", loglarda "Oyun bitti: Kazandın!" / "Rakibin kazandı.", bitiş sonrası atışın işlenmemesi |
| Bağlantı kopması | İstemci kapanınca sunucuda "Diğer oyuncunun bağlantısı kesildi.", sunucu kapanınca istemcide "Sunucu bağlantısı kesildi." |

Otomatik oyun 173 turda tamamlandı; iki taraflı kopma senaryoları ayrı pencere çiftleriyle doğrulandı.

## İster eşleşmesi

| İster | Durum |
|---|---|
| Arayüz (1 puan) | Karşılandı — menü, iki tahta, koordinatlar, durum/log satırları |
| Bilgisayara karşı oynama (2 puan) | Karşılandı — rastgele yerleşim, otomatik karşı hamle, kazanma/kaybetme |
| Network ile insan ile oynama (1 puan) | Karşılandı — oda kurma/katılma, sıra koruması, kopma bildirimi |
| 3 × radar (4x4) | Karşılandı — sayaç 3 → 0, 0'da pasif |
| 2 × torpido (3x3) | Karşılandı — sayaç 2 → 0, 9 kare |
| 3 adet test case dokümanı | Karşılandı — `Ödev-1 Test Case Dokümanı` (1), `... 2 - Bilgisayara Karşı Oynama`, `... 3 - Network ile Oynama` |

## Bilinen belge-kod farkları

1. Ana menüdeki buton **"Network ile Oyna"**; ilk dokümanda "Ağ Üzerinden Oyna" yazıyor.
2. Torpido köşe atışında mesaj **"Torpido: 8 kareye atıldı, 2 isabet! 1 gemi battı!"** biçiminde; ilk dokümandaki kısa metin eksik bilgi içeriyor.
3. Normal atışta **"GEMİ BATTI! Çok iyi atış!"**, torpido özetinde **"1 gemi battı!"** kullanılıyor (aynı olay, farklı yazım).
4. Oyun bitmişken pencere kapatılırsa "bağlantısı kesildi" uyarısı gösterilmez (tasarım gereği); kopma testi oyun ortasında yapılmalıdır.

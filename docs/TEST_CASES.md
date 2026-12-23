# STD — Başlangıç Test Senaryoları

Durum: Taslak. Otomatik testler `tests/test_app.py` içindedir; manuel arayüz kabulü ayrıca yapılmalıdır.

| Kimlik | Girdi / işlem | Beklenen sonuç |
|---|---|---|
| TC01 | Geçerli JPEG, PNG ve GIF yükle | 200; doğru format ve boyutlar; JPEG önizleme |
| TC02 | Dosya seçmeden API isteği | 400; görsel seçme mesajı |
| TC03 | Metin dosyasını `.png` adıyla yükle | 400; dosya içeriği reddedilir |
| TC04 | 10 MB üzeri dosya | Dosya 400 veya toplam istek sınırında 413 ile reddedilir |
| TC05 | AI işareti içermeyen metadata | İşaret bulunamadı; gerçeklik kararı verilmez |
| TC06 | Software=ComfyUI içeren PNG | ComfyUI metadata işareti gösterilir |
| TC07 | Geçerli BMP | Desteklenmeyen format için 400 |
| TC08 | Başarılı analizden sonra başka dosya seç | Eski sonuçlar ve önizleme temizlenir |
| TC09 | 20 milyon piksel üstü görsel | Açıklayıcı 400 hatası |
| TC10 | Ağ bağlantısı kesikken analiz | Hata mesajı; buton tekrar kullanılabilir |

## Kişi tespiti entegrasyonu

Otomatik testler: `tests/test_person_detector.py`. Standart testlerde model çıktısı taklit edilir; model indirilmez.

| Kimlik | Girdi / işlem | Beklenen sonuç |
|---|---|---|
| TC11 | Tek / çoklu kişi kutuları | Kutu sayısıyla eşit kişi sayısı ve açılabilir JPEG |
| TC12 | Kişi bulunmayan görsel | Başarılı sonuç, sayı 0 |
| TC13 | Animasyonlu GIF | Yalnızca ilk kare işlenir |
| TC14 | Bozuk / eksik / desteklenmeyen dosya | Açıklayıcı dosya hatası |
| TC15 | EXIF yönü içeren telefon fotoğrafı | Yön düzeltildikten sonra tespit |
| TC16 | Model yükleme veya çıkarım hatası | Kişi modülü kullanılamıyor; sayı null; ORB/metadata devam eder |
| TC17 | Büyük ve döndürülmüş geçerli JPEG | Tespit girdisinin uzun kenarı en fazla 1200 piksel |

### 2 Aralık 2026 doğrulama sonucu

- `python -m unittest discover -s tests -v`: 32 test geçti, başarısız/atlanan test yok.
- Gerçek YOLOv8n ile `/api/analyze` üzerinden: Ultralytics [bus.jpg](https://raw.githubusercontent.com/ultralytics/assets/main/im/bus.jpg) örneğinde 3 kişi tespit edildi; aynı örneğin `(40,390,230,910)` kırpımında PNG ve GIF için 1 kişi; düz beyaz JPEG için 0 kişi döndü. Dördü de HTTP 200 ve `people.status=ok` üretti. Çok kişili örnekte kısmen görünen kişiler atlanabilir; bu sonuçlar doğruluk yüzdesi değildir.
- Dört istekte model önbelleği: 1 yükleme, 3 tekrar kullanım.
- JavaScript sözdizimi ve DOM taklidi ile sonuç gösterimi kontrolü geçti; görsel tarayıcı kabul testi ayrıca yapılabilir.
- Önceden var olan AI sahtecilik testlerinde scikit-learn eğitim/çalıştırma sürüm uyuşmazlığı uyarısı sürüyor; kişi tespiti testleri bu modelleri kullanmaz.

## US2 güncel kabul testi

`tests/test_copy_move_photos.py` ORB ile özgün meyve ve satranç örneklerinde `no_evidence`, kopyalı meyvede `suspected` ve iki bölge bekler. API testi yalnız ORB kopya analizi döndüğünü de denetler.

## Arşiv — ORB ve AKAZE fotoğraf doğrulaması — 6 Aralık 2026

`tests/test_copy_move_photos.py` içindeki dört test güncel ana dal ile
birleştirilmiş kod üzerinde geçti. API testi model analizlerini stub ile
devre dışı bıraktı; ORB, AKAZE ve analiz boyutu gerçek kodda çalıştı.

| Girdi | ORB | AKAZE |
|---|---|---|
| Orijinal meyve fotoğrafı | `no_evidence` | `no_evidence` |
| Kopyalanmış bölge | `suspected`, iki bölge | `suspected`, iki bölge |
| Doğal tekrar (satranç tahtası) | `no_evidence` | `no_evidence` |

Döndürülmüş kopya ve küçük/bulanık kopya için önceki PR gözlemleri
`tests/fixtures` ve ekran kanıtlarında bulunur; bu birleşik koşuda yeniden
ölçülmediler. Küçük/bulanık kopya her iki yöntemce kaçırılabilir.

Metadata için yapay etiketli PNG/JPEG/GIF testleri geçti. Gerçek ComfyUI
çıktısı ve aynı piksellerin metadata'sı silinmiş sürümü ayrıca denendi;
sonuçlar [metadata belgesinde](METADATA.md) kayıtlıdır. Etiket yokluğu
görselin gerçek olduğunu kanıtlamaz.

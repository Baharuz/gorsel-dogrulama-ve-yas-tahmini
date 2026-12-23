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

### Gerçek YOLO modeliyle kişi sayımı

Normal testlerde YOLO çıktısı taklit edilir. İsteğe bağlı `RealPersonModelTests`
gerçek modeli çalıştırır ve bilinen kişi sayısını karşılaştırır. İzinli bir
görsel ve elle doğrulanmış kişi sayısını kullanın; model ağırlığı veya güven
eşiği değişirse kutuları inceleyip beklenen sayıyı yeniden belirleyin.
Kutu sırası modelin güven puanına göre değil, soldan sağa belirlenir; numaralar
bu nedenle aynı görselde kararlıdır. Ultralytics'in kurulu örnek `bus.jpg`
dosyası mevcut YOLOv8m ve 0.25 eşiğinde 4 tespit döndürür.

## Yüz ve yaş tahmini (US6)

Otomatik testler: `tests/test_face_age.py`. Birim testlerinde yüz/yaş modeli
çıktıları taklit edilir; gerçek model testi yalnızca `AGE_TEST_IMAGE` verilirse
çalışır. Test görseli için kullanım izni olan, yüzü net bir örnek kullanın ve
kişisel görseli depoya eklemeyin.

| Kimlik | Girdi / işlem | Beklenen sonuç |
|---|---|---|
| TC18 | Yüz içermeyen görsel | `status=ok`, yüz sayısı 0; yaş modeli çağrılmaz |
| TC19 | Birden fazla yüz | Her tespit için ayrı yaş sonucu veya açıklayıcı kullanılamıyor durumu |
| TC20 | Yaş modeli çıkarım hatası | Yüz sonucu korunur; `age_status=unavailable` |
| TC21 | Gerçek yüz fotoğrafıyla gerçek model testi | En az bir yüz tespit edilir; yaş aralığı ve 0–1 arası skor döner |

Kişi ve yaş modellerini birlikte gerçek görselle sınamak için Windows
PowerShell'de (depo kökünde ve `.venv` kurulu iken):

```powershell
$sample = & .\.venv\Scripts\python.exe -c "from ultralytics.utils import ASSETS; print(ASSETS / 'bus.jpg')"
if (-not (Test-Path $sample)) { throw "Ultralytics bus.jpg bulunamadı: $sample" }
$env:PERSON_TEST_IMAGE = $sample
$env:PERSON_TEST_EXPECTED_COUNT = "4"
$env:AGE_TEST_IMAGE = $sample
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
```

Gerçek kişi testi kutu sayısının beklenen sayıyla aynı olduğunu; gerçek yaş
testi en az bir yüzün tespit edilip yaş aralığı almasını doğrular. Her iki
test de tek örnekli duman testidir, model doğruluğunu ölçmez. `PERSON_TEST_IMAGE`
ve `PERSON_TEST_EXPECTED_COUNT` verilmezse kişi testi; `AGE_TEST_IMAGE`
verilmezse TC21 atlanır. Kişisel görselleri depoya eklemeyin.

### 21 Aralık 2026 yaş testi doğrulaması

- Tam test paketi: 38 test geçti; `AGE_TEST_IMAGE` verilmediği için gerçek model
  testi atlandı.
- Yaş testleri, kurulu Ultralytics paketindeki `bus.jpg` gerçek fotoğrafıyla
  çalıştırıldı: 7 test geçti. Gerçek YuNet + FairFace akışı en az bir yüz tespit
  edip yaş aralığı ve geçerli skor üretti. Bu sonuç doğruluk/başarı oranı değildir.

### 2 Aralık 2026 doğrulama sonucu

- Önceki doğrulama: `python -m unittest discover -s tests -v` ile 32 test geçti.
- Gerçek YOLOv8n ile `/api/analyze` üzerinden: Ultralytics [bus.jpg](https://raw.githubusercontent.com/ultralytics/assets/main/im/bus.jpg) örneğinde 3 kişi tespit edildi; aynı örneğin `(40,390,230,910)` kırpımında PNG ve GIF için 1 kişi; düz beyaz JPEG için 0 kişi döndü. Dördü de HTTP 200 ve `people.status=ok` üretti. Çok kişili örnekte kısmen görünen kişiler atlanabilir; bu sonuçlar doğruluk yüzdesi değildir.
- Dört istekte model önbelleği: 1 yükleme, 3 tekrar kullanım.
- JavaScript sözdizimi ve DOM taklidi ile sonuç gösterimi kontrolü geçti; görsel tarayıcı kabul testi ayrıca yapılabilir.
- Önceden var olan AI sahtecilik testlerinde scikit-learn eğitim/çalıştırma sürüm uyuşmazlığı uyarısı sürüyor; kişi tespiti testleri bu modelleri kullanmaz.

### 23 Aralık 2026 gerçek model API denemesi

Ultralytics paketindeki `bus.jpg`, yerel `/api/analyze` test istemcisine
gönderildi. Güncel YOLOv8m ve 0.25 eşiğiyle `people.status=ok`, 4 kişi kutusu
ve JPEG görselleştirmesi döndü. YuNet 2 yüz buldu; FairFace ikisi için de
`30-39` yaş aralığı üretti ve iki yüz kişi kutularıyla eşleşti. Bu tek görsel
denemesi doğruluk oranı değildir; kişi sayısının beklenen değerini ve yaş
aralıklarının doğruluğunu farklı, etiketli örneklerle ayrıca değerlendirin.

Aynı örnekle isteğe bağlı gerçek YOLO ve yaş testleri etkinleştirilerek tüm
paket yeniden çalıştırıldı: **47 test geçti, başarısız veya atlanan test yok**.
Komut ve ortam değişkenleri yukarıdaki PowerShell bölümündedir.

Aynı örnek `/api/analyze` uç noktasına ayrıca gönderildi. HTTP 200 yanıtında
iki AI sahtecilik algoritması da `ok`, kişi sayımı 4 ve yüz analizi 2 sonucu
döndürdü. Bu tek görseldeki AI sınıflandırma çıktısı doğruluk ölçümü değildir.

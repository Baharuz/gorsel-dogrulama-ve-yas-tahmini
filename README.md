# Görsel Doğrulama ve Yaş Tahmini

Yazılım Sınama ve Kalitesi dersi Proje II kapsamında geliştirilen görsel analiz uygulaması. Arayüz adı: **Görsel İz**.

## İlk sürümde çalışan özellikler

- Türkçe ve mobil ekranlara uyumlu yükleme / sonuç arayüzü.
- JPEG, PNG ve GIF dosyalarının gerçek içeriklerinden doğrulanması.
- 10 MB dosya ve 20 milyon piksel sınırı; hatalı dosyalar için açıklayıcı hata mesajları.
- Format, çözünürlük, dosya boyutu ve kare sayısı.
- Metin metadata / EXIF ve GIF yorum incelemesi; bilinen AI araç adlarının kaynak alan ve kısa kanıt metniyle gösterimi.
- Sunucuda üretilen JPEG önizleme. GIF için yalnızca ilk kare gösterilir.

Dosyalar diske kaydedilmez. Metadata işaretleri birer ipucudur; yoklukları
gerçeklik kanıtı değildir. Bu sürüm C2PA imza doğrulaması yapmaz. ORB ile
kopyalanmış bölge şüphesi, iki AI sahtecilik modeli (2D-FFT/HGB ve Noise
Residual/RF), YOLOv8m kişi sayımı ve YuNet/FairFace yaş tahmini web analizine
entegredir. AI modelleri için gerekli eğitilmiş `models/*.joblib` dosyaları
bulunmadığında ilgili modüller kullanılamıyor olarak gösterilir. AKAZE henüz
uygulanmamıştır ve arayüzde planlandı olarak gösterilir. AI skorları kesin
gerçeklik kanıtı değildir.

## Kurulum

Python 3.11 veya üzeri önerilir. Komutları repo klasöründe çalıştırın:

```bash
python -m venv .venv
```

Windows PowerShell:

```powershell
.\.venv\Scripts\Activate.ps1
```

Linux / macOS:

```bash
source .venv/bin/activate
```

Ardından:

```bash
python -m pip install -r requirements.txt
python run.py
```

Tarayıcıda http://127.0.0.1:5000 adresini açın. Yerel geliştirme sunucusu kullanılır.

## Testler

```bash
python -m unittest discover -s tests -v
```

Testler dosya kabulünü, içerik doğrulamayı, metadata işaretlerini, sınır durumlarını, modül hata yalıtımını, JSON API yanıtlarını ve `tests/test_white_box.py` içindeki kod dallarını kontrol eder.

## Yapı

- `app/__init__.py`: uygulama ve HTTP uçları.
- `app/analysis.py`: görsel doğrulama ve metadata inceleme katmanı.
- `app/templates/`, `app/static/`: arayüz.
- `tests/`: otomatik testler.
- `docs/`: ister takibi ve başlangıç test senaryoları.

## API

- `GET /api/health`: sağlık kontrolü.
- `POST /api/analyze`: multipart form içindeki `image` dosyasını inceler.

İstekler yalnızca yerel uygulama sunucusuna gönderilir. Analiz sonucu görsel
bilgilerini, JPEG önizlemeyi ve metadata, AI sahtecilik, ORB, kişi tespiti ve
yüz/yaş tahmini modüllerinin sonuçlarını içerir. `modules` listesi her modülün
gerçek durumunu `ready`, `planned` veya `unavailable` olarak bildirir. Bir
modül hata verirse yalnızca ilgili modül hata durumuna geçer; diğer analiz
sonuçları korunur. API hataları JSON biçiminde döndürülür.

## Sonraki adımlar

Ders belgesine göre kapsam ve kabul ölçütleri [ister takip belgesinde](docs/REQUIREMENTS.md) tutulur. ORB başlangıç sürümü tamamlandı; gerçek örneklerle değerlendirme sıradadır. Yöntem ve sınırlar: [ORB açıklaması](docs/ORB.md). AI modelleri ve CIFAKE değerlendirmesi [US3 raporunda](docs/AI_FORENSICS.md) açıklanır.

Metadata kapsamı ve sınırları: [US4 açıklaması](docs/METADATA.md).

## Kişi tespiti (US5)

`person_detector.py` modülü web analizine bağlandı. Varsayılan YOLOv8m modeli yalnızca kişi sınıfını, 0.25 güven eşiğiyle tarar. Kişi kutuları soldan sağa numaralandırılır; sıra her görselde kararlıdır. Sonuçlarda kişi sayısı ve numaralı kutuların çizildiği JPEG gösterilir. Yüklenen görsel bellekte işlenir; EXIF yönü düzeltilir ve uzun kenarı en fazla 1200 piksele indirilir. GIF için ilk kare kullanılır. API `people` alanında durum, sayı, kutular, görselleştirme ve işlenen boyutları döndürür; kutu koordinatları bu boyutlara göredir. Yüz ve kişi sayıları farklı olabilir; yüz modeli yalnızca tespit edebildiği yüzleri sayar.

Kurulum: `python -m pip install -r requirements.txt`. Varsayılan `yolov8m.pt` bulunamazsa ilk kişi analizinde otomatik indirilir; bu aşamada internet gerekir. Sonraki isteklerde model bellekte tekrar kullanılır. Model indirilemiyor veya çalışmıyorsa diğer analizler devam eder; kişi sayısı sıfır yerine kullanılamıyor olarak raporlanır. Model ağırlıkları ve CLI sonuç görselleri git dışında tutulur. OpenCV için Ultralytics'in kullandığı `opencv-python` paketi seçildi; aynı ortamda headless sürümle birlikte kurmayın.

`python -m unittest discover -s tests -v` model indirmeden çalışır. Kişi
testleri model çağrı sözleşmesini, sıfır/tek/çoklu kutuyu, dosya hatalarını,
GIF ilk karesini, EXIF yönünü, API entegrasyonunu ve model hatasında diğer
sonuçların korunmasını kapsar. Gerçek model örnek denemeleri doğruluk ölçümü
veya kapsamlı bir veri seti değerlendirmesi değildir.

### Gerçek YOLO, yüz ve yaş modeli testi

Standart testler model çıktısını taklit eder; gerçek modellerle tekrar edilebilir
bir duman testi için kullanım izni olan ve kişi sayısı bilinen bir görsel seçin.
Görseli depoya eklemeniz gerekmez. Kurulu Ultralytics örnek görseli `bus.jpg`,
bu projedeki YOLOv8m ağırlıkları ve `0.25` güven eşiğiyle **4 kişi** döndürür.
Model veya eşik değiştirilirse kutuları ekranda inceleyip beklenen sayıyı tekrar
doğrulayın.

Windows PowerShell'de:

```powershell
$sample = & .\.venv\Scripts\python.exe -c "from ultralytics.utils import ASSETS; print(ASSETS / 'bus.jpg')"
if (-not (Test-Path $sample)) { throw "Ultralytics bus.jpg bulunamadı: $sample" }
$env:PERSON_TEST_IMAGE = $sample
$env:PERSON_TEST_EXPECTED_COUNT = "4"
$env:AGE_TEST_IMAGE = $sample
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
```

Bu komut mevcut `bus.jpg` için gerçek YOLO kişi sayımını beklenen sayıyla
karşılaştırır ve gerçek YuNet + FairFace testi en az bir yüz için yaş aralığı
ürettiğini doğrular. İsteğe bağlı bu değişkenler verilmezse ilgili gerçek
model testleri atlanır; `-v` çıktısında `skipped` görünmesi gerçek model
doğrulamasının yapılmadığı anlamına gelir. Model ağırlıkları bulunmuyorsa
`requirements.txt` kurulumundan sonra ilk YOLO çalıştırması için internet
gerekebilir. Yaş tahmini yaklaşık aralık üretir; bu duman testi tahmin
doğruluğunu ölçmez.

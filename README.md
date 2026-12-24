# Görsel Doğrulama ve Yaş Tahmini

Yazılım Sınama ve Kalitesi dersi Proje II kapsamında geliştirilen görsel analiz uygulaması. Arayüz adı: **Görsel İz**.

[Proje II şartnamesi ve kabul ölçütleri](docs/PROJE_II_SARTNAME.md) altı kullanıcı hikâyesini test kanıtlarıyla eşleştirir.

## Özellikler

- Türkçe ve mobil ekranlara uyumlu yükleme / sonuç arayüzü.
- JPEG, PNG ve GIF dosyalarının gerçek içeriklerinden doğrulanması.
- 10 MB dosya ve 20 milyon piksel sınırı; hatalı dosyalar için açıklayıcı hata mesajları.
- Format, çözünürlük, dosya boyutu ve kare sayısı.
- Metin metadata / EXIF ve GIF yorum incelemesi; bilinen AI araç adlarının kaynak alan ve kısa kanıt metniyle gösterimi.
- Sunucuda üretilen JPEG önizleme. GIF için yalnızca ilk kare gösterilir.
- ORB ile aynı görüntüde kopyalanmış olabilecek bölge çiftlerinin karşılaştırılması.

Uygulama yüklenen görselleri kalıcı olarak saklamaz. Metadata işaretlerinin bulunmaması görüntünün gerçekliğini kanıtlamaz. Bu sürüm C2PA imza doğrulaması yapmaz. Kişi sayımı için YOLOv8n, yüz tespiti için YuNet ve yaş aralığı tahmini için FairFace kullanılır.

AI görsel analizi için `models/detectra.onnx` kullanılır. Model, [TensorFold/detectra-v1](https://huggingface.co/TensorFold/detectra-v1) deposundaki MIT lisanslı Detectra v3 ONNX sürümüdür. Model kartındaki 440 piksel kısa kenar, 384 piksel merkez kırpma ve ImageNet normalizasyonu uygulanır. Hareketli GIF için tek kareden AI yüzdesi üretilmez; video analizi desteklenmez.

US3 karşılaştırmasında HistGradientBoosting frekans özelliklerini, Random Forest gürültü kalıntılarını değerlendirir. Bu iki model yalnızca 32 × 32 CIFAKE görüntüleriyle eğitildi. Daha büyük görüntülerdeki deneysel skorlar Detectra kararını değiştirmez. [Üç modelin API testi](tests/test_us3_models.py) yerel model dosyalarını kullanır.

[200 görsellik karşılaştırma ve yeniden çalıştırma adımları](docs/US3_KARSILASTIRMA.md) üç modelin aynı dosyalardaki hatalarını gösterir. Detectra kararı ham skorla verilir. Arayüz sunucunun etiketini kullanır ve yüzdeyi yalnızca gösterimde yuvarlar. Model dosyaları ilk kullanımda yüklenir. Aynı süreçteki istekler yüklenmiş modelleri paylaşır. Dosya değiştiğinde sonraki istek modeli yeniden yükler.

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

[Material Web 2.5.0](app/static/vendor/material-web/README.md) uygulamayla birlikte gelir. Inter ve Material Symbols yazı tipleri Google Fonts üzerinden yüklenir. Görsel analizi yerel Flask sunucusunda yapılır.

## Testler

```bash
python -m unittest discover -s tests -v
node --test tests/test_ui.js
```

İkinci komut için Node.js gerekir. Flask sözleşme testlerini tek başına çalıştırmak için `python -m unittest discover -s tests -p test_api_contract.py -v` komutunu kullanın.

### Görsel karşılaştırmayı tekrarlama

Windows ortamında Microsoft Edge, Node.js, npm ve kurulu Python sanal ortamı gerekir. Aşağıdaki komutlar test aracını geçici dizine kurar. Tarayıcı testi kendi yerel sunucusunu başlatır ve [uygulama kayıtlarını](docs/evidence/gorsel-iz/application/) yeniden oluşturur.

```powershell
$araclar = Join-Path $env:TEMP 'gorsel-iz-capture'
npm install --prefix $araclar --no-audit --no-fund playwright-core
$env:NODE_PATH = Join-Path $araclar 'node_modules'
node tests/capture_application.cjs
python tests/compare_screens.py
```

[Referans kayıtları](docs/evidence/gorsel-iz/reference/) depoda bulunur. Bunları yenilemek gerektiğinde `node tests/capture_reference.cjs "<prototip klasörü>"` komutunu çalıştırın. Karşılaştırma, masaüstünde 1440 × 1000 ve mobilde 390 × 844 boyutlarındaki başlangıç ekranlarında en az bir renk kanalı değişen pikselleri sayar.

## Yapı

- `app/__init__.py` ve `app/container.py` Flask uygulamasını ve servis bağımlılıklarını kurar.
- `app/presentation/` HTTP uçlarını, kaynak denetimini ve hata yanıtlarını yönetir.
- `app/business/` analizleri yürütür, yüzleri kişilerle eşleştirir ve sonuçları birleştirir.
- Veri katmanı `app/infrastructure/` altında görseli okur, önizlemeyi kodlar ve model kaynaklarına erişimi sağlar.
- `app/core/` ortak sözleşmeleri, hataları ve eşzamanlı çıkarım sınırını tanımlar.
- `app/analysis.py` mevcut Python çağrıları için `inspect_image` girişini korur.
- `app/templates/`, `app/static/css/` ve `app/static/js/` tarayıcı arayüzünü içerir.
- `tests/`: otomatik testler.
- `docs/`: ister takibi ve başlangıç test senaryoları.
- `odevler/`: ders kapsamındaki ek ödevler, testleri ve teslim kanıtları (`amiral-batti/`, `labirent-ve-fare/`, `snake-game/`, `testbird/`).

## API

- `GET /api/health`: sağlık kontrolü.
- `POST /api/analyze`: multipart form içindeki `image` dosyasını inceler.

Yerel API'yi örnek bir test görseliyle denemek için sunucuyu çalıştırdıktan sonra ikinci bir PowerShell penceresinde şu komutu çalıştırın.

```powershell
curl.exe -s -F "image=@tests/fixtures/fruits_copied.jpg" http://127.0.0.1:5000/api/analyze |
    ConvertFrom-Json | Select-Object image, analysis_size, copy_move
```

[Mimari ve API sözleşmesi](docs/MIMARI.md) yanıt alanlarını, koordinat dönüşümlerini ve kısmi hata davranışını açıklar.

## Teknik belgeler

[İster takibi](docs/REQUIREMENTS.md), [ORB yöntemi ve sınırları](docs/ORB.md) ve [CIFAKE değerlendirmesi](docs/AI_FORENSICS.md) ayrı belgelerde tutulur.

Metadata kapsamı ve sınırları: [US4 açıklaması](docs/METADATA.md).

## Ek ödevler (`odevler/`)

- **Labirent ve Fare (RL 2D Oyun):** Python/Pygame tabanlı manuel, DFS keşfi + çevrimdışı Q-Learning bilgisayar ve LAN çok oyunculu modlarıyla tam proje, 19 birim test, STD dokümanı, dokümantasyon ve deney kanıtları ([README](odevler/labirent-ve-fare/README.md), [STD dokümanı](odevler/labirent-ve-fare/LABIRENT_VE_FARE_STD.docx), [EK4 teslim raporu](odevler/labirent-ve-fare/TESLIM.md)).
- **Amiral Battı:** Tkinter tabanlı bilgisayara karşı ve ağ üzerinden oyun, test senaryosu dokümanları ve E2E testleri ([E2E testleri](odevler/amiral-batti/tests/README.md)).
- **Snake Game:** VB.NET WinForms oyunu, STD belgesi, E2E test betikleri ve 39/39 test raporu ([testler](odevler/snake-game/tests/README.md), [test raporu](odevler/snake-game/docs/TEST-RAPORU.md)).
- **TestBird:** Onay ekran görüntüsü ([testbird.png](odevler/testbird/testbird.png)).

## Kişi tespiti (US5)

YOLOv8n kişi kutularını, YuNet yüzleri bağımsız sayar. Kısmen görünen bir kişi için yüz bulunabilir ancak kişi kutusu bulunmayabilir. Yüz sayısı kişi sayısını değiştirmez. Eşleştirme için yüzün en az %60’ının kişi kutusu içinde kalması ve yüz merkezinin alt %20’lik bölümün dışında olması gerekir. Aynı kişiye en fazla bir yüz kesin olarak atanır. Yakın adaylar belirsiz kalır.

Kalabalık önizlemelerde kutuların koordinatları sabit kalır. Uzun etiketler gerektiğinde numaraya kısalır. Kişi ve yüz bilgileri sonuç sekmesinde incelenebilir.

Selen'in `person_detector.py` modülü web analizine bağlandı. YOLOv8n yalnızca kişi sınıfını, 0,3 güven eşiğiyle tarar. Sonuçlarda kişi sayısı ve numaralı kutuların çizildiği JPEG gösterilir. Yüklenen görsel bellekte işlenir; EXIF yönü düzeltilir ve uzun kenarı en fazla 1200 piksele indirilir. GIF için ilk kare kullanılır. API `people` alanında durum, sayı, kutular, görselleştirme ve işlenen boyutları döndürür; kutu koordinatları bu boyutlara göredir.

Kurulum: `python -m pip install -r requirements.txt`. İlk kişi analizinde `yolov8n.pt` otomatik indirilir; bu aşamada internet gerekir. Sonraki isteklerde model bellekte tekrar kullanılır. Model indirilemiyor veya çalışmıyorsa diğer analizler devam eder; kişi sayısı sıfır yerine kullanılamıyor olarak raporlanır. Model ağırlıkları ve CLI sonuç görselleri git dışında tutulur. OpenCV için Ultralytics'in kullandığı `opencv-python` paketi seçildi; aynı ortamda headless sürümle birlikte kurmayın.

`python -m unittest discover -s tests -v` model indirmeden çalışır. Kişi testleri model çağrı sözleşmesini, sıfır/tek/çoklu kutuyu, dosya hatalarını, GIF ilk karesini, EXIF yönünü, API entegrasyonunu ve model hatasında diğer sonuçların korunmasını kapsar. Gerçek model örnek denemeleri doğruluk ölçümü veya kapsamlı bir veri seti değerlendirmesi değildir.

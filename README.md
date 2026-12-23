# Görsel Doğrulama ve Yaş Tahmini

Yazılım Sınama ve Kalitesi dersi Proje II kapsamında geliştirilen görsel analiz uygulaması. Arayüz adı: **Görsel İz**.

## İlk sürümde çalışan özellikler

- Türkçe ve mobil ekranlara uyumlu yükleme / sonuç arayüzü.
- JPEG, PNG ve GIF dosyalarının gerçek içeriklerinden doğrulanması.
- 10 MB dosya ve 20 milyon piksel sınırı; hatalı dosyalar için açıklayıcı hata mesajları.
- Format, çözünürlük, dosya boyutu ve kare sayısı.
- Metin metadata / EXIF ve GIF yorum incelemesi; bilinen AI araç adlarının kaynak alan ve kısa kanıt metniyle gösterimi.
- Sunucuda üretilen JPEG önizleme. GIF için yalnızca ilk kare gösterilir.

Dosyalar diske kaydedilmez. Metadata işaretleri birer ipucudur; yoklukları gerçeklik kanıtı değildir. Bu sürüm C2PA imza doğrulaması yapmaz. ORB ile kopyalanmış bölge şüphesi analizi ve eşleşme görselleştirmesi hazır. AI görsel analizi, YOLOv8n kişi sayımı ve YuNet/FairFace yaş tahmini web analizine entegredir. AI skorları kesin gerçeklik kanıtı değildir.

AI görsel analizi için `models/detectra.onnx` kullanılır. Model, [TensorFold/detectra-v1](https://huggingface.co/TensorFold/detectra-v1) deposundaki MIT lisanslı Detectra v3 ONNX sürümüdür. Model kartındaki 440 piksel kısa kenar, 384 piksel merkez kırpma ve ImageNet normalizasyonu uygulanır. Hareketli GIF için tek kareden AI yüzdesi üretilmez; video analizi desteklenmez.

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

Testler dosya kabulünü, içerik doğrulamayı, metadata işaretlerini ve sınır durumlarını kontrol eder.

## Yapı

- `app/__init__.py`: uygulama ve HTTP uçları.
- `app/analysis.py`: görsel doğrulama ve metadata inceleme katmanı.
- `app/templates/`, `app/static/`: arayüz.
- `tests/`: otomatik testler.
- `docs/`: ister takibi ve başlangıç test senaryoları.

## API

- `GET /api/health`: sağlık kontrolü.
- `POST /api/analyze`: multipart form içindeki `image` dosyasını inceler.

İstekler yalnızca yerel uygulama sunucusuna gönderilir. Analiz sonucu görsel bilgilerini, JPEG önizlemeyi, metadata, ai_forensics, people, faces bulgularını ve modüllerin durumunu içerir.

## Sonraki adımlar

Ders belgesine göre kapsam ve kabul ölçütleri [ister takip belgesinde](docs/REQUIREMENTS.md) tutulur. ORB başlangıç sürümü tamamlandı; gerçek örneklerle değerlendirme sıradadır. Yöntem ve sınırlar: [ORB açıklaması](docs/ORB.md). AI modelleri ve CIFAKE değerlendirmesi [US3 raporunda](docs/AI_FORENSICS.md) açıklanır.

Metadata kapsamı ve sınırları: [US4 açıklaması](docs/METADATA.md).

## Kişi tespiti (US5)

Selen'in `person_detector.py` modülü web analizine bağlandı. YOLOv8n yalnızca kişi sınıfını, 0.4 güven eşiğiyle tarar. Sonuçlarda kişi sayısı ve numaralı kutuların çizildiği JPEG gösterilir. Yüklenen görsel bellekte işlenir; EXIF yönü düzeltilir ve uzun kenarı en fazla 1200 piksele indirilir. GIF için ilk kare kullanılır. API `people` alanında durum, sayı, kutular, görselleştirme ve işlenen boyutları döndürür; kutu koordinatları bu boyutlara göredir.

Kurulum: `python -m pip install -r requirements.txt`. İlk kişi analizinde `yolov8n.pt` otomatik indirilir; bu aşamada internet gerekir. Sonraki isteklerde model bellekte tekrar kullanılır. Model indirilemiyor veya çalışmıyorsa diğer analizler devam eder; kişi sayısı sıfır yerine kullanılamıyor olarak raporlanır. Model ağırlıkları ve CLI sonuç görselleri git dışında tutulur. OpenCV için Ultralytics'in kullandığı `opencv-python` paketi seçildi; aynı ortamda headless sürümle birlikte kurmayın.

`python -m unittest discover -s tests -v` model indirmeden çalışır. Kişi testleri model çağrı sözleşmesini, sıfır/tek/çoklu kutuyu, dosya hatalarını, GIF ilk karesini, EXIF yönünü, API entegrasyonunu ve model hatasında diğer sonuçların korunmasını kapsar. Gerçek model örnek denemeleri doğruluk ölçümü veya kapsamlı bir veri seti değerlendirmesi değildir.

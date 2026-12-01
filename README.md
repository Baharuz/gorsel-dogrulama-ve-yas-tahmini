# Görsel Doğrulama ve Yaş Tahmini

Yazılım Sınama ve Kalitesi dersi Proje II kapsamında geliştirilen görsel analiz uygulaması. Arayüz adı: **Görsel İz**.

## İlk sürümde çalışan özellikler

- Türkçe ve mobil ekranlara uyumlu yükleme / sonuç arayüzü.
- JPEG, PNG ve GIF dosyalarının gerçek içeriklerinden doğrulanması.
- 10 MB dosya ve 20 milyon piksel sınırı; hatalı dosyalar için açıklayıcı hata mesajları.
- Format, çözünürlük, dosya boyutu ve kare sayısı.
- Metin metadata / EXIF ve GIF yorum incelemesi; bilinen AI araç adlarının kaynak alan ve kısa kanıt metniyle gösterimi.
- Sunucuda üretilen JPEG önizleme. GIF için yalnızca ilk kare gösterilir.
- ORB ve AKAZE eşleşmeleriyle aynı görsel içinde kopyalanmış bölge şüphesi ve işaretli bölgeler.

Yüklenen dosyalar diske kaydedilmez. Metadata işaretleri ile ORB ve AKAZE eşleşmeleri birer ipucudur; yoklukları gerçeklik kanıtı değildir. Bu sürüm C2PA imza doğrulaması yapmaz. AI sahtecilik modelleri, kişi sayımı ve yaş tahmini henüz uygulanmadı; arayüzde planlandı olarak gösterilir.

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

Testler dosya kabulünü, içerik doğrulamayı, metadata işaretlerini, sınır durumlarını ve üç gerçek fotoğraf senaryosunu kontrol eder. Sonuç ve ekran kanıtları [STD test belgesinde](docs/TEST_CASES.md) bulunur.

## Yapı

- `app/__init__.py`: uygulama ve HTTP uçları.
- `app/analysis.py`, `app/copy_move.py`: görsel doğrulama, metadata ve ORB ve AKAZE inceleme katmanı.
- `app/templates/`, `app/static/`: arayüz.
- `tests/`: otomatik testler.
- `docs/`: ister takibi ve başlangıç test senaryoları.

## API

- `GET /api/health`: sağlık kontrolü.
- `POST /api/analyze`: multipart form içindeki `image` dosyasını inceler.

İstekler yalnızca yerel uygulama sunucusuna gönderilir. Analiz sonucu görsel bilgilerini, JPEG önizlemeyi, metadata bulgularını ve planlanan modüllerin durumunu içerir.

## Sonraki adımlar

Ders belgesine göre kapsam ve kabul ölçütleri [ister takip belgesinde](docs/REQUIREMENTS.md) tutulur. Kullanılacak AI modelleri ve veri setleri henüz seçilmedi.

Metadata kapsamı ve sınırları: [US4 açıklaması](docs/METADATA.md).

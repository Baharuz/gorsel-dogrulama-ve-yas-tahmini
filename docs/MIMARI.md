# Görsel İz mimarisi ve API sözleşmesi

## Sorumluluklar

| Katman | Görev |
| --- | --- |
| Presentation | Flask istek sınırını ve kaynak denetimini uygular. Tarayıcı dosyayı gönderir, işlem durumunu ve sonuçları gösterir. |
| Business | Görseli doğrular, analizleri yürütür, yüzleri kişilerle eşleştirir ve modül durumlarını derler. |
| Data | Model dosyalarına erişimi ve yeniden kullanılabilen çıkarım oturumlarını yönetir. Kullanıcı görsellerini arşivlemez. |
| Core | Ortak sınırları, hata türlerini ve katmanlar arası sözleşmeleri tanımlar. |

## Yük altında çalışma

`INFERENCE_SLOTS` varsayılan olarak 2 eşzamanlı analize izin verir. `AnalysisService` görseli açmadan önce izin alır. EXIF yönünü düzeltme, önizleme, ORB, AKAZE, model çıkarımı ve sonuç hazırlama bu sınırın içindedir. İstisna oluştuğunda da izin geri verilir. Sınır istek gövdesini okuma aşamasını kapsamaz ve ayrı sunucu süreçleri arasında paylaşılmaz. Bu nedenle toplam bellek tüketimi için mutlak bir üst sınır sağlamaz.

## Tarayıcı akışı

`core.js` olayları, uygulama durumunu ve temayı yönetir. `services.js` dosyayı doğrular ve Flask yanıtını arayüzün kullandığı biçime dönüştürür. `main.js` kullanıcı eylemlerini bu servislere bağlar. `ui.js` sekmeleri, analiz tablolarını ve görsel üzerindeki kutuları günceller.

## İstek ve yanıt

`GET /api/health` yanıtındaki `ai_engine` model dosyasının bulunmasına göre seçilir. Çıkarımın başarılı olduğu ancak gerçek bir analizle sınanabilir.

`POST /api/analyze` tek bir `multipart/form-data` isteğinde `image` alanını alır. İstemci form sınırını tarayıcının belirlemesine izin verir. Sunucu JPEG, PNG ve GIF içeriklerini doğrular. Dosya sınırı 10 MiB, form dahil istek sınırı 11 MiB, görüntü sınırı 20 milyon pikseldir.

| Alan | İstemcinin kullanımı |
| --- | --- |
| `image`, `preview`, `note` | Özgün dosya bilgileri, yönü düzeltilmiş JPEG veri adresi ve varsa GIF açıklaması |
| `metadata`, `ai_metadata` | Kaynak alanlar ve üretim aracı izleri. İçeriği düz metin olarak gösterin. |
| `forgery`, `copy_move`, `akaze` | Özellik eşleşmeleri ve olası kopyalama bulguları |
| `people`, `faces` | Kişi kutuları, yüz kutuları, kişi eşleşmeleri ve tahmini yaş aralıkları |
| `ai_forensics`, `ai_forgery` | Aynı model sonucunun güncel ve geriye uyumlu adları. Tek bulgu olarak gösterin. |
| `modules` | Her analizin durumu ve açıklaması |

Detectra kuruluysa ana tahmin `ai_forensics.result` içinde yer alır. `ai_forensics.comparison` kendi durumunu ve kanıtlarını içerir. Bu bölümde `result.algorithm_1` frekans analizini (HistGradientBoosting), `result.algorithm_2` gürültü kalıntısı analizini (Random Forest) taşır. İki yöntemin skorları Detectra kararına eklenmez. `validated_input: false` durumunda bunlar yalnızca deneysel değerlerdir. Detectra yoksa önceki iki modelli yanıt biçimi korunur.

Model skoru tek başına görselin gerçeklik olasılığını vermez. Bir modül çalışamadığında diğer sonuçları koruyun ve kullanılamayan modülü belirtin. Eksik bulguyu sıfır risk veya sıfır kişi olarak sunmayın.

## Koordinatlar

Özgün dosyanın genişlik ve yüksekliği EXIF yönü uygulandıktan sonra yer değiştirebilir. Çizimde `image` boyutlarını kullanmayın.

- `faces.faces[].bbox` sol üst köşe ile genişlik ve yükseklik içerir. `people.boxes[]` karşılıklı iki köşe içerir. Her ikisi de yönü düzeltilmiş önizleme uzayındadır.
- `copy_move.regions[]` ve `akaze.regions[]` için iki köşeyi üst düzey `analysis_size.width` ve `analysis_size.height` üzerinden ölçekleyin.
- Görsel 600 × 1200 pikselden 300 × 600 piksele küçültülürse her koordinatı ikiye bölün. Görsel kutuya ortalandığında boş kenar paylarını da çizim başlangıcına ekleyin.

## Hata sözleşmesi

İstek düzeyindeki hatalar JSON içinde tek bir `error` metni taşır. Geçersiz içerik 400, başka kaynaktan gelen istek 403, istek boyutu aşımı 413 döndürür. Beklenmeyen sunucu hatasında 500 yanıtı iç dosya yollarını veya istisna ayrıntılarını açıklamamalıdır.

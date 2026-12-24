# AI metadata incelemesi — US4

JPEG EXIF ve IPTC alanları, JPEG ve PNG içindeki XMP, PNG metin alanları ve GIF yorumları incelenir. Unicode UserComment ve Türkçe XP alanları desteklenir. Bilinen araç adları büyük/küçük harf duyarsız ve sözcük sınırlarıyla aranır. Ekranda alan adı, bulunan araç adı, kısa kanıt metni ve incelenen alan sayısı gösterilir.

Desteklenen işaretler: Stable Diffusion, Midjourney, DALL-E / DALL·E, ComfyUI, Automatic1111. Bu liste bütün üretim araçlarını kapsamaz. Ekranda değerler 2000 karaktere kısaltılır, eşleşme taraması kısaltmadan önce yapılır.

Bir araç adı değiştirilebilir veya bir açıklamada geçebilir. Tek başına görselin nasıl üretildiğini kanıtlamaz. Etiketleri silinmiş görsellerde işaret bulunamayabilir. C2PA imzası doğrulanmaz. ICC renk profili ve ham EXIF bloğu metin olarak aranmaz. Piksel analizi ayrı yürütülür.

## Sonuçları yorumlama

| Alan | Anlamı |
| --- | --- |
| `inspected_fields` | Teknik alanlar dahil incelenen alan sayısı |
| `descriptive_fields` | JFIF gibi teknik başlıklar hariç içerik alanlarının sayısı |
| `matches` | Eşleşen farklı üretim işaretleri |
| `evidence` | Eşleşmenin kaynağı ve kısa metin örneği |
| `partial` | Bazı alanlar okunamadığında kalan bulguların eksik olabileceğini belirtir |

Bir JPEG yalnızca JFIF başlıkları taşıyabilir. Böyle bir dosyada incelenen alan sayısı sıfırdan büyük olsa da açıklayıcı alan sayısı sıfırdır. Öte yandan kamera modeli veya çekim tarihi bulunan bir dosyada açıklayıcı alanlar okunabilir ve hiçbir AI işareti bulunmayabilir. Sıradan bir düzenleme programının `Software` alanında yer alması özet göstergesini artırmaz.

## Doğrulama

README’deki Edge test ortamında `node tests/check_us4.cjs --api-only` beş örneği yerel API üzerinden sınar. `node tests/check_us4.cjs` aynı örnekleri masaüstü ve mobilde açar. Bu testte metadata okuyucusu gerçek dosya baytlarını işler. Diğer modellerin yerini test yanıtları alır. Ek bir yerleşim testi, 7 kişi ve 9 yüzü temsil eden sentetik kutularda etiketlerin taşmadığını ve kişi katmanı açılıp kapatıldığında çakışmadığını kontrol eder.

`python -m unittest discover -s tests -v`

[US4 regresyonları](../tests/test_us4_metadata.py) bellekte üretilen dosyalarda Unicode yorumları, Türkçe Windows XP alanlarını, XMP kaynak türlerini ve bozuk bir alanın diğer bulgulara etkisini sınar.

Metadata testleri: büyük/küçük harf eşleşmesi, kaynak alanın gösterimi, uzun metadata, sözcük sınırı, etiket silinmesi, JPEG EXIF Software ve GIF ikili yorum alanı. Yapay etiketli test dosyaları yalnızca okuyucuyu sınar; AI tespit doğruluğu ölçümü değildir.

### Gerçek ComfyUI çıktısı — 6 Aralık 2026

Kaynak: [ComfyUI ilk üretim öğreticisi](https://github.com/Comfy-Org/docs/blob/main/get_started/first_generation.mdx), [orijinal PNG](https://raw.githubusercontent.com/Comfy-Org/example_workflows/refs/heads/main/text-to-image-workflow.png). Öğretici bu dosyanın Stable Diffusion 1.5 ile ComfyUI'de üretildiğini ve PNG içinde iş akışını sakladığını açıklar. Kaynak dosyanın SHA-256 değeri `d154255b8120e645b2660b793218cde3e438f301c1669069e8f51e77aa4880fc`.

Pillow ile kaynak dosya RGB olarak yeniden PNG'ye kaydedildi; `ImageChops.difference` ile piksellerin aynı kaldığı doğrulandı. Yeni dosyanın SHA-256 değeri `ba84700850a6a2385a3f9d9d3e83236d9040cac0bf54f292947d692d56dd71fe`.

| Dosya | Okunan alanlar | İşaret | Sonuç |
|---|---:|---|---|
| Orijinal ComfyUI PNG, 512 × 512 | 2 (`prompt`, `workflow`) | `comfyui` | `indicator_found` |
| Aynı piksel içerikli, metadata'sı silinmiş PNG | 0 | Yok | `no_indicator_found` |

Bu iki dosya yalnızca metadata davranışını doğrular; tek örnekten algılama doğruluğu çıkarılamaz. `no_indicator_found` sonucu gerçek fotoğraf kararı değildir. İş akışı içindeki başka üretici adları için test ve C2PA doğrulaması kapsam dışında kalır.

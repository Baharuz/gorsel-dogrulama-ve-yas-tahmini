# AI metadata incelemesi — US4

Metin PNG alanları, JPEG EXIF alanları (Software ve UserComment gibi) ve GIF yorumları incelenir. Bilinen araç adları büyük/küçük harf duyarsız ve sözcük sınırlarıyla aranır. Ekranda alan adı, bulunan araç adı, kısa kanıt metni ve incelenen alan sayısı gösterilir.

Desteklenen işaretler: Stable Diffusion, Midjourney, DALL-E / DALL·E, ComfyUI, Automatic1111. Bu liste bütün üretim araçlarını kapsamaz. Ekranda değerler 2000 karaktere kısaltılır, eşleşme taraması kısaltmadan önce yapılır.

Bu bir metadata ipucu taramasıdır. Araç adı değiştirilebilir veya bir açıklamada geçebilir; AI üretimini kanıtlamaz. Etiketleri silinmiş görsellerde işaret bulunamayabilir. C2PA imzası doğrulanmaz; ICC renk profili ve ham EXIF bloğu metin olarak aranmaz. Görselin piksel içeriğinden sahtecilik tespiti ayrı modüllerde geliştirilecektir.

## Doğrulama

`python -m unittest discover -s tests -v`

Metadata testleri: büyük/küçük harf eşleşmesi, kaynak alanın gösterimi, uzun metadata, sözcük sınırı, etiket silinmesi, JPEG EXIF Software ve GIF ikili yorum alanı. Yapay etiketli test dosyaları yalnızca okuyucuyu sınar; AI tespit doğruluğu ölçümü değildir.

### Gerçek ComfyUI çıktısı — 6 Aralık 2026

Kaynak: [ComfyUI ilk üretim öğreticisi](https://github.com/Comfy-Org/docs/blob/main/get_started/first_generation.mdx), [orijinal PNG](https://raw.githubusercontent.com/Comfy-Org/example_workflows/refs/heads/main/text-to-image-workflow.png). Öğretici bu dosyanın Stable Diffusion 1.5 ile ComfyUI'de üretildiğini ve PNG içinde iş akışını sakladığını açıklar. Kaynak dosyanın SHA-256 değeri `d154255b8120e645b2660b793218cde3e438f301c1669069e8f51e77aa4880fc`.

Pillow ile kaynak dosya RGB olarak yeniden PNG'ye kaydedildi; `ImageChops.difference` ile piksellerin aynı kaldığı doğrulandı. Yeni dosyanın SHA-256 değeri `ba84700850a6a2385a3f9d9d3e83236d9040cac0bf54f292947d692d56dd71fe`.

| Dosya | Okunan alanlar | İşaret | Sonuç |
|---|---:|---|---|
| Orijinal ComfyUI PNG, 512 × 512 | 2 (`prompt`, `workflow`) | `comfyui` | `indicator_found` |
| Aynı piksel içerikli, metadata'sı silinmiş PNG | 0 | Yok | `no_indicator_found` |

Bu iki dosya yalnızca metadata davranışını doğrular; tek örnekten algılama doğruluğu çıkarılamaz. `no_indicator_found` sonucu gerçek fotoğraf kararı değildir. İş akışı içindeki başka üretici adları için test ve C2PA doğrulaması kapsam dışında kalır.

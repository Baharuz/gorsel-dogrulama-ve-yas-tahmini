# AI metadata incelemesi — US4

Metin PNG alanları, JPEG EXIF alanları (Software ve UserComment gibi) ve GIF yorumları incelenir. Bilinen araç adları büyük/küçük harf duyarsız ve sözcük sınırlarıyla aranır. Ekranda alan adı, bulunan araç adı, kısa kanıt metni ve incelenen alan sayısı gösterilir.

Desteklenen işaretler: Stable Diffusion, Midjourney, DALL-E / DALL·E, ComfyUI, Automatic1111. Bu liste bütün üretim araçlarını kapsamaz. Ekranda değerler 2000 karaktere kısaltılır, eşleşme taraması kısaltmadan önce yapılır.

Bu bir metadata ipucu taramasıdır. Araç adı değiştirilebilir veya bir açıklamada geçebilir; AI üretimini kanıtlamaz. Etiketleri silinmiş görsellerde işaret bulunamayabilir. C2PA imzası doğrulanmaz; ICC renk profili ve ham EXIF bloğu metin olarak aranmaz. Görselin piksel içeriğinden sahtecilik tespiti ayrı modüllerde geliştirilecektir.

## Doğrulama

`python -m unittest discover -s tests -v`

Metadata testleri: büyük/küçük harf eşleşmesi, kaynak alanın gösterimi, uzun metadata, sözcük sınırı, etiket silinmesi, JPEG EXIF Software ve GIF ikili yorum alanı. Yapay etiketli test dosyaları yalnızca okuyucuyu sınar; AI tespit doğruluğu ölçümü değildir.

# STD — Görsel doğrulama test senaryoları

Durum: Fotoğraf senaryoları 1 Aralık 2026 tarihinde yerel uygulamada ve Edge arayüzünde ORB ve AKAZE ile çalıştırıldı. Otomatik testler `tests/test_app.py` ve `tests/test_copy_move_photos.py` içindedir.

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

## Gerçek fotoğraf denemeleri

Kaynak fotoğraflar OpenCV örnek veri deposundan alınmıştır: [fruits.jpg](https://github.com/opencv/opencv/blob/master/samples/data/fruits.jpg) ve [left01.jpg](https://github.com/opencv/opencv/blob/master/samples/data/left01.jpg). Kopyalanmış sürüm, `fruits.jpg` içindeki `(0, 275, 125, 400)` piksel bölgesinin `(355, 0)` konumuna yapıştırılmasıyla hazırlandı. Kaynak ve hedef fotoğrafın kendi içindedir. `left01.jpg` fotoğrafındaki satranç tahtası doğal tekrar örneğidir.

| Kimlik | Girdi | Beklenen | ORB | AKAZE | Sonuç |
|---|---|---|---|---|---|
| TC11 | [Orijinal meyve fotoğrafı](../tests/fixtures/fruits_original.jpg) | Kopya şüphesi yok | `no_evidence`; 11 aday | `no_evidence`; 0 aday | Geçti |
| TC12 | [Bölgesi kopyalanmış fotoğraf](../tests/fixtures/fruits_copied.jpg) | İki bölge işaretlenir | `suspected`; 248 tutarlı eşleşme | `suspected`; 38 tutarlı eşleşme | Geçti |
| TC13 | [Doğal tekrar fotoğrafı](../tests/fixtures/chessboard_natural.jpg) | Kopya şüphesi yok | `no_evidence`; yoğunlaşma %5,6 | `no_evidence`; yoğunlaşma %11,2 | Geçti |
| TC14 | [Döndürülmüş kopya](../tests/fixtures/fruits_rotated_copy.jpg) | İki bölge işaretlenir | `suspected`; 136 tutarlı eşleşme | `suspected`; 20 tutarlı eşleşme | Geçti |
| TC15 | [Küçük ve bulanık kopya](../tests/fixtures/fruits_small_blurred_copy.jpg) | Kopya şüphesi | `no_evidence`; 6 aday | `no_evidence`; 0 aday | **Kaçırıldı** |

### İşaretli ekran görüntüleri

Görüntüler yerel Flask uygulamasına gerçek dosyalar yüklenerek Edge üzerinden alındı. Kırmızı kutular ORB, mavi kutular AKAZE bölgelerini gösterir.

![Orijinal fotoğraf sonuç ekranı](evidence/fruits_original_screen.jpg)

![Kopyalanmış bölge sonuç ekranı ve kırmızı kutular](evidence/fruits_copied_screen.jpg)

![Doğal tekrar sonuç ekranı](evidence/chessboard_natural_screen.jpg)

![Döndürülmüş kopya sonuç ekranı](evidence/fruits_rotated_copy_screen.jpg)

![Küçük ve bulanık kopyanın kaçırıldığı sonuç ekranı](evidence/fruits_small_blurred_copy_screen.jpg)

## Hatalı sonuç değerlendirmesi

İlk eşik yalnızca aynı kaydırmaya uyan en az 10 eşleşmeye bakıyordu. Satranç tahtası 92 eşleşmeyle yanlış alarm verdi. Bu 92 eşleşme 1648 adayın yalnızca %5,6'sıydı. Aynı kaydırmadaki eşleşmelerin tüm adaylara oranı için %35 eşiği eklendi; doğal tekrar artık şüpheli sayılmıyor. Kopyalanmış meyve bölgesinde oran %96,5 olduğundan tespit korunuyor.

AKAZE de ilk üç örnekte beklenen sonucu verdi. Döndürülmüş kopyayı iki yöntem buldu. Yaklaşık 125 × 125 piksellik bölge 70 × 70 piksele küçültülüp Gaussian bulanıklığı uygulandığında iki yöntem de kopyayı kaçırdı. Bölge yeterli sayıda güvenilir özellik üretmediği için bu örneği eşik değişikliği tek başına çözmüyor. `no_evidence` sonucu özgünlük kanıtı değildir; iki yöntem de yalnızca şüphe üretir. Bu beş fotoğraf geniş bir doğruluk oranı tahmini için yeterli değildir.

Yeniden üretim: `python -m unittest discover -s tests -v`, `python tests/create_photo_evidence.py`; arayüz ekran görüntüleri için Selenium ve Microsoft Edge kurulu ortamda `python tests/capture_ui_evidence.py`.

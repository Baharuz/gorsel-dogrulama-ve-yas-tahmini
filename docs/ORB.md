# US2 — ORB ile kopyalanmış bölge şüphesi

Bu modül metadata kullanmadan görüntü piksellerini inceler. ORB özellikleri,
Hamming uzaklığı ve 0.75 oran testiyle aynı görselde eşleştirilir. Noktanın
kendisi ve yakın komşuları elenir. Benzer yer değiştirmeye sahip en az sekiz
çift, altı piksel tolerans ve iki eksende en az 15 piksel yayılım ile süzülür.
Bunlar başlangıç eşikleridir; veri setinde kalibre edilmiş başarı iddiası yoktur.

İşlem en uzun kenarı 1200 piksel olan, EXIF yönü düzeltilmiş RGB görüntüde,
en fazla 2500 özellik ile yapılır. GIF için sadece ilk kare kullanılır.
API `forgery` alanında yöntem, durum, özellik/eşleşme sayıları, en fazla beş
bölge çifti ve işaretlenmiş JPEG döndürür. Kutu koordinatları `analysis_size`
koordinat sistemindedir ve yalnızca eşleşen noktaların sınırını gösterir;
tam manipülasyon maskesi veya kopyalamanın yönü değildir.

- `suspicious`: tutarlı eşleşme grubu bulundu.
- `no_copy_evidence`: yeterli özellik var, tutarlı grup bulunamadı.
- `insufficient_features`: anlamlı değerlendirme için özellik yetersiz.

Tekrarlayan doğal desenler yanlış pozitif üretebilir. Başka görselden ekleme,
AI üretimi, güçlü döndürme/ölçekleme, küçük veya dokusuz kopyalar bu taramanın
kapsamında güvenilir biçimde tespit edilmez. Hiçbir durum gerçeklik kanıtı değildir.

## Doğrulama

`python -m unittest discover -s tests -v`

Sabit tohumlu sentetik dokunun orijinali, metadata olmadan kopyalanmış hali,
dokusuz görsel ve boyut sınırı otomatik test edilir. Bu testler veri setinde
başarı ölçümü yerine geçmez. Gerçek orijinal/manipüle çiftleri ve doğal tekrar
örnekleriyle precision/recall değerlendirmesi sonraki adımdır.

# Beyaz kutu testleri — Proje II

Kaynak: tests/test_white_box.py. Testler gerçek kodun karar dallarını hedefler;
model ağırlıklarına ihtiyaç duymayan birim testleridir. 6 Aralık 2026'da
Python 3.13.7 ile çalıştırıldı. Ortamda `onnxruntime` bulunmadığından yalnızca
bu modülün içe aktarımı için boş bir stub kullanıldı; testler modeli çağırmaz.

| ID | Fonksiyon / karar | Girdi ve yol | Beklenen sonuç | Gerçek sonuç |
|---|---|---|---|---|
| WB01 | metadata.text_value: bytes / ASCII / UNICODE / diğer | ASCII önekli, Unicode önekli, normal bytes, int | Dört giriş doğru metne dönüşür | Geçti: dört alt durum doğru |
| WB02 | metadata.inspect_metadata: alan filtresi ve regex | COMFYUI, kelime sınırı dışındaki notcomfyui, hariç tutulan ICC; ardından boş metadata | Bir kanıt, sonra no_indicator_found | Geçti: bir kanıt, sonra sıfır |
| WB03 | forgery.analyze_copy_move: erken dönüş | Dokusuz beyaz görsel; descriptors None veya az nokta | insufficient_features, görselleştirme yok | Geçti: insufficient_features, 0 aday |
| WB04 | forgery.analyze_copy_move: accepted boş / dolu | Sabit tohumlu doku ve kopyalanmış bölge | no_copy_evidence / suspicious, en az 8 eşleşme ve JPEG | Geçti: iki dal ve JPEG doğrulandı |
| WB05 | analysis.match_faces_to_people: 1 / >1 / 0 eşleşme | Tek kutuda, örtüşen kutularda, kutu dışında yüz | matched / ambiguous / unmatched | Geçti: üç eşleşme durumu |

Çalıştırma sonucu: **5 test, 0 hata, 0 başarısızlık** (`test_white_box.py`).
Bu beş test tek başına çalıştırıldığında `app` için satır kapsamı
**185/471 = %39,3**, dal kapsamı **50/124 = %40,3** oldu. Ek olarak
`test_app.py`, `test_metadata.py`, `test_forgery.py` ve
`test_copy_move_photos.py` ile toplam **31 test geçti**. Bu seçili koşuda
model işlevleri stub ile devre dışı bırakıldı; satır kapsamı
**204/471 = %43,3**, dal kapsamı **85/124 = %68,5** ölçüldü.
Bu değerler tüm uygulamanın tam bağımlılık ve model ağırlıklarıyla alınmış
kapsamı değildir. Tam koşu `onnxruntime` yokluğu ve yerel YOLO modelinin
indirilmesi gereği yüzünden tamamlanamadı.

## Çalıştırma ve kanıt

```bash
python -m pip install coverage
python -m coverage run --branch --source=app,person_detector -m unittest discover -s tests -v
python -m coverage report -m
python -m coverage xml
python -m coverage html
```

Test konsolu, coverage raporu ve SonarQube ekranı teslim kanıtı olarak saklanır.
Dal kapsamı yüzdesi ölçülmeden yazılmaz. Sentetik ORB örnekleri gerçek veri
kümesindeki doğruluğu kanıtlamaz.

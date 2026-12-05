# Beyaz kutu testleri — Proje II

Kaynak: tests/test_white_box.py. Testler gerçek kodun karar dallarını hedefler;
model ağırlıklarına ihtiyaç duymayan birim testleridir. Sonuçlar çalıştırma
sonrasında doldurulmalıdır; aşağıdaki değerler beklenen sonuçlardır.

| ID | Fonksiyon / karar | Girdi ve yol | Beklenen sonuç | Gerçek sonuç |
|---|---|---|---|---|
| WB01 | metadata.text_value: bytes / ASCII / UNICODE / diğer | ASCII önekli, Unicode önekli, normal bytes, int | Dört giriş doğru metne dönüşür | Bekliyor |
| WB02 | metadata.inspect_metadata: alan filtresi ve regex | COMFYUI, kelime sınırı dışındaki notcomfyui, hariç tutulan ICC; ardından boş metadata | Bir kanıt, sonra no_indicator_found | Bekliyor |
| WB03 | forgery.analyze_copy_move: erken dönüş | Dokusuz beyaz görsel; descriptors None veya az nokta | insufficient_features, görselleştirme yok | Bekliyor |
| WB04 | forgery.analyze_copy_move: accepted boş / dolu | Sabit tohumlu doku ve kopyalanmış bölge | no_copy_evidence / suspicious, en az 8 eşleşme ve JPEG | Bekliyor |
| WB05 | analysis.match_faces_to_people: 1 / >1 / 0 eşleşme | Tek kutuda, örtüşen kutularda, kutu dışında yüz | matched / ambiguous / unmatched | Bekliyor |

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

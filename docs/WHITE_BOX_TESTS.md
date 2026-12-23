# Beyaz kutu testleri — Proje II

Kaynak: tests/test_white_box.py. Testler gerçek kodun karar dallarını hedefler;
model ağırlıklarına ihtiyaç duymayan birim testleridir. 6 Aralık 2026'da
Python 3.13.7 ile yeniden çalıştırıldı. `onnxruntime` yüklenmeden de model
gerektirmeyen testlerin çalışması için modül içe aktarımı ertelendi.

| ID | Fonksiyon / karar | Girdi ve yol | Beklenen sonuç | Gerçek sonuç |
|---|---|---|---|---|
| WB01 | metadata.text_value: bytes / ASCII / UNICODE / diğer | ASCII önekli, Unicode önekli, normal bytes, int | Dört giriş doğru metne dönüşür | Geçti: dört alt durum doğru |
| WB02 | metadata.inspect_metadata: alan filtresi ve regex | COMFYUI, kelime sınırı dışındaki notcomfyui, hariç tutulan ICC; ardından boş metadata | Bir kanıt, sonra no_indicator_found | Geçti: bir kanıt, sonra sıfır |
| WB03 | forgery.analyze_copy_move: erken dönüş | Dokusuz beyaz görsel; descriptors None veya az nokta | insufficient_features, görselleştirme yok | Geçti: insufficient_features, 0 aday |
| WB04 | forgery.analyze_copy_move: accepted boş / dolu | Sabit tohumlu doku ve kopyalanmış bölge | no_copy_evidence / suspicious, en az 8 eşleşme ve JPEG | Geçti: iki dal ve JPEG doğrulandı |
| WB05 | analysis.match_faces_to_people: 1 / >1 / 0 eşleşme | Tek kutuda, örtüşen kutularda, kutu dışında yüz | matched / ambiguous / unmatched | Geçti: üç eşleşme durumu |
| WB06 | face_age.analyze_faces: yüz yok / geçersiz kutu / yaş hatası / başarı | Sahte dedektör ve yaş fonksiyonu | Geçersiz yüzler atlanır; hata unavailable, başarı estimated | Geçti: dört karar yolu |
| WB07 | ai_forensics.analyze_ai_forgery: uzlaşı / ayrışma / model yükleme hatası | İki sahte olasılık modeli ve bozuk model | ok+consensus, ok+disagreement, error | Geçti: üç karar yolu |

Çalıştırma sonucu: **7 beyaz kutu testi geçti** (`test_white_box.py`).
Tam test keşfinde **45 test çalıştı; 43 geçti, 2 atlandı, 0 hata ve
0 başarısızlık**. Atlanan iki test gerçek eğitilmiş AI model dosyaları
gerektiriyor. `app` ve `person_detector.py` için Coverage.py 7.18.0 ile
`--branch` kullanılarak **484/545 = %88,81 satır**, **114/136 = %83,82 dal**
kapsamı ölçüldü. Coverage.py birleşik rapor değeri **%87,81**'dir.
`app/face_age.py` kapsamı %57; gerçek yaş modeli çıkarımı bu koşuda
çalıştırılmadı. Bu oranlar model başarımını veya gerçek veri üzerindeki
doğruluğu ölçmez.

| Dosya | Satır | Dal |
|---|---:|---:|
| `app/__init__.py` | 27/27 | 3/4 |
| `app/ai_forensics.py` | 108/110 | 10/10 |
| `app/analysis.py` | 73/73 | 18/18 |
| `app/copy_move.py` | 49/50 | 21/22 |
| `app/face_age.py` | 52/89 | 9/18 |
| `app/forgery.py` | 67/69 | 27/30 |
| `app/metadata.py` | 26/28 | 16/20 |
| `app/people.py` | 23/25 | 1/2 |
| `person_detector.py` | 59/74 | 9/12 |

## Çalıştırma ve kanıt

```bash
python -m pip install coverage
python -m coverage run --branch --source=app,person_detector -m unittest discover -s tests -v
python -m coverage report -m
python -m coverage xml
python -m coverage html
```

`coverage.xml` SonarQube taraması için yerel koşuda üretildi. SonarQube
Quality Gate sonucu ayrıca [kalite analizi belgesinde](SONARQUBE.md)
izlenir. Sentetik ORB örnekleri gerçek veri kümesindeki doğruluğu kanıtlamaz.

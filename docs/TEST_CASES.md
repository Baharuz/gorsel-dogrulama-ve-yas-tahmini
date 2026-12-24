# STD — Başlangıç Test Senaryoları

Durum: Denetim güncellemesi — 24 Aralık 2026. Otomatik testler `tests/` altındadır; manuel tarayıcı kabulü (TC08, TC10) Edge görevinde ayrıca yapılır ve bu belgede geçti sayılmaz. Eşzamanlı çalışmalar nedeniyle toplam test/paket sayısı burada sabitlenmez.

"Durum" sütunu yalnızca bu denetimde çalıştırılan kanıtı belirtir. "Sentetik" gerçek görsel yerine üretilmiş/taklit girdiyle doğrulanan senaryoları gösterir; kişi tespiti standart testlerinde model çıktısı taklit edilir, gerçek YOLOv8n ölçümü ayrı bölümdedir.

## Temel akış

| Kimlik | Girdi / işlem | Beklenen sonuç | Test kanıtı | Denetim durumu |
|---|---|---|---|---|
| TC01 | Geçerli JPEG, PNG ve GIF yükle | 200; doğru format ve boyutlar; JPEG önizleme | `test_app.py::UploadTests::test_supported_formats_and_real_dimensions` | Doğrulandı (sentetik üç format); gerçek JPEG örneklerinde HTTP 200 ([US3 denetimi](US3_SKOR_DENETIMI.md)) |
| TC02 | Dosya seçmeden API isteği | 400; görsel seçme mesajı | `test_app.py::UploadTests::test_missing_and_empty_file` | Doğrulandı; 400 kodu doğrulandı, mesaj metni testte sabit değil |
| TC03 | Metin dosyasını `.png` adıyla yükle | 400; dosya içeriği reddedilir | `test_app.py::UploadTests::test_fake_extension_rejected` | Doğrulandı |
| TC04 | 10 MB üzeri dosya | Dosya 400 veya toplam istek sınırında 413 ile reddedilir | `test_app.py::UploadTests::test_file_limit`, `test_request_limit` | Doğrulandı (10 MB+1 → 400 "10 MB"; 12 MB istek → 413) |
| TC05 | AI işareti içermeyen metadata | İşaret bulunamadı; gerçeklik kararı verilmez | `test_app.py::UploadTests::test_missing_marker_is_not_real_verdict`, `test_metadata.py::MetadataTests::test_stripped_metadata` | Doğrulandı |
| TC06 | Software=ComfyUI içeren PNG | ComfyUI metadata işareti gösterilir | `test_app.py::UploadTests::test_metadata_indicator_is_not_authenticity_verdict`, `test_us4_metadata.py` PNG iTXt/workflow testleri | Doğrulandı; gerçek ComfyUI çıktısında da işaret bulundu (US4 denetimi, ayrıntı [METADATA.md](METADATA.md)) |
| TC07 | Geçerli BMP | Desteklenmeyen format için 400 | `test_app.py::UploadTests::test_unsupported_image` | Doğrulandı |
| TC08 | Başarılı analizden sonra başka dosya seç | Eski sonuçlar ve önizleme temizlenir | `test_ui.js` DOM taklidi | Henüz doğrulanmadı — gerçek tarayıcı kabulü Edge görevinde |
| TC09 | 20 milyon piksel üstü görsel | Açıklayıcı 400 hatası | `test_app.py::UploadTests::test_pixel_limit` | Doğrulandı (5000×4001, "20 milyon" mesajı) |
| TC10 | Ağ bağlantısı kesikken analiz | Hata mesajı; buton tekrar kullanılabilir | `test_ui.js` ağ hatası dalı (fetch hatası) | Henüz doğrulanmadı — gerçek ağ kesintisi Edge görevinde |

## Kişi tespiti entegrasyonu

Otomatik testler: `tests/test_person_detector.py`, `tests/test_std_people.py`. Standart testlerde model çıktısı taklit edilir; `tests/test_std_people.py` yerel ağırlık ve Ultralytics örnek görselleriyle gerçek modeli çalıştırır, bunlar yoksa gerekçeli atlar ve indirme yapmaz.

| Kimlik | Girdi / işlem | Beklenen sonuç | Test kanıtı | Denetim durumu |
|---|---|---|---|---|
| TC11 | Tek / çoklu kişi kutuları | Kutu sayısıyla eşit kişi sayısı ve açılabilir JPEG | `test_std_people.py::StdPeopleTests::test_multiple_people_bus`, `::test_single_person_zidane_crop` | Doğrulandı — gerçek yerel YOLOv8n (ölçümler aşağıda) |
| TC12 | Kişi bulunmayan görsel | Başarılı sonuç, sayı 0 | `test_person_detector.py::PersonTests::test_counts_drawing_and_jpeg_for_zero_one_many` | Doğrulandı (taklit detektör); düz JPEG gerçek modelle 0 kişi |
| TC13 | Animasyonlu GIF | Yalnızca ilk kare işlenir | `test_person_detector.py::PersonTests::test_file_formats_and_first_gif_frame` | Doğrulandı (sentetik GIF) |
| TC14 | Bozuk / eksik / desteklenmeyen dosya | Açıklayıcı dosya hatası | `test_person_detector.py::PersonTests::test_missing_corrupt_and_unsupported_files` | Doğrulandı (sentetik) |
| TC15 | EXIF yönü içeren telefon fotoğrafı | Yön düzeltildikten sonra tespit | `test_person_detector.py::PersonTests::test_exif_orientation` | Doğrulandı (sentetik EXIF 6) |
| TC16 | Model yükleme veya çıkarım hatası | Kişi modülü kullanılamıyor; sayı null; ORB/metadata devam eder | `test_person_detector.py::PersonTests::test_api_integration_and_model_failure_keeps_other_results`, `test_app.py::UploadTests::test_ai_failure_preserves_other_results` | Doğrulandı (hata taklit edilerek) |
| TC17 | Büyük ve döndürülmüş geçerli JPEG | Tespit girdisinin uzun kenarı en fazla 1200 piksel | `test_person_detector.py::PersonTests::test_web_bounds_size_and_corrects_orientation_before_detection` | Doğrulandı (2400×1200 + EXIF 6 → detektöre 600×1200) |

### TC11 gerçek YOLOv8n ölçümü — 24 Aralık 2026

Yerel `.venv\Lib\site-packages\ultralytics\assets` örnekleri ve proje kökündeki `yolov8n.pt` ile `app.people.analyze_people` üzerinden ölçüldü (conf eşiği 0.3):

| Girdi | Görsel boyutu | Kişi | Kutu | Not |
|---|---|---|---|---|
| `bus.jpg` | 810×1080 | 3 | 3 | güvenler 0.866 / 0.853 / 0.825 |
| `zidane.jpg` | 1280×720 | 2 | 2 | iki oyuncu |
| `zidane.jpg` kırpım `(700,0,1280,720)` | 580×720 | 1 | 1 | tek kişi senaryosu |
| Düz gri JPEG | 640×480 | 0 | 0 | kişi yok senaryosu |

Kalıcı test `count == len(boxes)`, kutuların görsel sınırları içinde ve pozitif alanlı olduğunu, güvenin 0–1 aralığında olduğunu, `data:image/jpeg;base64,` önizlemesinin açılabilir JPEG'e çözülüp boyutunun `(width, height)` ile eşleştiğini doğrular.

Sayım sınırları: kişi sayısı 0.3 güven eşiğine ve modele bağlıdır; kısmen görünen veya çok küçük kişiler atlanabilir, bu sayılar doğruluk yüzdesi değildir. Tek kişi için kullanılan kırpım elle seçilmiştir; `zidane.jpg` bütününde 2 kişi beklenir. Yerel ağırlık veya örnek görseller yoksa `tests/test_std_people.py` gerekçeli atlanır; ağdan indirme yapılmaz.

### Tarihsel kayıt — 2 Aralık 2026 doğrulaması

Aşağıdaki sayılar o tarihteki koşuya aittir; güncel toplam değildir.

- `python -m unittest discover -s tests -v`: 32 test geçti, başarısız/atlanan test yok.
- Gerçek YOLOv8n ile `/api/analyze` üzerinden: Ultralytics [bus.jpg](https://raw.githubusercontent.com/ultralytics/assets/main/im/bus.jpg) örneğinde 3 kişi tespit edildi; aynı örneğin `(40,390,230,910)` kırpımında PNG ve GIF için 1 kişi; düz beyaz JPEG için 0 kişi döndü. Dördü de HTTP 200 ve `people.status=ok` üretti. Çok kişili örnekte kısmen görünen kişiler atlanabilir; bu sonuçlar doğruluk yüzdesi değildir.
- Dört istekte model önbelleği: 1 yükleme, 3 tekrar kullanım.
- JavaScript sözdizimi ve DOM taklidi ile sonuç gösterimi kontrolü geçti; görsel tarayıcı kabul testi ayrıca yapılabilir.
- Önceden var olan AI sahtecilik testlerinde scikit-learn eğitim/çalıştırma sürüm uyuşmazlığı uyarısı sürüyor; kişi tespiti testleri bu modelleri kullanmaz.

## US2 güncel kabul testi

`tests/test_copy_move_photos.py` ORB ile özgün meyve ve satranç örneklerinde `no_evidence`, kopyalı meyvede `suspected` ve iki bölge bekler. API testi yalnız ORB kopya analizi döndürdüğünü de denetler.

## Arşiv — ORB ve AKAZE fotoğraf doğrulaması — 6 Aralık 2026

Bu bölüm tarihseldir; güncel koşuya dahil değildir ve AKAZE kaydı yalnız geçmiş karşılaştırma içindir.

`tests/test_copy_move_photos.py` içindeki dört test güncel ana dal ile
birleştirilmiş kod üzerinde geçti. API testi model analizlerini stub ile
devre dışı bıraktı; ORB, AKAZE ve analiz boyutu gerçek kodda çalıştı.

| Girdi | ORB | AKAZE |
|---|---|---|
| Orijinal meyve fotoğrafı | `no_evidence` | `no_evidence` |
| Kopyalanmış bölge | `suspected`, iki bölge | `suspected`, iki bölge |
| Doğal tekrar (satranç tahtası) | `no_evidence` | `no_evidence` |

Döndürülmüş kopya ve küçük/bulanık kopya için önceki PR gözlemleri
`tests/fixtures` ve ekran kanıtlarında bulunur; bu birleşik koşuda yeniden
ölçülmediler. Küçük/bulanık kopya her iki yöntemce kaçırılabilir.

Metadata için yapay etiketli PNG/JPEG/GIF testleri geçti. Gerçek ComfyUI
çıktısı ve aynı piksellerin metadata'sı silinmiş sürümü ayrıca denendi;
sonuçlar [metadata belgesinde](METADATA.md) kayıtlıdır. Etiket yokluğu
görselin gerçek olduğunu kanıtlamaz.

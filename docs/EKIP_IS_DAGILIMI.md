# Proje II — dört kişilik iş dağılımı

Kaynak: `Proje II.docx` içindeki değerlendirme isterleri ve bu deponun mevcut kodu. Belgedeki 2025 teslim tarihleri geçmiş olduğundan güncel tarih ders sorumlusundan doğrulanmalıdır. Kişi 1–4 rolleri aşağıdaki ekip üyeleri arasında paylaşılır:

## Proje ekibi

- Bahar Uz (`242802048`)
- Haktan Tekinel (`242802031`)
- Selen Ülke (`242802027`)
- Sümeyye Karabulut (`2628002009`)

## Mevcut durum

- Çalışıyor: JPEG/PNG/GIF yükleme, içerik ve boyut doğrulama, ilk kare önizlemesi, metin metadata/EXIF/GIF yorumlarında bilinen AI araç adı taraması, temel Türkçe arayüz ve birim testleri.
- Kısmi: US4 yalnızca metadata ipucu tarıyor; bu, görselin AI ile üretildiğini kanıtlamıyor. Gerçek örnek kapsamı ve rapor eksik.
- Eksik: US2, US3, US5, US6; sonuçların arayüzde gösterimi; şartname, tamamlanmış STD ve kalite kanıtları; dört ek uygulama.

## Sorumlular ve teslim ölçütleri

| Kişi | Ana sorumluluk | Ek uygulama / kalite işi | Somut teslim |
|---|---|---|---|
| 1 | **US2:** ORB veya AKAZE ile görüntü içindeki kopyalanmış bölge şüphesini tespit et; eşleşmeleri işaretle. Gerçek ve değiştirilmiş örneklerle yanlış alarmı da ölç. | **Snake Game:** derste verilen VB kodunu çalıştır ve 6 test case hazırla. **SonarQube/SourceMonitor:** analiz ekranı, bulgular ve düzeltmeler. | Ayrı `app/forensics.py` modülü, görsel kanıt, ölçüm ve testler; Snake kodu ve test raporu; kalite ekran görüntüsü/raporu. |
| 2 | **US3:** Birbirinden ayrı en az iki AI sahtecilik yöntemi kur; eğitim/validasyon/test ayrımını ve veri kaynağını kaydet. Aynı test kümesinde iki yöntemin başarısını karşılaştır. | **TestBird:** ekipten tek kişinin giriş testini tamamlayıp onay e-postasının ekran görüntüsünü alması. **Şartname/sözleşme:** kapsam, taraflar, kabul ölçütleri ve ekler. | `app/ai_forensics.py`, model/çalıştırma yönergesi, metrik tablosu ve testler; TestBird kanıtı; yazılım şartnamesi. |
| 3 | **US5–US6:** Görseldeki bütün kişileri tespit edip say; yaş tahminini uygun yüzü bulunan kişiye bağla. Yüz yoksa veya yaş tahmin edilemiyorsa açık durum dön. | **Labirent ve Fare:** RL tabanlı 2D oyun ve istenen ek dosyalar. **Beyaz kutu:** en az 3 dal/akış testi, kapsam açıklaması. | `app/people.py`, çok kişili/kişisiz örnekler, kişi başına sonuç ve testler; RL oyunu; beyaz kutu raporu. |
| 4 | **US1/US4 ve bütünleştirme:** mevcut dosya doğrulama ve metadata taramasının gerçek örneklerle kabulünü tamamla; tüm modül çıktılarını API ve arayüze bağla. Mobil kullanım ve hata mesajlarını kontrol et. | **Amiral Battı:** socket tabanlı oyun ve ek dosyalar. **TaskBoard/STD:** GitHub görev panosu, en az 5 yürütülmüş test case ve kanıtları; müşteri kabul provası. | Güncellenmiş `app/analysis.py`, `app/__init__.py`, `app/templates/`, `app/static/`; US1/US4 örnek matrisi; oyun; pano ve STD. |

## Birleştirme sözleşmesi

1. Kişi 1–3 yeni analizleri ayrı modüllerde geliştirsin. Kişi 4 mevcut `inspect_image(data)` akışına bağlasın; aynı dosyaların eşzamanlı düzenlenmesini önlemek için API/arayüz dosyalarının sahibi Kişi 4 olsun.
2. Her analiz modülü JSON'a çevrilebilir sonuç dönsün: `status` (`ok`, `not_applicable`, `unavailable`, `error`), `method`, `result`, `evidence`, `limitations`. Kişi sayımında `count` ve kişi başına `id`, kutu ve uygun olduğunda yaş sonucu bulunsun. Alan adları uygulamadan önce dört kişi arasında kesinleştirilsin.
3. GIF için mevcut davranış ilk kare analizidir. Diğer karelerin analiz edilmesi istenirse ayrıca kapsamlandırılsın. Metadata ipucu, model tahmini ve kesin doğrulama ayrı etiketlerle gösterilsin.
4. Her kişi koduna otomatik test ve gerçek örnekli kabul kanıtı eklesin. Kişi 4 tüm modüller birleştikten sonra `docs/TEST_CASES.md` belgesine gerçek sonuç, tarih ve kanıt bağlantılarını işlesin.
5. Her iş ayrı dal/PR ile gelsin; birleşmeden önce testler ve kabul senaryoları çalışsın. Ek uygulamalar ana Flask uygulamasından ayrı dizinlerde tutulsun.

## Başlangıç sırası

1. Dört kişi yöntemleri, veri setlerini, model dosyalarının lisans ve boyutlarını, ortak çıktı alanlarını kesinleştirsin; TaskBoard kartlarını açsın.
2. Kişi 1–3 ana modülleri paralel geliştirsin. Kişi 4 bu sırada US1/US4 kabul örnekleri, şartname dışındaki kalite belgeleri ve arayüz sonuç taslağını hazırlasın.
3. Ana modüller entegre edilsin; ardından ek uygulamalar ve kalite kanıtları tamamlanıp müşteri kabul provası yapılsın. Çökme ve yanlış yönlendiren kesinlik ifadeleri özellikle kontrol edilsin.

## Yerel doğrulama notu

Depo `main` dalında temiz klonlandı (`be22c0a`). Bu makinede yalnızca Python 3.14.4 bulundu. `py -3 -m unittest discover -s tests -v` çalıştırıldığında `flask` kurulu olmadığı için testler yükleme aşamasında durdu; test başarısızlığına dair uygulama sonucu çıkarılamaz. Bağımlılıklar `requirements.txt` üzerinden kurulup testler yeniden çalıştırılmalı.
